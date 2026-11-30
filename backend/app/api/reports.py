"""
/reports - Comprehensive Situation Report Generation & Preview API
"""
import logging
import math
from typing import Any, Dict, List, Optional

import networkx as nx
from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from app.graph_pipeline.centrality import get_articulation_points, get_gatekeepers
from app.graph_pipeline.fingerprint import describe_graph_source
from app.graph_pipeline.graph_build import AOI_EAST, AOI_NORTH, AOI_SOUTH, AOI_WEST, GraphStore
from app.graph_pipeline.metrics import compute_graph_metrics, multi_source_shortest_paths
from app.integrations.overpass import fetch_facilities
from app.provenance import MEASURED, Provenance, artifact_present, graph_input, with_provenance
from app.reports.generator import generate_pdf_report
from app.simulation.ablation import ablate_nodes
from app.simulation.resilience import compute_resilience_index
from app.simulation.timeline import run_progression_timeline
from app.simulation.topography import DEMUnavailable, initialize_elevations

logger = logging.getLogger(__name__)
router = APIRouter()

DEFAULT_SECTIONS = [
    "Global Resilience Score",
    "Rising Water & Multi-Day Progression",
    "Hospital & Emergency Access Impact",
    "Routing & Critical Chokepoints",
    "Disaster Progression Timeline",
]


class ReportRequest(BaseModel):
    city_name: str = "Bengaluru Study Area"
    sections: List[str] = Field(default_factory=lambda: list(DEFAULT_SECTIONS))
    timeline_seed_nodes: List[str] = Field(default_factory=list)
    rain_days: int = Field(default=5, ge=1, le=30)
    water_rise_m: float = Field(default=12.0, ge=0.0, le=50.0)
    recovery_days: int = Field(default=3, ge=0, le=14)
    repair_rate: int = Field(default=2, ge=1, le=20)


def _snap_facilities_to_graph(G: nx.Graph, facilities: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Snap facility POIs to their nearest mapped junction nodes."""
    nodes = [(n, d["x"], d["y"]) for n, d in G.nodes(data=True) if "x" in d and "y" in d]
    if not nodes or not facilities:
        return {"by_node": {}, "unique_nodes": []}
    by_node: Dict[Any, List[Dict[str, Any]]] = {}
    for fac in facilities:
        flat, flon = fac.get("lat"), fac.get("lon")
        if flat is None or flon is None:
            continue
        nearest_node = min(nodes, key=lambda nd: math.hypot(nd[1] - flon, nd[2] - flat))[0]
        by_node.setdefault(nearest_node, []).append(fac)
    return {"by_node": by_node, "unique_nodes": list(by_node.keys())}


def _topology_under_closures(G: nx.Graph, closed_set: set) -> Dict[str, Any]:
    """Compute fast connected-component and severed-segment counts under a closed junction set."""
    total_nodes = max(1, G.number_of_nodes())
    total_edges = G.number_of_edges()
    if not closed_set:
        comps = list(nx.connected_components(G))
        lcc = max(map(len, comps), default=0)
        return {
            "closed_junctions": 0,
            "surviving_junctions": total_nodes,
            "lcc_size": lcc,
            "lcc_fraction": round(lcc / total_nodes, 4),
            "num_components": len(comps),
            "severed_segments": 0,
            "surviving_segments": total_edges,
        }

    sub = nx.subgraph_view(G, filter_node=lambda n: n not in closed_set)
    comps = list(nx.connected_components(sub))
    lcc = max(map(len, comps), default=0)
    surviving_edges = sub.number_of_edges()
    return {
        "closed_junctions": len(closed_set),
        "surviving_junctions": sub.number_of_nodes(),
        "lcc_size": lcc,
        "lcc_fraction": round(lcc / total_nodes, 4),
        "num_components": len(comps),
        "severed_segments": total_edges - surviving_edges,
        "surviving_segments": surviving_edges,
    }


def _build_flood_and_impacts(
    G: nx.Graph,
    req: ReportRequest,
    top_gatekeepers: List[Dict[str, Any]],
    hospitals: Optional[List[Dict[str, Any]]],
    emergency_services: Optional[List[Dict[str, Any]]],
) -> Dict[str, Any]:
    """Evaluate multi-day rising water, depth sensitivity, hospital/emergency impact, and detour cost."""
    try:
        elevations = initialize_elevations(G)
    except DEMUnavailable as exc:
        return {"dem_available": False, "dem_error": str(exc)}

    min_elev = min(elevations.values())
    max_elev = max(elevations.values())
    peak_depth = float(req.water_rise_m)
    peak_level = min_elev + peak_depth

    hosp_snap = _snap_facilities_to_graph(G, hospitals or [])
    emerg_snap = _snap_facilities_to_graph(G, emergency_services or [])

    # 1. Day-by-day rain/rise -> peak -> drainage recession schedule
    daily_schedule: List[Dict[str, Any]] = []
    daily_schedule.append({"day": 0, "phase": "Dry Baseline", "depth_m": 0.0, **_topology_under_closures(G, set())})
    for day in range(1, req.rain_days + 1):
        depth = round(peak_depth * (day / req.rain_days), 2)
        level = min_elev + depth
        closed = {n for n, elev in elevations.items() if elev <= level}
        phase = "Peak Flood" if day == req.rain_days else "Rain / Rising Water"
        stats = _topology_under_closures(G, closed)
        h_closed = sum(len(v) for n, v in hosp_snap["by_node"].items() if n in closed)
        daily_schedule.append({
            "day": day,
            "phase": phase,
            "depth_m": depth,
            "water_level_asl_m": round(level, 2),
            "hospitals_affected": h_closed,
            **stats,
        })

    for step in range(1, req.recovery_days + 1):
        day = req.rain_days + step
        depth = round(peak_depth * max(0.0, 1.0 - (step / req.recovery_days)), 2)
        level = min_elev + depth
        closed = {n for n, elev in elevations.items() if elev <= level}
        phase = "Post-Recession" if depth <= 0.0 else "Drainage / Recession"
        stats = _topology_under_closures(G, closed)
        h_closed = sum(len(v) for n, v in hosp_snap["by_node"].items() if n in closed)
        daily_schedule.append({
            "day": day,
            "phase": phase,
            "depth_m": depth,
            "water_level_asl_m": round(level, 2),
            "hospitals_affected": h_closed,
            **stats,
        })
    daily_schedule[0]["water_level_asl_m"] = round(min_elev, 2)
    daily_schedule[0]["hospitals_affected"] = 0

    # 2. Depth sensitivity sweep up to slightly above peak (clamped inside terrain relief)
    relief = max(1.0, max_elev - min_elev)
    sweep_cap = min(relief, max(peak_depth * 1.5, peak_depth + 6.0, 10.0))
    raw_depths = sorted({0.0, round(sweep_cap * 0.25, 1), round(sweep_cap * 0.5, 1),
                         round(peak_depth, 1), round(sweep_cap * 0.75, 1), round(sweep_cap, 1)})
    depth_sweep: List[Dict[str, Any]] = []
    for depth in raw_depths:
        level = min_elev + depth
        closed = {n for n, elev in elevations.items() if elev <= level}
        stats = _topology_under_closures(G, closed)
        h_closed = sum(len(v) for n, v in hosp_snap["by_node"].items() if n in closed)
        depth_sweep.append({"depth_m": depth, "water_level_asl_m": round(level, 2), "hospitals_affected": h_closed, **stats})

    # 3. Peak inundation network & routing disruption
    peak_closed = {n for n, elev in elevations.items() if elev <= peak_level}
    G_peak = ablate_nodes(G, list(peak_closed)) if peak_closed else G
    ri_res = compute_resilience_index(G, G_peak)
    peak_topo = _topology_under_closures(G, peak_closed)
    max_junction_depth = round(max((peak_level - elevations[n] for n in peak_closed), default=0.0), 2)

    # Gatekeeper flood exposure at peak
    node_map = {str(n): n for n in G.nodes()}
    enriched_gatekeepers = []
    for gk in top_gatekeepers:
        nid_str = str(gk.get("node_id", ""))
        raw_nid = node_map.get(nid_str)
        elev = elevations.get(raw_nid) if raw_nid is not None else None
        is_flooded = raw_nid in peak_closed if raw_nid is not None else False
        enriched_gatekeepers.append({
            **gk,
            "elevation_m": round(elev, 1) if elev is not None else None,
            "flooded_at_peak": is_flooded,
            "depth_at_peak_m": round(max(0.0, peak_level - elev), 2) if (is_flooded and elev is not None) else 0.0,
        })

    # 4. Hospital & emergency service reachability impact at peak
    facility_impact: Dict[str, Any] = {"available": False}
    if hospitals is not None:
        total_hospitals = len(hospitals)
        flooded_hosp_count = sum(len(v) for n, v in hosp_snap["by_node"].items() if n in peak_closed)
        operational_hosp_nodes = [n for n in hosp_snap["unique_nodes"] if n not in peak_closed]

        base_dist = multi_source_shortest_paths(G, hosp_snap["unique_nodes"])
        peak_dist = multi_source_shortest_paths(G_peak, operational_hosp_nodes) if operational_hosp_nodes else {}

        base_vals = [v["distance"] for v in base_dist.values()]
        peak_vals = [v["distance"] for v in peak_dist.values()]
        dry_surviving_nodes = set(G_peak.nodes())
        dry_isolated_from_hospitals = sum(1 for n in dry_surviving_nodes if n in base_dist and n not in peak_dist)
        total_without_hospital = sum(1 for n in G.nodes() if n in base_dist and n not in peak_dist)

        total_emerg = len(emergency_services or [])
        flooded_emerg = sum(len(v) for n, v in emerg_snap["by_node"].items() if n in peak_closed)

        facility_impact = {
            "available": True,
            "total_hospitals": total_hospitals,
            "flooded_hospitals": flooded_hosp_count,
            "operational_hospitals": total_hospitals - flooded_hosp_count,
            "total_emergency_stations": total_emerg,
            "flooded_emergency_stations": flooded_emerg,
            "operational_emergency_stations": total_emerg - flooded_emerg,
            "dry_junctions_losing_hospital_access": dry_isolated_from_hospitals,
            "total_junctions_losing_hospital_access": total_without_hospital,
            "baseline_mean_hospital_dist_m": round(sum(base_vals) / len(base_vals), 1) if base_vals else None,
            "peak_mean_hospital_dist_m": round(sum(peak_vals) / len(peak_vals), 1) if peak_vals else None,
        }

    return {
        "dem_available": True,
        "elevation_bounds_m": {"min": round(min_elev, 1), "max": round(max_elev, 1)},
        "sampled_junctions": len(elevations),
        "unknown_elevation_junctions": G.number_of_nodes() - len(elevations),
        "peak_depth_m": peak_depth,
        "peak_water_level_asl_m": round(peak_level, 1),
        "max_junction_depth_m": max_junction_depth,
        "peak_topology": peak_topo,
        "routing_impact": {
            "resilience_index": ri_res["resilience_index"],
            "baseline_avg_path_s": ri_res["baseline_avg_path"],
            "perturbed_avg_path_s": ri_res["perturbed_avg_path"],
            "unreachable_fraction": ri_res["unreachable_fraction"],
            "reachable_path_inflation": ri_res["reachable_path_inflation"],
            "pairs_evaluated": ri_res["pairs_evaluated"],
            "pairs_severed": ri_res["pairs_severed"],
        },
        "daily_schedule": daily_schedule,
        "depth_sweep": depth_sweep,
        "gatekeepers_enriched": enriched_gatekeepers,
        "facility_impact": facility_impact,
    }


async def _assemble_report_payload(G: nx.Graph, req: ReportRequest) -> Dict[str, Any]:
    """Assemble full scenario telemetry for both /reports/preview and /reports/generate."""
    top_gatekeepers = get_gatekeepers(G, top_n=10)
    metrics = compute_graph_metrics(G)
    global_resilience = {
        "score": metrics.get("largest_component_fraction", 0.0),
        "metrics": metrics,
        "articulation_points_count": len(get_articulation_points(G)),
    }

    bbox = G.graph.get("aoi_bbox") or {
        "south": AOI_SOUTH, "west": AOI_WEST, "north": AOI_NORTH, "east": AOI_EAST,
    }
    hospitals: Optional[List[Dict[str, Any]]] = None
    emergency_services: Optional[List[Dict[str, Any]]] = None
    try:
        hospitals = await fetch_facilities(
            south=bbox["south"], west=bbox["west"], north=bbox["north"], east=bbox["east"],
            amenities=["hospital", "clinic", "health_post"],
        )
        emergency_services = await fetch_facilities(
            south=bbox["south"], west=bbox["west"], north=bbox["north"], east=bbox["east"],
            amenities=["fire_station", "police"],
        )
    except HTTPException as exc:
        logger.warning("Overpass facilities unavailable during report generation: %s", exc.detail)

    flood_analysis = _build_flood_and_impacts(G, req, top_gatekeepers, hospitals, emergency_services)

    timeline_data = None
    if "Disaster Progression Timeline" in req.sections:
        node_map = {str(n): n for n in G.nodes()}
        if req.timeline_seed_nodes:
            seeds = [node_map[nid] for nid in req.timeline_seed_nodes if nid in node_map]
        else:
            seeds = [node_map[str(g["node_id"])] for g in top_gatekeepers[:3] if str(g["node_id"]) in node_map]
        try:
            horizon = max(10, req.rain_days + req.recovery_days)
            timeline_data = run_progression_timeline(G, seeds, repair_rate=req.repair_rate, max_days=horizon)
        except Exception as exc:
            logger.error("Failed to compute timeline for report: %s", exc)

    prov = Provenance(status=MEASURED)
    prov.inputs.append(graph_input(G))
    if artifact_present("dem"):
        prov.add_artifact("dem", required=False)
    prov.assume("Water depth is screened against SRTM DEM elevation per junction as a level surface (omits drains and bridges).")
    prov.assume("Travel durations and detours use mapped road lengths with assumed class speed limits on an undirected drive graph.")

    data_coverage = {
        "osm_graph": True,
        "dem": artifact_present("dem"),
        "hospitals_and_emergency_pois": hospitals is not None,
        "worldpop_csv": artifact_present("worldpop_csv"),
        "od_matrix_csv": artifact_present("od_matrix_csv"),
        "road_conditions_csv": artifact_present("road_conditions_csv"),
    }

    return with_provenance(
        {
            "city_name": req.city_name,
            "scenario_params": {
                "rain_days": req.rain_days,
                "water_rise_m": req.water_rise_m,
                "recovery_days": req.recovery_days,
                "repair_rate": req.repair_rate,
            },
            "graph_source": describe_graph_source(G),
            "global_resilience": global_resilience,
            "flood_analysis": flood_analysis,
            "timeline_data": timeline_data,
            "top_gatekeepers": flood_analysis.get("gatekeepers_enriched") or top_gatekeepers,
            "data_coverage": data_coverage,
        },
        prov,
    )


@router.post("/preview")
async def preview_report(req: ReportRequest):
    """Return structured multi-day rain/rise and cascade impacts for on-screen inspection."""
    G = GraphStore.get_healed() or GraphStore.get_osm_fallback()
    if G is None:
        raise HTTPException(status_code=404, detail="No active graph available to preview report.")
    try:
        return JSONResponse(await _assemble_report_payload(G, req))
    except Exception as exc:
        logger.error("Failed to preview report: %s", exc, exc_info=True)
        raise HTTPException(status_code=500, detail=str(exc))


@router.post("/generate")
async def generate_report(req: ReportRequest):
    """Generate a comprehensive multi-section PDF situation report."""
    G = GraphStore.get_healed() or GraphStore.get_osm_fallback()
    if G is None:
        raise HTTPException(status_code=404, detail="No active graph available to generate report.")
    try:
        payload = await _assemble_report_payload(G, req)
        pdf_stream = generate_pdf_report(
            city_name=req.city_name,
            sections=req.sections,
            global_resilience=payload["global_resilience"],
            timeline_data=payload["timeline_data"],
            top_gatekeepers=payload["top_gatekeepers"],
            flood_analysis=payload["flood_analysis"],
            scenario_params=payload["scenario_params"],
            data_coverage=payload["data_coverage"],
            provenance=payload["data_provenance"],
        )
        safe_city = req.city_name.strip().replace(" ", "_") or "Study_area"
        return StreamingResponse(
            pdf_stream,
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename=Situation_Report_{safe_city}.pdf"},
        )
    except Exception as exc:
        logger.error("Failed to generate report: %s", exc, exc_info=True)
        raise HTTPException(status_code=500, detail=str(exc))
