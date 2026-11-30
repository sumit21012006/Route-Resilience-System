"""
Automated Situation Report Generator.
Generates comprehensive multi-section PDF reports summarizing network connectivity,
multi-day rising-water progression, hospital/emergency impact, detour costs, and provenance.
"""
import io
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Image as RLImage, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

logger = logging.getLogger(__name__)

_DARK_HEADER = colors.HexColor("#161918")
_BRASS = colors.HexColor("#D99B26")
_ROW_ALT = colors.HexColor("#F4F3EE")
_BORDER = colors.HexColor("#D1CFC7")
_MUTED = colors.HexColor("#4B524E")


def _styled_table(data: List[List[str]], col_widths: List[float], header_bg=_DARK_HEADER) -> Table:
    table = Table(data, colWidths=col_widths, repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), header_bg),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#F3EFE6")),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 8.5),
        ("FONTSIZE", (0, 1), (-1, -1), 8),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, _ROW_ALT]),
        ("GRID", (0, 0), (-1, -1), 0.5, _BORDER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return table


def _render_progression_chart(daily_schedule: List[Dict[str, Any]]) -> io.BytesIO:
    days = [d["day"] for d in daily_schedule]
    depths = [d["depth_m"] for d in daily_schedule]
    lcc_pct = [d["lcc_fraction"] * 100.0 for d in daily_schedule]
    closed = [d["closed_junctions"] for d in daily_schedule]

    fig, ax1 = plt.subplots(figsize=(6.4, 2.7))
    ax1.plot(days, lcc_pct, color="#2E9B77", linewidth=2.2, marker="o", markersize=4, label="Connected network (%)")
    ax1.set_xlabel("Simulation Day", fontsize=9)
    ax1.set_ylabel("Surviving Network (%)", color="#2E9B77", fontsize=9)
    ax1.tick_params(axis="y", labelcolor="#2E9B77", labelsize=8)
    ax1.tick_params(axis="x", labelsize=8)
    ax1.set_ylim(0, 105)
    ax1.grid(True, linestyle="--", alpha=0.35)

    ax2 = ax1.twinx()
    ax2.bar(days, closed, alpha=0.25, color="#D9534F", width=0.55, label="Closed junctions")
    ax2.plot(days, [d * max(1, max(closed, default=1)) / max(1e-6, max(depths, default=1)) for d in depths],
             color="#D99B26", linestyle=":", linewidth=1.6, label=f"Water rise (peak {max(depths):.1f}m)")
    ax2.set_ylabel("Closed Junctions", color="#D9534F", fontsize=9)
    ax2.tick_params(axis="y", labelcolor="#D9534F", labelsize=8)

    h1, l1 = ax1.get_legend_handles_labels()
    h2, l2 = ax2.get_legend_handles_labels()
    ax1.legend(h1 + h2, l1 + l2, loc="lower left", fontsize=7.5, framealpha=0.9)
    ax1.set_title("Multi-Day Water Rise & Network Connectivity", fontsize=10, fontweight="bold", pad=8)

    fig.tight_layout()
    buf = io.BytesIO()
    plt.savefig(buf, format="png", dpi=150)
    plt.close(fig)
    buf.seek(0)
    return buf


def _render_depth_sweep_chart(depth_sweep: List[Dict[str, Any]]) -> io.BytesIO:
    depths = [d["depth_m"] for d in depth_sweep]
    lcc_pct = [d["lcc_fraction"] * 100.0 for d in depth_sweep]
    closed = [d["closed_junctions"] for d in depth_sweep]

    fig, ax1 = plt.subplots(figsize=(6.4, 2.4))
    ax1.plot(depths, lcc_pct, color="#3B7A9E", linewidth=2.2, marker="s", markersize=4, label="Surviving network (%)")
    ax1.set_xlabel("Water Rise Above Lowest Terrain (m)", fontsize=9)
    ax1.set_ylabel("Surviving Network (%)", color="#3B7A9E", fontsize=9)
    ax1.tick_params(axis="y", labelcolor="#3B7A9E", labelsize=8)
    ax1.tick_params(axis="x", labelsize=8)
    ax1.set_ylim(0, 105)
    ax1.grid(True, linestyle="--", alpha=0.35)

    ax2 = ax1.twinx()
    ax2.plot(depths, closed, color="#D9534F", linewidth=1.8, linestyle="--", marker="^", markersize=4, label="Submerged junctions")
    ax2.set_ylabel("Submerged Junctions", color="#D9534F", fontsize=9)
    ax2.tick_params(axis="y", labelcolor="#D9534F", labelsize=8)

    h1, l1 = ax1.get_legend_handles_labels()
    h2, l2 = ax2.get_legend_handles_labels()
    ax1.legend(h1 + h2, l1 + l2, loc="lower left", fontsize=7.5, framealpha=0.9)
    ax1.set_title("Sensitivity Across Water Depth Thresholds", fontsize=10, fontweight="bold", pad=8)

    fig.tight_layout()
    buf = io.BytesIO()
    plt.savefig(buf, format="png", dpi=150)
    plt.close(fig)
    buf.seek(0)
    return buf


def _render_timeline_chart(timeline_data: List[Dict[str, Any]]) -> io.BytesIO:
    days = [d["day"] for d in timeline_data]
    grs_scores = [d["global_resilience_score"] * 100.0 for d in timeline_data]
    isolated = [d["active_ablated_count"] for d in timeline_data]

    fig, ax1 = plt.subplots(figsize=(6.4, 2.5))
    ax1.set_xlabel("Day", fontsize=9)
    ax1.set_ylabel("Connected Network (%)", color="#2E9B77", fontsize=9)
    ax1.plot(days, grs_scores, color="#2E9B77", linewidth=2, marker="o", markersize=4)
    ax1.tick_params(axis="y", labelcolor="#2E9B77", labelsize=8)
    ax1.set_ylim(min(90.0, min(grs_scores, default=90.0) - 2.0), 101.0)
    ax1.grid(True, linestyle="--", alpha=0.35)

    ax2 = ax1.twinx()
    ax2.set_ylabel("Closed Junctions", color="#D9534F", fontsize=9)
    ax2.bar(days, isolated, alpha=0.3, color="#D9534F", width=0.55)
    ax2.tick_params(axis="y", labelcolor="#D9534F", labelsize=8)
    ax1.set_title("Top-Gatekeeper Strike Cascade & Repair Timeline", fontsize=10, fontweight="bold", pad=8)

    fig.tight_layout()
    buf = io.BytesIO()
    plt.savefig(buf, format="png", dpi=150)
    plt.close(fig)
    buf.seek(0)
    return buf


def generate_pdf_report(
    city_name: str,
    sections: List[str],
    global_resilience: Dict[str, Any] = None,
    pop_impact: Dict[str, Any] = None,
    timeline_data: List[Dict[str, Any]] = None,
    top_gatekeepers: List[Dict[str, Any]] = None,
    flood_analysis: Optional[Dict[str, Any]] = None,
    scenario_params: Optional[Dict[str, Any]] = None,
    data_coverage: Optional[Dict[str, bool]] = None,
    provenance: Optional[Dict[str, Any]] = None,
) -> io.BytesIO:
    """Build a multi-section situation PDF covering network baseline, rain/rise flood impact, facilities, routing, and provenance."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=50,
        leftMargin=50,
        topMargin=46,
        bottomMargin=36,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("ReportTitle", parent=styles["Title"], fontSize=18, textColor=_DARK_HEADER, spaceAfter=4)
    subtitle_style = ParagraphStyle("ReportSub", parent=styles["Normal"], fontSize=9.5, textColor=_MUTED, spaceAfter=10)
    heading_style = ParagraphStyle("SectionHead", parent=styles["Heading2"], fontSize=12.5, textColor=_DARK_HEADER, spaceBefore=10, spaceAfter=6)
    body_style = ParagraphStyle("ReportBody", parent=styles["Normal"], fontSize=9, leading=13, spaceAfter=5)
    note_style = ParagraphStyle("NoteText", parent=styles["Normal"], fontSize=8, leading=11, textColor=_MUTED, spaceAfter=4)

    story: List[Any] = []
    params = scenario_params or {"rain_days": 5, "water_rise_m": 12.0, "recovery_days": 3, "repair_rate": 2}
    generated_ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    story.append(Paragraph(f"Route Atlas Situation Report: {city_name}", title_style))
    story.append(Paragraph(
        f"Generated {generated_ts} | Scenario: {params.get('rain_days', 5)}-day rain/rise to "
        f"+{params.get('water_rise_m', 0):.1f}m peak depth + {params.get('recovery_days', 0)}-day drainage recession",
        subtitle_style,
    ))

    # Executive Summary Banner when DEM flood analysis exists
    if flood_analysis and flood_analysis.get("dem_available"):
        peak_topo = flood_analysis["peak_topology"]
        ri = flood_analysis["routing_impact"]
        fac = flood_analysis.get("facility_impact", {})
        infl = ri.get("reachable_path_inflation")
        unreach = ri.get("unreachable_fraction")
        summary_rows = [
            ["Executive Impact Metric", "Measured / Modeled Value"],
            ["Peak Water Surface", f"+{flood_analysis['peak_depth_m']:.1f}m above min terrain ({flood_analysis['peak_water_level_asl_m']:.1f}m ASL, max depth {flood_analysis['max_junction_depth_m']:.2f}m)"],
            ["Submerged Junctions & Roads", f"{peak_topo['closed_junctions']:,} junctions closed | {peak_topo['severed_segments']:,} road segments severed"],
            ["Network Survival at Peak", f"{peak_topo['lcc_fraction'] * 100:.1f}% in largest group ({peak_topo['num_components']} component(s))"],
            ["Travel Time & Route Loss", f"RI {ri.get('resilience_index', 'N/A')} | Severed OD pairs: {(unreach or 0) * 100:.1f}% | Reachable detour factor: {f'{infl:.3f}x' if infl else 'N/A'}"],
        ]
        if fac.get("available"):
            summary_rows.append([
                "Hospitals & Emergency Access",
                f"{fac['flooded_hospitals']} / {fac['total_hospitals']} hospitals submerged | "
                f"{fac['dry_junctions_losing_hospital_access']:,} dry junctions lose hospital route | "
                f"{fac['flooded_emergency_stations']} / {fac['total_emergency_stations']} fire & police stations submerged",
            ])
        story.append(_styled_table(summary_rows, [2.1 * inch, 4.4 * inch]))
        story.append(Spacer(1, 0.16 * inch))

    # 1. Global Resilience Baseline
    if "Global Resilience Score" in sections and global_resilience:
        story.append(Paragraph("1. Baseline Road Network Topology", heading_style))
        m = global_resilience.get("metrics", {})
        grs = global_resilience.get("score", 0.0)
        story.append(Paragraph(
            f"Baseline largest connected component covers <b>{grs:.1%}</b> of all mapped drive-network junctions "
            f"across <b>{m.get('num_nodes', 0):,}</b> junctions and <b>{m.get('num_edges', 0):,}</b> segments.",
            body_style,
        ))
        avg_path_str = f"{m['avg_shortest_path_length']:,.1f} m" if m.get("avg_shortest_path_length") else "Sampled separately"
        base_rows = [
            ["Baseline Metric", "Value", "Baseline Metric", "Value"],
            ["Mapped Junctions", f"{m.get('num_nodes', 0):,}", "Road Segments", f"{m.get('num_edges', 0):,}"],
            ["Connected Components", str(m.get("num_components", 0)), "LCC Size", f"{m.get('largest_component_size', 0):,}"],
            ["Average Degree", str(m.get("avg_node_degree", "N/A")), "Articulation Points", str(global_resilience.get("articulation_points_count", "N/A"))],
            ["Graph Density", str(m.get("density", "N/A")), "Mean Shortest Path", avg_path_str],
        ]
        story.append(_styled_table(base_rows, [1.65 * inch, 1.6 * inch, 1.65 * inch, 1.6 * inch]))
        story.append(Spacer(1, 0.15 * inch))

    # 2. Rising Water & Multi-Day Progression
    if "Rising Water & Multi-Day Progression" in sections and flood_analysis:
        story.append(Paragraph("2. Multi-Day Rising Water Progression", heading_style))
        if not flood_analysis.get("dem_available"):
            story.append(Paragraph(f"DEM unavailable: {flood_analysis.get('dem_error', 'Terrain file missing')}", note_style))
        else:
            bounds = flood_analysis["elevation_bounds_m"]
            story.append(Paragraph(
                f"SRTM DEM covers <b>{flood_analysis['sampled_junctions']:,}</b> junctions "
                f"({flood_analysis['unknown_elevation_junctions']} unknown), spanning <b>{bounds['min']}m to {bounds['max']}m ASL</b>. "
                f"Over {params.get('rain_days', 5)} rain days, water rises to +{flood_analysis['peak_depth_m']:.1f}m "
                f"({flood_analysis['peak_water_level_asl_m']}m ASL), followed by {params.get('recovery_days', 3)} recession days.",
                body_style,
            ))

            schedule = flood_analysis.get("daily_schedule", [])
            if schedule:
                story.append(RLImage(_render_progression_chart(schedule), width=6.4 * inch, height=2.7 * inch))
                story.append(Spacer(1, 0.1 * inch))

                sched_rows = [["Day", "Phase", "Rise (m)", "Closed Nodes", "Severed Edges", "LCC %", "Groups", "Hosp. Wet"]]
                for d in schedule:
                    sched_rows.append([
                        str(d["day"]),
                        d["phase"],
                        f"+{d['depth_m']:.2f}",
                        f"{d['closed_junctions']:,}",
                        f"{d['severed_segments']:,}",
                        f"{d['lcc_fraction'] * 100:.1f}%",
                        str(d["num_components"]),
                        str(d.get("hospitals_affected", 0)),
                    ])
                story.append(_styled_table(sched_rows, [0.4 * inch, 1.45 * inch, 0.65 * inch, 0.9 * inch, 0.9 * inch, 0.65 * inch, 0.65 * inch, 0.9 * inch]))
                story.append(Spacer(1, 0.14 * inch))

            sweep = flood_analysis.get("depth_sweep", [])
            if sweep:
                story.append(Paragraph("Depth Sensitivity Sweep (What Happens If Water Rises Further)", styles["Heading3"]))
                story.append(RLImage(_render_depth_sweep_chart(sweep), width=6.4 * inch, height=2.4 * inch))
                story.append(Spacer(1, 0.08 * inch))
                sweep_rows = [["Water Rise (m)", "Level ASL (m)", "Submerged Junctions", "Severed Segments", "Surviving LCC %", "Components"]]
                for row in sweep:
                    sweep_rows.append([
                        f"+{row['depth_m']:.1f} m",
                        f"{row['water_level_asl_m']:.1f} m",
                        f"{row['closed_junctions']:,}",
                        f"{row['severed_segments']:,}",
                        f"{row['lcc_fraction'] * 100:.1f}%",
                        str(row["num_components"]),
                    ])
                story.append(_styled_table(sweep_rows, [1.0 * inch, 1.0 * inch, 1.25 * inch, 1.15 * inch, 1.1 * inch, 1.0 * inch]))
                story.append(Spacer(1, 0.15 * inch))

    # 3. Hospital & Emergency Access Impact
    if "Hospital & Emergency Access Impact" in sections and flood_analysis:
        story.append(Paragraph("3. Hospital & Emergency Services Impact (at Peak Water)", heading_style))
        fac = flood_analysis.get("facility_impact", {})
        if not flood_analysis.get("dem_available"):
            story.append(Paragraph("Hospital flood reachability requires a DEM.", note_style))
        elif not fac.get("available"):
            story.append(Paragraph("OSM hospital and emergency facility POIs could not be loaded.", note_style))
        else:
            b_dist = f"{fac['baseline_mean_hospital_dist_m'] / 1000:.2f} km" if fac.get("baseline_mean_hospital_dist_m") is not None else "N/A"
            p_dist = f"{fac['peak_mean_hospital_dist_m'] / 1000:.2f} km" if fac.get("peak_mean_hospital_dist_m") is not None else "N/A"
            fac_rows = [
                ["Emergency Access Indicator", "Baseline", "At Peak Flood"],
                ["Operational Hospitals / Clinics", str(fac["total_hospitals"]), f"{fac['operational_hospitals']} ({fac['flooded_hospitals']} submerged)"],
                ["Operational Fire & Police Stations", str(fac["total_emergency_stations"]), f"{fac['operational_emergency_stations']} ({fac['flooded_emergency_stations']} submerged)"],
                ["Dry Junctions Cut Off From Hospitals", "0", f"{fac['dry_junctions_losing_hospital_access']:,}"],
                ["Total Junctions Without Hospital Route", "0", f"{fac['total_junctions_losing_hospital_access']:,}"],
                ["Mean Network Distance to Nearest Hospital", b_dist, p_dist],
            ]
            story.append(_styled_table(fac_rows, [2.7 * inch, 1.6 * inch, 2.2 * inch]))
            story.append(Spacer(1, 0.15 * inch))

    # 4. Routing & Critical Chokepoints
    if "Routing & Critical Chokepoints" in sections and flood_analysis and flood_analysis.get("dem_available"):
        story.append(Paragraph("4. Travel-Time Detours & Critical Chokepoints", heading_style))
        ri = flood_analysis["routing_impact"]
        b_time = f"{ri['baseline_avg_path_s']:.1f} s ({ri['baseline_avg_path_s'] / 60:.1f} min)" if ri.get("baseline_avg_path_s") else "N/A"
        p_time = f"{ri['perturbed_avg_path_s']:.1f} s ({ri['perturbed_avg_path_s'] / 60:.1f} min)" if ri.get("perturbed_avg_path_s") else "N/A"
        rt_rows = [
            ["Routing Indicator", "Measured Value"],
            ["Resilience Index (vs Peak Flood)", str(ri.get("resilience_index", "N/A"))],
            ["Sampled Baseline Mean Trip", b_time],
            ["Peak-Flood Mean Trip (with 3600s penalty on severed pairs)", p_time],
            ["OD Pairs Completely Severed", f"{ri.get('pairs_severed', 0):,} / {ri.get('pairs_evaluated', 0):,} ({(ri.get('unreachable_fraction') or 0) * 100:.1f}%)"],
            ["Detour Inflation on Still-Reachable Trips", f"{ri['reachable_path_inflation']:.4f}x" if ri.get("reachable_path_inflation") else "N/A"],
        ]
        story.append(_styled_table(rt_rows, [3.3 * inch, 3.2 * inch]))
        story.append(Spacer(1, 0.12 * inch))

        if top_gatekeepers:
            story.append(Paragraph("Top 10 Betweenness Gatekeeper Junctions & Peak Flood Exposure", styles["Heading3"]))
            gk_data = [["Rank", "Node ID", "Centrality", "Elev. ASL", "Status at Peak"]]
            for i, gk in enumerate(top_gatekeepers[:10]):
                elev_str = f"{gk['elevation_m']} m" if gk.get("elevation_m") is not None else "N/A"
                status_str = f"SUBMERGED (+{gk.get('depth_at_peak_m', 0):.2f}m)" if gk.get("flooded_at_peak") else "DRY / OPEN"
                gk_data.append([
                    str(i + 1),
                    str(gk.get("node_id", "")),
                    f"{gk.get('centrality', 0) * 100:.2f}%",
                    elev_str,
                    status_str,
                ])
            story.append(_styled_table(gk_data, [0.55 * inch, 1.75 * inch, 1.15 * inch, 1.15 * inch, 1.9 * inch]))
            story.append(Spacer(1, 0.15 * inch))

    # 5. Disaster Progression Timeline
    if "Disaster Progression Timeline" in sections and timeline_data:
        story.append(Paragraph("5. Top-Gatekeeper Strike Cascade & Recovery", heading_style))
        story.append(Paragraph(
            f"Simulated loss of the top-3 gatekeeper junctions with centrality overload cascade and "
            f"{params.get('repair_rate', 2)} junction(s)/day repair prioritization.",
            body_style,
        ))
        story.append(RLImage(_render_timeline_chart(timeline_data), width=6.4 * inch, height=2.5 * inch))
        story.append(Spacer(1, 0.08 * inch))
        tl_rows = [["Day", "Phase", "Closed Junctions", "Connected Share %"]]
        for d in timeline_data:
            tl_rows.append([
                str(d["day"]),
                d["phase"],
                f"{d['active_ablated_count']:,}",
                f"{d['global_resilience_score'] * 100:.2f}%",
            ])
        story.append(_styled_table(tl_rows, [0.8 * inch, 2.5 * inch, 1.6 * inch, 1.6 * inch]))
        story.append(Spacer(1, 0.15 * inch))

    # 6. Data Coverage & Provenance
    story.append(Paragraph("6. Data Coverage, Assumptions & Limitations", heading_style))
    cov = data_coverage or {}
    cov_rows = [
        ["Input Dataset", "Status", "Coverage / Role"],
        ["OSM Drive Graph", "MEASURED" if cov.get("osm_graph") else "UNAVAILABLE", "Road geometry, junction degrees, assumed class speed limits"],
        ["SRTM Terrain DEM (dem.tif)", "MEASURED" if cov.get("dem") else "UNAVAILABLE", "Per-junction ground elevation (m ASL)"],
        ["OSM Hospitals, Fire & Police", "MEASURED" if cov.get("hospitals_and_emergency_pois") else "UNAVAILABLE", "Nearest-facility shortest paths pre/post flood"],
        ["WorldPop / Census Layer", "MEASURED" if cov.get("worldpop_csv") else "NOT BUNDLED", "Exact ward headcounts (omitted when CSV absent)"],
        ["OD Commuter Survey", "MEASURED" if cov.get("od_matrix_csv") else "NOT BUNDLED", "Observed daily commuter trip volumes (uploadable in Simulator)"],
        ["Road Asset Condition Register", "MEASURED" if cov.get("road_conditions_csv") else "NOT BUNDLED", "Segment structural wear forecasts"],
    ]
    story.append(_styled_table(cov_rows, [1.85 * inch, 1.15 * inch, 3.5 * inch]))
    story.append(Spacer(1, 0.08 * inch))

    if provenance and provenance.get("assumptions"):
        for assumption in provenance["assumptions"]:
            story.append(Paragraph(f"• {assumption}", note_style))
    if pop_impact:
        story.append(Paragraph(f"Population context: {pop_impact}", note_style))

    doc.build(story)
    buffer.seek(0)
    return buffer
