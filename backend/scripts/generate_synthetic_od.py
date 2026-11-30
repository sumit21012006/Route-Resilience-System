"""Create clearly labelled, reproducible *demonstration* OD matrices.

These files are not observations.  They make the traffic-impact interaction
testable while an agency survey is unavailable, and are deliberately enabled
only with ALLOW_SYNTHETIC_OD=true at runtime.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import pickle
from pathlib import Path

import networkx as nx


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CITY_FILES = {
    "bengaluru": DATA / "graphs" / "osm_fallback.gpickle",
    "pune": DATA / "graphs" / "osm_pune.gpickle",
}
CITY_MULTIPLIER = {"bengaluru": 1.15, "pune": 0.85}
# Explicit demo-scale totals for the small bundled AOIs, not city-wide demand.
DEMO_TOTAL_TRIPS = {"bengaluru": 360_000, "pune": 180_000}


def _haversine_km(a, b):
    lat1, lon1 = a
    lat2, lon2 = b
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi, dlambda = phi2 - phi1, math.radians(lon2 - lon1)
    q = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(q))


def _zones(graph: nx.Graph, city: str, grid: int):
    nodes = [(node, float(data["y"]), float(data["x"]), graph.degree(node))
             for node, data in graph.nodes(data=True) if "x" in data and "y" in data]
    south, north = min(n[1] for n in nodes), max(n[1] for n in nodes)
    west, east = min(n[2] for n in nodes), max(n[2] for n in nodes)
    buckets = {}
    for node, lat, lon, degree in nodes:
        row = min(grid - 1, int((lat - south) / max(north - south, 1e-9) * grid))
        col = min(grid - 1, int((lon - west) / max(east - west, 1e-9) * grid))
        buckets.setdefault((row, col), []).append((node, lat, lon, degree))
    zones = []
    for (row, col), candidates in sorted(buckets.items()):
        # A high-degree junction is a stable representative, not a claim about
        # residential population or employment at that point.
        node, lat, lon, degree = max(candidates, key=lambda point: (point[3], str(point[0])))
        zones.append({"name": f"{city[:3]}_{row + 1:02d}_{col + 1:02d}", "lat": lat, "lon": lon,
                      "activity": max(1, degree), "node_count": len(candidates)})
    return zones


def generate(city: str, grid: int = 6):
    city = city.lower()
    source = CITY_FILES[city]
    if not source.exists():
        raise FileNotFoundError(f"Missing cached {city} graph: {source}")
    with source.open("rb") as handle:
        graph = pickle.load(handle)
    zones = _zones(graph, city, grid)
    # A small gravity model produces short and medium city trips more often
    # than long trips. Values are deterministic synthetic daily trip weights,
    # calibrated only for a plausible interactive demo scale.
    flows = []
    multiplier = CITY_MULTIPLIER[city]
    for origin in zones:
        for destination in zones:
            if origin is destination:
                continue
            distance = _haversine_km((origin["lat"], origin["lon"]), (destination["lat"], destination["lon"]))
            if distance < 0.25:
                continue
            attraction = (destination["activity"] ** 0.65) * math.sqrt(destination["node_count"])
            production = math.sqrt(origin["node_count"])
            impedance = math.exp(-distance / 7.5) / (1 + distance / 3.0)
            trips = int(round(multiplier * 38 * production * attraction * impedance))
            if trips >= 5:
                flows.append({
                    "origin_zone": origin["name"], "dest_zone": destination["name"],
                    "origin_lat": f"{origin['lat']:.7f}", "origin_lon": f"{origin['lon']:.7f}",
                    "dest_lat": f"{destination['lat']:.7f}", "dest_lon": f"{destination['lon']:.7f}",
                    "daily_trips": trips,
                })
    raw_total = sum(row["daily_trips"] for row in flows)
    scale = DEMO_TOTAL_TRIPS[city] / raw_total
    for row in flows:
        row["daily_trips"] = max(1, int(round(row["daily_trips"] * scale)))
    output = DATA / "census" / f"od_matrix_{city}_synthetic.csv"
    output.parent.mkdir(parents=True, exist_ok=True)
    fields = ["origin_zone", "dest_zone", "origin_lat", "origin_lon", "dest_lat", "dest_lon", "daily_trips"]
    with output.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(flows)
    digest = hashlib.sha256(output.read_bytes()).hexdigest()
    metadata = {
        "data_kind": "synthetic", "city": city, "row_count": len(flows),
        "total_daily_trips": sum(row["daily_trips"] for row in flows), "sha256": digest,
        "source": "Deterministic gravity-model demonstration demand generated from the cached OSM drive graph.",
        "limitations": [
            "Not a household, mobile-phone, BBMP, BMTC, or census OD survey.",
            "No observed population, jobs, mode choice, time-of-day, or calibration is used.",
            "Use only to demonstrate relative disruption mechanics; do not report as real traffic impact.",
        ],
        "method": {"zone_grid": grid, "distance_decay_km": 7.5, "target_daily_trips": DEMO_TOTAL_TRIPS[city],
                   "minimum_pair_trips": 5, "seed": "deterministic"},
    }
    output.with_name(output.stem + ".metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(f"Wrote {output}: {len(flows)} OD pairs, {metadata['total_daily_trips']} synthetic daily trips")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--city", choices=sorted(CITY_FILES), required=True)
    parser.add_argument("--grid", type=int, default=6)
    args = parser.parse_args()
    generate(args.city, args.grid)
