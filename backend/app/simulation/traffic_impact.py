"""Route reported daily OD demand under a specified set of junction closures."""
import csv
from collections import defaultdict
from math import cos, isfinite, radians

import networkx as nx

from app.provenance import data_path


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

    flows = defaultdict(lambda: defaultdict(int))
    outside = total = 0
    with open(path or data_path("census", "od_matrix.csv"), newline="", encoding="utf-8-sig") as stream:
        rows = csv.DictReader(stream)
        fields = ("origin_lat", "origin_lon", "dest_lat", "dest_lon")
        if not {*fields, "daily_trips"}.issubset(rows.fieldnames or []):
            raise ValueError("OD matrix needs origin_lat, origin_lon, dest_lat, dest_lon and daily_trips.")
        for row in rows:
            coords = [float(row[f]) for f in fields]
            trips = int(row["daily_trips"])
            if trips < 0 or not all(map(isfinite, coords)):
                raise ValueError(f"Invalid coordinates or trip count on OD line {rows.line_num}")
            total += trips
            origin, destination = nearest(*coords[:2]), nearest(*coords[2:])
            if origin is None or destination is None:
                outside += trips
            else:
                flows[origin][destination] += trips

    if not total:
        raise ValueError("OD matrix contains no positive daily trip counts.")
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
        "total_daily_trips": total, "delayed_daily_trips": delayed, "severed_daily_trips": severed,
        "outside_daily_trips": outside, "baseline_unreachable_daily_trips": baseline_missing,
        "affected_daily_trips": delayed + severed, "total_commuter_hours_lost": round(seconds / 3600, 2),
        "model_assumptions": ["Zone coordinates snap to the nearest mapped junction inside the graph extent. "
                              "Times use modeled free-flow speeds. Delay excludes trips that lose all paths."],
    }
