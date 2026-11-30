"""
Graph construction: convert skeleton → NetworkX graph.
Also provides GraphStore — an in-memory singleton holding the active graphs.
"""
import json
import logging
import math
import os
from datetime import datetime, timezone
from typing import Optional, Dict, Any, Tuple

import numpy as np
import networkx as nx
from scipy import ndimage

logger = logging.getLogger(__name__)

AOI_SOUTH = float(os.getenv("AOI_SOUTH", 12.92))
AOI_WEST  = float(os.getenv("AOI_WEST",  77.57))
AOI_NORTH = float(os.getenv("AOI_NORTH", 12.99))
AOI_EAST  = float(os.getenv("AOI_EAST",  77.64))
STUDY_AREA = os.getenv("STUDY_AREA", "custom").strip().lower()
if STUDY_AREA == "pune":
    AOI_SOUTH, AOI_WEST, AOI_NORTH, AOI_EAST = 18.485, 73.815, 18.545, 73.885
elif STUDY_AREA == "bengaluru":
    AOI_SOUTH, AOI_WEST, AOI_NORTH, AOI_EAST = 12.92, 77.57, 12.99, 77.64
# Per-node buffer radius in metres for OSMnx intersection consolidation (12m merges nodes within ~24m).
OSM_CONSOLIDATION_TOLERANCE_M = float(os.getenv("OSM_CONSOLIDATION_TOLERANCE_M", 12.0))


# ── Graph Store ───────────────────────────────────────────────────────────────

class GraphStore:
    # _raw / _ml_healed hold graphs derived from the ML segmentation pipeline.
    # They are DELIBERATELY not readable by the simulation endpoints: a skeleton
    # graph carries image pixel coordinates, so letting it replace the city graph silently invalidates the
    # geospatial basis of every downstream result.
    _raw:             Optional[nx.Graph] = None
    _ml_healed:       Optional[nx.Graph] = None
    # _healed is the analysis graph. Nothing in the ML path may write it.
    _healed:          Optional[nx.Graph] = None
    _osm_fallback:    Optional[nx.Graph] = None
    _last_simulation: Optional[Dict]     = None

    @classmethod
    async def initialize(cls):
        """Attempt to load OSM fallback graph on startup."""
        try:
            cls._osm_fallback = await _load_osm_graph()
            logger.info(f"OSM fallback graph loaded: {cls._osm_fallback.number_of_nodes()} nodes")
        except Exception as exc:
            logger.warning(f"Could not load OSM fallback: {exc}. Continuing without it.")

    @classmethod
    def set_raw(cls, G: nx.Graph):
        cls._raw = G

    @classmethod
    def get_raw(cls) -> Optional[nx.Graph]:
        return cls._raw

    @classmethod
    def set_healed(cls, G: nx.Graph):
        """Set the analysis graph. Not reachable from the ML/segmentation path."""
        cls._healed = G

    @classmethod
    def set_ml_healed(cls, G: nx.Graph):
        """Store an ML-derived healed graph WITHOUT affecting simulation state."""
        cls._ml_healed = G

    @classmethod
    def get_ml_healed(cls) -> Optional[nx.Graph]:
        return cls._ml_healed

    @classmethod
    def get_healed(cls) -> Optional[nx.Graph]:
        return cls._healed

    @classmethod
    def get_osm_fallback(cls) -> Optional[nx.Graph]:
        return cls._osm_fallback

    @classmethod
    def set_last_simulation(cls, result: Dict):
        cls._last_simulation = result

    @classmethod
    def get_last_simulation(cls) -> Optional[Dict]:
        return cls._last_simulation


# ── Skeleton → Graph ──────────────────────────────────────────────────────────

def skeleton_to_graph(skeleton: np.ndarray, pixel_to_meter: float = 1.0) -> nx.Graph:
    """
    Convert a boolean skeleton array to a weighted NetworkX graph.

    Node positions are pixel (col, row) coordinates.
    Edge weights are Euclidean pixel distances (scaled by pixel_to_meter).

    Args:
        skeleton:       Boolean (H, W) skeleton array.
        pixel_to_meter: Scale factor to convert pixel distance to metres.

    Returns:
        G: nx.Graph with node attrs {x, y} and edge attr {length, weight}.
    """
    G = nx.Graph(coordinate_space="pixel", length_scale=pixel_to_meter, artifact="satellite road mask")

    # Index skeleton pixels
    ys, xs = np.where(skeleton)
    pixel_set = set(zip(ys.tolist(), xs.tolist()))

    # Detect intersection and endpoint pixels (degree ≠ 2)
    kernel = np.ones((3, 3), dtype=np.uint8)
    kernel[1, 1] = 0
    degree = ndimage.convolve(skeleton.astype(np.uint8), kernel, mode="constant")

    # Nodes = intersections (degree ≥ 3) + endpoints (degree == 1)
    node_pixels = {(r, c) for (r, c) in pixel_set if degree[r, c] != 2}
    if not node_pixels:
        # Fallback: use all pixels as nodes (for very small skeletons)
        node_pixels = pixel_set

    # Map pixel → node ID
    pixel_to_node: Dict[Tuple[int, int], int] = {}
    for node_id, (r, c) in enumerate(sorted(node_pixels)):
        G.add_node(node_id, y=r, x=c, pixel_r=r, pixel_c=c)
        pixel_to_node[(r, c)] = node_id

    # Trace edges by walking the skeleton between node pixels
    visited_edges = set()
    dirs = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]

    for start_px in node_pixels:
        for dr, dc in dirs:
            nr, nc = start_px[0] + dr, start_px[1] + dc
            next_px = (nr, nc)
            if next_px not in pixel_set:
                continue

            # Walk until we hit another node pixel
            path = [start_px, next_px]
            prev_px = start_px
            curr_px = next_px

            while curr_px not in node_pixels and len(path) < 10000:
                moved = False
                for ddr, ddc in dirs:
                    cand = (curr_px[0] + ddr, curr_px[1] + ddc)
                    if cand in pixel_set and cand != prev_px:
                        path.append(cand)
                        prev_px, curr_px = curr_px, cand
                        moved = True
                        break
                if not moved:
                    break

            if curr_px in node_pixels and curr_px != start_px:
                edge_key = (min(pixel_to_node[start_px], pixel_to_node[curr_px]),
                            max(pixel_to_node[start_px], pixel_to_node[curr_px]))
                if edge_key not in visited_edges:
                    length = _path_length(path) * pixel_to_meter
                    G.add_edge(pixel_to_node[start_px], pixel_to_node[curr_px],
                               length=length, weight=length, path_pixels=len(path))
                    visited_edges.add(edge_key)

    logger.info(f"Graph built: {G.number_of_nodes()} nodes, {G.number_of_edges()} edges")
    return G


def _path_length(path) -> float:
    """Sum Euclidean distances along a pixel path."""
    total = 0.0
    for i in range(1, len(path)):
        dr = path[i][0] - path[i - 1][0]
        dc = path[i][1] - path[i - 1][1]
        total += (dr ** 2 + dc ** 2) ** 0.5
    return total


# ── GeoJSON serialization ─────────────────────────────────────────────────────

def _to_json_safe(value: Any) -> Any:
    """Convert NumPy scalars and nested containers into plain JSON-serializable Python types."""
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, np.floating):
        return float(value)
    if isinstance(value, np.bool_):
        return bool(value)
    if isinstance(value, (list, tuple)):
        return [_to_json_safe(v) for v in value]
    if isinstance(value, dict):
        return {str(k): _to_json_safe(v) for k, v in value.items()}
    return value


def graph_to_geojson(G: nx.Graph) -> dict:
    """
    Convert a NetworkX graph to a GeoJSON FeatureCollection.
    Nodes → Point features, edges → LineString features.
    """
    features = []

    for node_id, data in G.nodes(data=True):
        lon = float(data.get("x", 0))
        lat = float(data.get("y", 0))
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {
                "id": str(node_id),
                "type": "node",
                "degree": int(G.degree(node_id)),
                **{k: _to_json_safe(v) for k, v in data.items() if k not in ("x", "y")},
            },
        })

    for u, v, data in G.edges(data=True):
        u_data = G.nodes[u]
        v_data = G.nodes[v]
        # Handle cases where OSM tags are lists (e.g., ['primary', 'primary_link'])
        hw = data.get("highway", "")
        if isinstance(hw, list):
            hw = hw[0]

        if "geometry" in data:
            import shapely.geometry
            if isinstance(data["geometry"], shapely.geometry.LineString):
                coords = [[float(x), float(y)] for x, y in data["geometry"].coords]
            else:
                coords = [
                    [float(u_data.get("x", 0)), float(u_data.get("y", 0))],
                    [float(v_data.get("x", 0)), float(v_data.get("y", 0))],
                ]
        else:
            coords = [
                [float(u_data.get("x", 0)), float(u_data.get("y", 0))],
                [float(v_data.get("x", 0)), float(v_data.get("y", 0))],
            ]

        features.append({
            "type": "Feature",
            "geometry": {
                "type": "LineString",
                "coordinates": coords,
            },
            "properties": {
                "source": str(u),
                "target": str(v),
                "type": "edge",
                "highway": str(hw),
                "length": float(data.get("length", 0)),
                "weight": float(data.get("weight", 0)),
            },
        })

    return {"type": "FeatureCollection", "features": features}


# ── OSM fallback loader ───────────────────────────────────────────────────────

SPEED_LIMITS = {
    "motorway": 80.0,
    "trunk": 70.0,
    "primary": 60.0,
    "secondary": 50.0,
    "tertiary": 40.0,
    "residential": 30.0,
    "unclassified": 30.0,
    "living_street": 15.0,
}

def _parse_speed_limit(data: dict) -> float:
    maxspeed = data.get("maxspeed")
    if maxspeed:
        if isinstance(maxspeed, list):
            maxspeed = maxspeed[0]
        try:
            digits = "".join(filter(str.isdigit, str(maxspeed)))
            if digits:
                return float(digits)
        except Exception:
            pass
    highway = data.get("highway")
    if highway:
        if isinstance(highway, list):
            highway = highway[0]
        return SPEED_LIMITS.get(highway, 30.0)
    return 30.0

def _stamp_provenance(G: nx.Graph, artifact: str, osmnx_version: str = None,
                      downloaded_utc: str = None,
                      consolidation_tolerance_m: Optional[float] = None) -> None:
    """
    Record, on the graph itself, exactly which artifact is being analysed.

    These attributes feed the fingerprint and the /graph/source endpoint, so a
    result can always be traced back to the network version it came from.
    Values already present (e.g. loaded from a cached pickle) are preserved.
    """
    G.graph.setdefault("artifact", artifact)
    G.graph.setdefault("aoi_bbox", {
        "south": AOI_SOUTH, "west": AOI_WEST, "north": AOI_NORTH, "east": AOI_EAST,
    })
    G.graph.setdefault("network_type", "drive")
    if consolidation_tolerance_m is not None:
        G.graph.setdefault("consolidation_tolerance_m", float(consolidation_tolerance_m))
    if osmnx_version:
        G.graph.setdefault("osmnx_version", osmnx_version)
    if downloaded_utc:
        G.graph.setdefault("downloaded_utc", downloaded_utc)
    tol_suffix = f":tol={float(consolidation_tolerance_m):g}m" if consolidation_tolerance_m else ""
    G.graph.setdefault(
        "source_id",
        f"osm:drive:{AOI_SOUTH},{AOI_WEST},{AOI_NORTH},{AOI_EAST}{tol_suffix}",
    )


def _haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    """Great-circle distance in metres between two WGS84 points."""
    earth_r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * earth_r * math.asin(math.sqrt(a))


def _find_oneway_junction_clusters(
    G_osm: nx.MultiDiGraph,
    tolerance_m: float,
) -> list[list]:
    """
    Identify compact multi-node intersections connected by short oneway carriageway segments.

    Using bounded complete-linkage clusters over oneway=True connectors merges divided
    carriageways and roundabouts (like South End Circle) into single intersection nodes
    without transitively chaining narrow residential alleys across city blocks.
    """
    if tolerance_m <= 0:
        return []

    scale = tolerance_m / 12.0
    max_edge_m = 28.0 * scale
    max_diam_m = 36.0 * scale
    max_cluster_size = 10

    adj_short = nx.Graph()
    for u, v, d in G_osm.edges(data=True):
        if u != v and d.get("oneway") is True and float(d.get("length", 9999)) <= max_edge_m:
            adj_short.add_edge(u, v)

    clusters: list[list] = []
    for comp in nx.connected_components(adj_short):
        remaining = set(comp)
        while remaining:
            seed = min(remaining, key=str)
            cluster = [seed]
            remaining.remove(seed)
            changed = True
            while changed and len(cluster) < max_cluster_size:
                changed = False
                for cand in sorted(remaining, key=str):
                    if not any(adj_short.has_edge(cand, m) for m in cluster):
                        continue
                    cx = float(G_osm.nodes[cand].get("x", 0.0))
                    cy = float(G_osm.nodes[cand].get("y", 0.0))
                    if all(
                        _haversine_m(
                            cx,
                            cy,
                            float(G_osm.nodes[m].get("x", 0.0)),
                            float(G_osm.nodes[m].get("y", 0.0)),
                        )
                        <= max_diam_m
                        for m in cluster
                    ):
                        cluster.append(cand)
                        remaining.remove(cand)
                        changed = True
                        break
            if len(cluster) > 1:
                clusters.append(cluster)
    return clusters


def _consolidate_and_normalize_osm(ox, G_osm: nx.MultiDiGraph, tolerance_m: float) -> nx.MultiGraph:
    """Merge divided-carriageway intersections with diameter bounds and standardize attributes."""
    import shapely.geometry

    clusters = _find_oneway_junction_clusters(G_osm, tolerance_m)
    logger.info(
        "Found %d compact oneway junction clusters (%d nodes) at tolerance=%.1fm",
        len(clusters),
        sum(len(c) for c in clusters),
        tolerance_m,
    )

    Gu = ox.convert.to_undirected(G_osm)
    node_to_rep: Dict[Any, Tuple[Any, float, float, list]] = {}
    for cluster in clusters:
        rep = cluster[0]
        cx = sum(float(Gu.nodes[n].get("x", 0.0)) for n in cluster) / len(cluster)
        cy = sum(float(Gu.nodes[n].get("y", 0.0)) for n in cluster) / len(cluster)
        for n in cluster:
            node_to_rep[n] = (rep, cx, cy, cluster)

    G = nx.MultiGraph(**Gu.graph)
    for n, data in Gu.nodes(data=True):
        if n in node_to_rep:
            rep, cx, cy, cluster = node_to_rep[n]
            if rep in G:
                continue
            nd = {k: _to_json_safe(v) for k, v in Gu.nodes[rep].items()}
            nd["x"] = float(cx)
            nd["y"] = float(cy)
            nd["osmid_original"] = [_to_json_safe(orig) for orig in cluster]
            G.add_node(rep, **nd)
        else:
            nd = {k: _to_json_safe(v) for k, v in data.items()}
            nd["x"] = float(data.get("x", data.get("lon", 0.0)))
            nd["y"] = float(data.get("y", data.get("lat", 0.0)))
            G.add_node(n, **nd)

    for u, v, data in Gu.edges(data=True):
        ru = node_to_rep[u][0] if u in node_to_rep else u
        rv = node_to_rep[v][0] if v in node_to_rep else v
        if ru == rv:
            continue

        ed = {k: (_to_json_safe(val) if k != "geometry" else val) for k, val in data.items()}
        if "geometry" in ed and isinstance(ed["geometry"], shapely.geometry.LineString):
            coords = list(ed["geometry"].coords)
            if len(coords) >= 2:
                ux, uy = G.nodes[ru]["x"], G.nodes[ru]["y"]
                vx, vy = G.nodes[rv]["x"], G.nodes[rv]["y"]
                orig_ux, orig_uy = float(Gu.nodes[u].get("x", 0.0)), float(Gu.nodes[u].get("y", 0.0))
                d_start_u = (coords[0][0] - orig_ux) ** 2 + (coords[0][1] - orig_uy) ** 2
                d_end_u = (coords[-1][0] - orig_ux) ** 2 + (coords[-1][1] - orig_uy) ** 2
                if d_start_u <= d_end_u:
                    if u in node_to_rep:
                        coords[0] = (ux, uy)
                    if v in node_to_rep:
                        coords[-1] = (vx, vy)
                else:
                    if v in node_to_rep:
                        coords[0] = (vx, vy)
                    if u in node_to_rep:
                        coords[-1] = (ux, uy)
                ed["geometry"] = shapely.geometry.LineString(coords)

        length = float(ed.get("length", 1.0))
        ed["weight"] = length
        ed["length"] = length
        speed = float(_parse_speed_limit(ed))
        ed["speed_kph"] = speed
        ed["time_s"] = length / (speed * 1000 / 3600)
        G.add_edge(ru, rv, **ed)

    return G


async def _load_osm_graph() -> nx.Graph:
    """
    Load the road network for the configured AOI from OpenStreetMap via OSMnx.
    Results are cached to data/graphs/osm_fallback.gpickle.
    """
    import osmnx as ox
    import pickle

    backend_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    bbox = (AOI_SOUTH, AOI_WEST, AOI_NORTH, AOI_EAST)
    if not (-90 <= AOI_SOUTH < AOI_NORTH <= 90 and -180 <= AOI_WEST < AOI_EAST <= 180):
        raise ValueError("Invalid AOI bounds")
    filename = "osm_fallback.gpickle" if bbox == (12.92, 77.57, 12.99, 77.64) else "osm_" + "_".join(map(str, bbox)) + ".gpickle"
    cache_path = os.path.join(backend_dir, "data", "graphs", filename)
    if STUDY_AREA == "pune":
        cache_path = os.path.join(backend_dir, "data", "graphs", "osm_pune.gpickle")
    os.makedirs(os.path.dirname(cache_path), exist_ok=True)
    ox.settings.use_cache = True
    ox.settings.cache_folder = os.path.join(backend_dir, "cache")

    if os.path.exists(cache_path):
        logger.info("Loading OSM graph from cache …")
        with open(cache_path, "rb") as f:
            G = pickle.load(f)
        G.graph["is_osm_fallback"] = True
        _stamp_provenance(G, artifact=cache_path)
        # Ensure all edges have speed_kph and time_s computed, even if loaded from an old cache
        updated = False
        for u, v, data in G.edges(data=True):
            if "time_s" not in data:
                length = float(data.get("length", 1.0))
                speed = float(_parse_speed_limit(data))
                data["speed_kph"] = speed
                data["time_s"] = length / (speed * 1000 / 3600)
                updated = True
        if updated:
            logger.info("Updating cached OSM graph with speed/time attributes ...")
            with open(cache_path, "wb") as f:
                pickle.dump(G, f)
        return G

    logger.info(f"Downloading OSM graph for AOI ({AOI_SOUTH},{AOI_WEST},{AOI_NORTH},{AOI_EAST}) …")
    G_osm = ox.graph_from_bbox(
        bbox=(AOI_NORTH, AOI_SOUTH, AOI_EAST, AOI_WEST),
        network_type="drive",
        simplify=True,
    )
    tol = OSM_CONSOLIDATION_TOLERANCE_M
    G = _consolidate_and_normalize_osm(ox, G_osm, tol)
    G.graph["is_osm_fallback"] = True
    _stamp_provenance(
        G,
        artifact=cache_path,
        osmnx_version=ox.__version__,
        downloaded_utc=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        consolidation_tolerance_m=tol,
    )

    with open(cache_path, "wb") as f:
        pickle.dump(G, f)

    return G
