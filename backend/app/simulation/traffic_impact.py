"""Route reported daily OD demand under a specified set of junction closures."""
import csv
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
import hashlib
import json
from math import cos, isfinite, radians
import os
from pathlib import Path
import tempfile

import networkx as nx

from app.provenance import data_path
from app.provenance import MEASURED, SYNTHETIC


REQUIRED_FIELDS = ("origin_lat", "origin_lon", "dest_lat", "dest_lon", "daily_trips")
DEFAULT_OD_PATH = Path(data_path("census", "od_matrix.csv"))
DEFAULT_METADATA_PATH = DEFAULT_OD_PATH.with_name("od_matrix.metadata.json")


def _synthetic_od_path():
    """City-specific demonstration demand; never silently substitutes a survey."""
    city = os.getenv("STUDY_AREA", "bengaluru").strip().lower()
    city = "bengaluru" if city in {"bangalore", "bengaluru"} else city
    return Path(data_path("census", f"od_matrix_{city}_synthetic.csv"))


def resolve_od_input():
    """Choose a measured upload, or an explicitly enabled synthetic demo file."""
    if DEFAULT_OD_PATH.exists():
        return DEFAULT_OD_PATH, MEASURED, "uploaded or bundled OD matrix"
    enabled = os.getenv("ALLOW_SYNTHETIC_OD", "false").lower() in {"1", "true", "yes"}
    candidate = _synthetic_od_path()
    if enabled and candidate.exists():
        return candidate, SYNTHETIC, (
            "synthetic gravity-model demonstration demand; not a household, BBMP, or BMTC survey"
        )
    return None, None, ""


def parse_od_matrix(path):
    """Validate an OD survey CSV and return typed records plus an audit summary."""
    records = []
    total_trips = positive_pairs = 0
    with open(Path(path), newline="", encoding="utf-8-sig") as stream:
        rows = csv.DictReader(stream)
        if not set(REQUIRED_FIELDS).issubset(rows.fieldnames or []):
            raise ValueError(
                "OD matrix needs origin_lat, origin_lon, dest_lat, dest_lon and daily_trips."
            )

        for row in rows:
            try:
                origin_lat = float(row["origin_lat"])
                origin_lon = float(row["origin_lon"])
                dest_lat = float(row["dest_lat"])
                dest_lon = float(row["dest_lon"])
                trip_value = Decimal(row["daily_trips"].strip())
            except (TypeError, ValueError, InvalidOperation, AttributeError) as exc:
                raise ValueError(f"Invalid numeric value on OD line {rows.line_num}") from exc

            coords = (origin_lat, origin_lon, dest_lat, dest_lon)
            if not all(map(isfinite, coords)):
                raise ValueError(f"Coordinates must be finite on OD line {rows.line_num}")
            if not (-90 <= origin_lat <= 90 and -90 <= dest_lat <= 90):
                raise ValueError(f"Invalid latitude on OD line {rows.line_num}")
            if not (-180 <= origin_lon <= 180 and -180 <= dest_lon <= 180):
                raise ValueError(f"Invalid longitude on OD line {rows.line_num}")
            if not trip_value.is_finite() or trip_value != trip_value.to_integral_value():
                raise ValueError(f"daily_trips must be a whole number on OD line {rows.line_num}")

            trips = int(trip_value)
            if trips < 0:
                raise ValueError(f"daily_trips must be non-negative on OD line {rows.line_num}")
            total_trips += trips
            positive_pairs += int(trips > 0)
            records.append({
                "origin_lat": origin_lat,
                "origin_lon": origin_lon,
                "dest_lat": dest_lat,
                "dest_lon": dest_lon,
                "daily_trips": trips,
                "origin_zone": (row.get("origin_zone") or "").strip(),
                "dest_zone": (row.get("dest_zone") or "").strip(),
            })

    if total_trips <= 0:
        raise ValueError("OD matrix contains no positive daily trip counts.")
    return records, {
        "row_count": len(records),
        "positive_od_pairs": positive_pairs,
        "total_daily_trips": total_trips,
    }


def install_od_matrix(
    content,
    *,
    target=DEFAULT_OD_PATH,
    metadata_path=DEFAULT_METADATA_PATH,
    source,
    survey_year,
    original_filename,
    license_name="",
):
    """Validate and atomically install an uploaded OD survey with provenance."""
    target = Path(target)
    metadata_path = Path(metadata_path)
    source = source.strip()
    if not source:
        raise ValueError("A published source or survey description is required.")
    current_year = datetime.now(timezone.utc).year
    if not 1900 <= int(survey_year) <= current_year + 1:
        raise ValueError(f"survey_year must be between 1900 and {current_year + 1}.")
    if not content:
        raise ValueError("The uploaded OD matrix is empty.")

    target.parent.mkdir(parents=True, exist_ok=True)
    temp_csv = temp_metadata = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, dir=target.parent, suffix=".csv") as stream:
            stream.write(content)
            temp_csv = Path(stream.name)
        _, summary = parse_od_matrix(temp_csv)
        sha256 = hashlib.sha256(content).hexdigest()
        metadata = {
            **summary,
            "source": source,
            "survey_year": int(survey_year),
            "license": license_name.strip(),
            "original_filename": Path(original_filename or "od_matrix.csv").name,
            "sha256": sha256,
            "imported_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }
        with tempfile.NamedTemporaryFile(
            mode="w", delete=False, dir=target.parent, suffix=".json", encoding="utf-8"
        ) as stream:
            json.dump(metadata, stream, indent=2, sort_keys=True)
            temp_metadata = Path(stream.name)

        metadata_path.parent.mkdir(parents=True, exist_ok=True)
        os.replace(temp_metadata, metadata_path)
        temp_metadata = None
        os.replace(temp_csv, target)
        temp_csv = None
        return metadata
    finally:
        for temporary in (temp_csv, temp_metadata):
            if temporary is not None:
                temporary.unlink(missing_ok=True)


def traffic_data_status(path=None, metadata_path=None):
    """Describe the installed OD survey without inventing data when it is absent."""
    if path is None:
        path, kind, detail = resolve_od_input()
        if path is None:
            return {"available": False, "path": str(DEFAULT_OD_PATH), "metadata_present": False,
                    "synthetic_opt_in": "Set ALLOW_SYNTHETIC_OD=true after generating a city demo file."}
    else:
        kind, detail = MEASURED, "uploaded or bundled OD matrix"
    path = Path(path)
    metadata_path = Path(metadata_path) if metadata_path else path.with_name(path.stem + ".metadata.json")
    if not path.exists():
        return {"available": False, "path": str(path), "metadata_present": metadata_path.exists()}

    content = path.read_bytes()
    _, summary = parse_od_matrix(path)
    metadata = {}
    if metadata_path.exists():
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    actual_sha256 = hashlib.sha256(content).hexdigest()
    recorded_sha256 = metadata.get("sha256")
    return {
        "available": True,
        "path": str(path),
        "data_kind": kind,
        "data_notice": detail,
        **summary,
        **metadata,
        "sha256": actual_sha256,
        "metadata_present": bool(metadata),
        "checksum_matches_metadata": actual_sha256 == recorded_sha256 if recorded_sha256 else None,
    }


def compute_traffic_impact(graph, ablated_nodes, path=None):
    points = [(n, d["x"], d["y"]) for n, d in graph.nodes(data=True)]
    west, east = min(p[1] for p in points), max(p[1] for p in points)
    south, north = min(p[2] for p in points), max(p[2] for p in points)
    snapped = {}

    def nearest(lat, lon):
        if not (south <= lat <= north and west <= lon <= east):
            return None
        if (lat, lon) not in snapped:
            scale = cos(radians(lat))
            snapped[lat, lon] = min(points, key=lambda p: ((p[1] - lon) * scale) ** 2 + (p[2] - lat) ** 2)[0]
        return snapped[lat, lon]

    records, summary = parse_od_matrix(path or data_path("census", "od_matrix.csv"))
    flows = defaultdict(lambda: defaultdict(int))
    outside = snapped_pairs = 0
    for row in records:
        trips = row["daily_trips"]
        origin = nearest(row["origin_lat"], row["origin_lon"])
        destination = nearest(row["dest_lat"], row["dest_lon"])
        if origin is None or destination is None:
            outside += trips
        else:
            flows[origin][destination] += trips
            snapped_pairs += int(trips > 0)
    blocked = set(ablated_nodes)
    scenario = nx.subgraph_view(graph, filter_node=lambda n: n not in blocked)
    delayed = severed = baseline_missing = 0
    seconds = 0.0
    for origin, demand in flows.items():
        before = nx.single_source_dijkstra_path_length(graph, origin, weight="time_s")
        after = nx.single_source_dijkstra_path_length(scenario, origin, weight="time_s") if origin in scenario else {}
        for dest, trips in demand.items():
            if dest not in before:
                baseline_missing += trips
            elif dest not in after:
                severed += trips
            elif after[dest] > before[dest] + 1e-6:
                delayed += trips
                seconds += trips * (after[dest] - before[dest])
    return {
        "total_daily_trips": summary["total_daily_trips"],
        "od_row_count": summary["row_count"], "positive_od_pairs": summary["positive_od_pairs"],
        "snapped_od_pairs": snapped_pairs, "delayed_daily_trips": delayed, "severed_daily_trips": severed,
        "outside_daily_trips": outside, "baseline_unreachable_daily_trips": baseline_missing,
        "affected_daily_trips": delayed + severed, "total_commuter_hours_lost": round(seconds / 3600, 2),
        "model_assumptions": ["Zone coordinates snap to the nearest mapped junction inside the graph extent. "
                              "Times use modeled free-flow speeds. Delay excludes trips that lose all paths."],
    }
