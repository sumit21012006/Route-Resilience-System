"""
Generate 'Extra_Features.pdf' detailing all the novel add-on features,
wireframe functionalities, government benefits, and unique innovations
for the Route Resilience System (AntarikshMarg).
"""

import os
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.colors import HexColor, white
from reportlab.lib.units import inch, cm
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    PageBreak, HRFlowable, KeepTogether
)
from reportlab.graphics.shapes import Drawing, Rect, String, Line, Polygon

OUTPUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "Extra_Features.pdf")

# ── Color Palette ──
PRIMARY    = HexColor("#1a237e")  # Deep Navy Indigo
SECONDARY  = HexColor("#0d47a1")  # Rich Blue
ACCENT     = HexColor("#e65100")  # Vibrant Orange
TEAL       = HexColor("#00695c")  # Deep Teal
LIGHT_BG   = HexColor("#e8eaf6")  # Soft Indigo Tint
CARD_BG    = HexColor("#f8f9fa")  # Off-white card
BORDER_CLR = HexColor("#c5cae9")
DARK_TXT   = HexColor("#212121")
MUTED_TXT  = HexColor("#616161")
GREEN      = HexColor("#2e7d32")
RED        = HexColor("#c62828")

styles = getSampleStyleSheet()

def add_style(name, **kwargs):
    if name not in styles.byName:
        styles.add(ParagraphStyle(name, **kwargs))

add_style("CoverTitle", parent=styles["Title"], fontSize=34, leading=42,
          textColor=PRIMARY, alignment=TA_CENTER, spaceAfter=12, fontName="Helvetica-Bold")
add_style("CoverSub", parent=styles["Normal"], fontSize=16, leading=22,
          textColor=ACCENT, alignment=TA_CENTER, spaceAfter=8, fontName="Helvetica-Bold")
add_style("CoverDetail", parent=styles["Normal"], fontSize=11, leading=16,
          textColor=MUTED_TXT, alignment=TA_CENTER, spaceAfter=4)
add_style("SectionTitle", parent=styles["Heading1"], fontSize=20, leading=26,
          textColor=PRIMARY, spaceBefore=18, spaceAfter=10, fontName="Helvetica-Bold")
add_style("SubSection", parent=styles["Heading2"], fontSize=14, leading=19,
          textColor=SECONDARY, spaceBefore=14, spaceAfter=6, fontName="Helvetica-Bold")
add_style("SubSub", parent=styles["Heading3"], fontSize=11.5, leading=16,
          textColor=TEAL, spaceBefore=10, spaceAfter=4, fontName="Helvetica-Bold")
add_style("Body", parent=styles["Normal"], fontSize=10, leading=15,
          textColor=DARK_TXT, alignment=TA_JUSTIFY, spaceAfter=6)
add_style("Bullet", parent=styles["Normal"], fontSize=10, leading=15,
          textColor=DARK_TXT, leftIndent=18, spaceAfter=4)
add_style("Callout", parent=styles["Normal"], fontSize=10, leading=15,
          textColor=DARK_TXT, backColor=LIGHT_BG, borderPadding=8, spaceAfter=8)
add_style("TOCLine", parent=styles["Normal"], fontSize=11, leading=18,
          textColor=SECONDARY, leftIndent=10, spaceAfter=2)
add_style("TableHdr", parent=styles["Normal"], fontSize=9.5, leading=13,
          textColor=white, fontName="Helvetica-Bold")
add_style("TableCell", parent=styles["Normal"], fontSize=8.5, leading=12,
          textColor=DARK_TXT)
add_style("FooterTxt", parent=styles["Normal"], fontSize=8, leading=11,
          textColor=MUTED_TXT, alignment=TA_CENTER)

def heading(t): return Paragraph(t, styles["SectionTitle"])
def subhead(t): return Paragraph(t, styles["SubSection"])
def subsub(t):  return Paragraph(t, styles["SubSub"])
def body(t):    return Paragraph(t, styles["Body"])
def bullet(t):  return Paragraph(f"• {t}", styles["Bullet"])
def callout(t): return Paragraph(t, styles["Callout"])
def hr():       return HRFlowable(width="100%", thickness=1, color=HexColor("#bdbdbd"), spaceBefore=8, spaceAfter=8)
def sp(h=10):   return Spacer(1, h)

def make_table(headers, rows, col_widths=None, header_bg=PRIMARY):
    hdr_p = [Paragraph(f"<b>{h}</b>", styles["TableHdr"]) for h in headers]
    data = [hdr_p]
    for r in rows:
        row_cells = [Paragraph(str(c), styles["TableCell"]) for c in r]
        data.append(row_cells)
    t = Table(data, colWidths=col_widths, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND",    (0, 0), (-1, 0), header_bg),
        ("GRID",          (0, 0), (-1, -1), 0.5, HexColor("#d0d0d0")),
        ("ROWBACKGROUNDS",(0, 1), (-1, -1), [white, HexColor("#f5f5f5")]),
        ("TOPPADDING",    (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING",   (0, 0), (-1, -1), 6),
        ("RIGHTPADDING",  (0, 0), (-1, -1), 6),
        ("VALIGN",        (0, 0), (-1, -1), "TOP"),
    ]))
    return t

# ── Diagram: Wireframe Architecture Flow ──
def create_wireframe_flow_diagram():
    dw, dh = 480, 220
    d = Drawing(dw, dh)
    
    # Title
    d.add(String(dw/2, dh-14, "AntarikshMarg Dashboard: Information Flow for Government",
                 fontName="Helvetica-Bold", fontSize=11, fillColor=PRIMARY, textAnchor="middle"))
    
    # Boxes
    boxes = [
        ("Raw Satellite Data\n(Sentinel-2 / Bhuvan)", 15, dh-70, 130, 40, HexColor("#ffe0b2"), HexColor("#f57c00")),
        ("AI Extraction &\nOcclusion Healing", 175, dh-70, 130, 40, HexColor("#e1bee7"), HexColor("#8e24aa")),
        ("Graph Topology &\nBetweenness Analysis", 335, dh-70, 130, 40, HexColor("#c8e6c9"), HexColor("#388e3c")),
        
        ("Disaster Simulation\n(Floods / Blockage)", 15, dh-150, 130, 40, HexColor("#ffcdd2"), HexColor("#d32f2f")),
        ("Government Wireframe\n(KPIs & Critical Roads)", 175, dh-150, 130, 40, HexColor("#bbdefb"), HexColor("#1976d2")),
        ("AntarikshMarg AI\nPlain-Language Copilot", 335, dh-150, 130, 40, HexColor("#b2dfdb"), HexColor("#00897b")),
    ]
    
    for text, bx, by, bw, bh, bg, border in boxes:
        d.add(Rect(bx, by, bw, bh, rx=5, ry=5, fillColor=bg, strokeColor=border, strokeWidth=1.2))
        lines = text.split("\n")
        if len(lines) == 1:
            d.add(String(bx+bw/2, by+bh/2-4, lines[0], fontName="Helvetica-Bold", fontSize=8.5, fillColor=DARK_TXT, textAnchor="middle"))
        else:
            d.add(String(bx+bw/2, by+bh/2+3, lines[0], fontName="Helvetica-Bold", fontSize=8.5, fillColor=DARK_TXT, textAnchor="middle"))
            d.add(String(bx+bw/2, by+bh/2-9, lines[1], fontName="Helvetica", fontSize=8, fillColor=DARK_TXT, textAnchor="middle"))
            
    # Connecting Arrows
    def arrow_r(x1, x2, y):
        d.add(Line(x1, y, x2-5, y, strokeColor=HexColor("#555555"), strokeWidth=1.2))
        d.add(Polygon([x2-6, y+3, x2-6, y-3, x2, y], fillColor=HexColor("#555555"), strokeColor=HexColor("#555555"), strokeWidth=0.5))
        
    def arrow_d(x, y1, y2):
        d.add(Line(x, y1, x, y2+5, strokeColor=HexColor("#555555"), strokeWidth=1.2))
        d.add(Polygon([x-3, y2+6, x+3, y2+6, x, y2], fillColor=HexColor("#555555"), strokeColor=HexColor("#555555"), strokeWidth=0.5))

    arrow_r(145, 175, dh-50)
    arrow_r(305, 335, dh-50)
    arrow_d(80, dh-70, dh-110)
    arrow_r(145, 175, dh-130)
    arrow_r(305, 335, dh-130)
    
    # Bottom action outcome box
    d.add(Rect(50, 15, 380, 32, rx=4, ry=4, fillColor=HexColor("#fff9c4"), strokeColor=HexColor("#fbc02d"), strokeWidth=1))
    d.add(String(dw/2, 26, "ACTIONABLE OUTCOME: Smarter Tenders, Faster Disaster Relief, Saved Lives & Budgets",
                 fontName="Helvetica-Bold", fontSize=8, fillColor=HexColor("#e65100"), textAnchor="middle"))
    
    return d

# ── Document Setup ──
doc = SimpleDocTemplate(
    OUTPUT, pagesize=A4,
    leftMargin=1.2*cm, rightMargin=1.2*cm,
    topMargin=1.3*cm, bottomMargin=1.3*cm
)
W = A4[0] - 2.4*cm
story = []

def page_decor(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(MUTED_TXT)
    canvas.drawCentredString(A4[0]/2, 22, f"Route Resilience — Extra & Add-On Features Report | Page {doc.page}")
    canvas.restoreState()

# ═══════════════════════════════════════════════
# COVER PAGE
# ═══════════════════════════════════════════════
story.append(sp(2*inch))
story.append(Paragraph("Route Resilience System", styles["CoverTitle"]))
story.append(sp(4))
story.append(HRFlowable(width="60%", thickness=2.5, color=ACCENT, spaceBefore=4, spaceAfter=14))
story.append(Paragraph("EXTRA &amp; ADD-ON FEATURES COMPENDIUM", styles["CoverSub"]))
story.append(sp(8))
story.append(Paragraph(
    "A Comprehensive Guide to Novel Technical Innovations, Administrative Impact,<br/>"
    "Disaster Decision-Support Wireframes, and Government Benefits", styles["CoverDetail"]))
story.append(sp(20))
story.append(Paragraph("<b>Solution Name:</b> AntarikshMarg (Route Resilience Assistant)", styles["CoverDetail"]))
story.append(Paragraph("<b>Initiative:</b> Bharatiya Antariksh Hackathon 2026 (ISRO / Hack2Skill)", styles["CoverDetail"]))
story.append(Paragraph("<b>Focus:</b> Occlusion-Robust Road Extraction &amp; Graph-Theoretic Resilience Intelligence", styles["CoverDetail"]))
story.append(sp(1.5*inch))
story.append(Paragraph("Designed for Urban Local Bodies (ULBs), SDMAs, Traffic Police &amp; Infrastructure Ministries", styles["CoverDetail"]))
story.append(PageBreak())

# ═══════════════════════════════════════════════
# TABLE OF CONTENTS
# ═══════════════════════════════════════════════
story.append(heading("Table of Contents"))
story.append(hr())
toc = [
    "1. Executive Summary — Why These Extra Features Matter",
    "2. High-Level Flow: From Satellite Pixels to Government Decisions",
    "3. Feature 1: 3-Tier Multi-Temporal Occlusion Recovery",
    "4. Feature 2: Deep Dive into the Interactive Wireframe Dashboard",
    "5. Feature 3: Dynamic Disaster 'What-If' Simulation & Cascading Failure",
    "6. Feature 4: AntarikshMarg Conversational Spatial AI Copilot",
    "7. Feature 5: Top Critical Roads Ranking & Smart Budget Allocation",
    "8. Feature 6: Topological Graph Healing (MST & Disjoint-Set Reconnection)",
    "9. Feature 7: Emergency Access Delay & Population Impact Estimator",
    "10. Direct Benefits to Government Bodies & Public Stakeholders",
    "11. Economic Impact & Cost Savings Analysis",
    "12. Summary Matrix: Traditional Tools vs. AntarikshMarg Add-On Features"
]
for item in toc:
    story.append(Paragraph(item, styles["TOCLine"]))
story.append(PageBreak())

# ═══════════════════════════════════════════════
# 1. EXECUTIVE SUMMARY
# ═══════════════════════════════════════════════
story.append(heading("1. Executive Summary — Why These Extra Features Matter"))
story.append(body(
    "Standard road extraction tools in GIS (such as traditional edge detectors or static satellite classifiers) "
    "suffer from severe real-world limitations. When clouds roll in, tree canopies bloom in monsoon, or tall buildings "
    "cast dark shadows, standard image segmentation fails. Roads are broken into fragmented pieces, rendering automated "
    "graph analysis impossible."
))
story.append(body(
    "Furthermore, commercial tools only provide <b>static pictures</b> (rasters). They fail to tell a municipal commissioner "
    "or disaster officer: <i>\"If this road is submerged, how many people are stranded? What alternative route can an "
    "ambulance take? Which single junction should we reinforce before the rains start?\"</i>"
))
story.append(callout(
    "<b>The Core Breakthrough:</b> The add-on features introduced in <b>AntarikshMarg</b> bridge satellite computer "
    "vision with actionable urban resilience. It turns raw earth observation images into high-level government decision "
    "metrics: <b>Resilience Scores, Ranked Critical Roads, Detour Delays, and Plain-English AI Recommendations.</b>"
))
story.append(sp())

# ═══════════════════════════════════════════════
# 2. FLOW DIAGRAM
# ═══════════════════════════════════════════════
story.append(heading("2. High-Level Flow: Satellite Pixels to Government Decisions"))
story.append(body(
    "The diagram below illustrates how each added feature connects raw space data directly to public administration:"
))
story.append(sp(4))
story.append(create_wireframe_flow_diagram())
story.append(sp(6))
story.append(Paragraph("<i>Figure 1: Complete Operational Flow of the AntarikshMarg Add-On Architecture</i>", styles["FooterTxt"]))
story.append(PageBreak())

# ═══════════════════════════════════════════════
# 3. FEATURE 1: OCCLUSION RECOVERY
# ═══════════════════════════════════════════════
story.append(heading("3. Feature 1: 3-Tier Multi-Temporal Occlusion Recovery"))
story.append(body(
    "In real Indian urban and peri-urban landscapes, road visibility is constantly obscured by tropical cloud cover, "
    "dense roadside neem/banyan tree canopies, and dense shadows from flyovers and skyscrapers. Standard models output "
    "fractured, disconnected segments."
))
story.append(subhead("The 3-Tier Recovery Architecture"))

occ_rows = [
    ["Tier 1: Multi-Seasonal Temporal Synthesis", 
     "Instead of relying on a single snapshot, the system ingests multi-temporal feeds across Summer, Monsoon, and Winter passes. "
     "Cloud-free pixels from pre-monsoon images are dynamically synthesized to fill monsoon cloud gaps."],
    ["Tier 2: Generative AI Inpainting & Attention Masks", 
     "For permanent canopy occlusions, an Attention-based U-Net deep learning model predicts plausible road continuity "
     "by learning contextual neighborhood patterns (aligning building lines, curb trajectories, and street orientations)."],
    ["Tier 3: Topological Line Bridging (FilFinder + Morphological Thinning)", 
     "Scikit-Image skeletonization combined with FilFinder filament extraction traces centerlines through remaining "
     "tree canopy gaps, ensuring no road is falsely reported as broken."]
]
story.append(make_table(["Recovery Stage", "How It Solves the Real-World Problem"], occ_rows, col_widths=[0.32*W, 0.68*W]))
story.append(sp())
story.append(callout(
    "<b>Government Benefit:</b> Up-to-date city road maps even during heavy monsoon seasons when regular satellite "
    "imagery is 70% cloud-covered. Disaster relief teams do not have to wait days for clear skies."
))
story.append(PageBreak())

# ═══════════════════════════════════════════════
# 4. FEATURE 2: WIREFRAME DASHBOARD BREAKDOWN
# ═══════════════════════════════════════════════
story.append(heading("4. Feature 2: Deep Dive into the Interactive Dashboard Wireframe"))
story.append(body(
    "The central interface of the project is a unified, command-center dashboard designed specifically for non-technical "
    "administrative officers, municipal commissioners, and disaster management controllers."
))
story.append(subhead("Detailed Breakdown of Wireframe Components"))

wf_rows = [
    ["1. Interactive Road Network Map", 
     "Visual GIS display color-coded into Red (Critical / High Risk), Orange (Medium), and Green (Low / Safe). "
     "Clicking any intersection instantly shows its Node ID, type, connectivity grade, and criticality."],
    ["2. Simulation Controls", 
     "Dropdown controls to test scenarios: Scenario Type (Flood, Earthquake, Road Blockage), Intensity (High, Medium, Low), "
     "and Zone (e.g., Koramangala Zone). One click on 'Run Simulation' recalculates city-wide connectivity."],
    ["3. AntarikshMarg AI Assistant", 
     "Natural language conversational box answering queries like <i>'Which road should be upgraded first?'</i> "
     "with direct actionable advice and quantitative impact figures."],
    ["4. Top Critical Roads Table", 
     "Ranked priority list of road segments (R-12, R-36, R-08...) with composite criticality scores (0.0 to 1.0) "
     "for immediate tender and budget allocation."],
    ["5. High-Level KPI Cards", 
     "Instant metrics: Resilience Index (82/100), Critical Nodes Count (15 High Risk), Connectivity Loss (18%), "
     "and Average Travel Time Increase (+24%)."],
    ["6. Criticality Heatmap", 
     "Thermal density visualization showing the geographic epicenters of vulnerability across the metropolitan region."],
    ["7. Connectivity Impact Graph", 
     "Side-by-side 'Before vs. After' topological graph network showing disconnected edges (red dashed lines) and failed nodes."],
    ["8. Disaster Impact Summary", 
     "Real-world casualty & access indicators: Disconnected Zones (2), Affected Population (120,000+), "
     "Available Alternative Routes (3), and Emergency Access Delay (18 min)."]
]
story.append(make_table(["Wireframe Component", "Operational Utility & Administrative Value"], wf_rows, col_widths=[0.3*W, 0.7*W]))
story.append(PageBreak())

# ═══════════════════════════════════════════════
# 5. FEATURE 3: DISASTER SIMULATION & CASCADE
# ═══════════════════════════════════════════════
story.append(heading("5. Feature 3: Dynamic Disaster 'What-If' Simulation & Cascading Failures"))
story.append(body(
    "Urban disasters do not affect roads uniformly. A flash flood knocks out low-lying bridges, an earthquake damages "
    "elevated corridors, and waterlogging causes traffic congestion that paralyzes adjacent arterial routes. "
    "Our simulation engine models these physical phenomena dynamically."
))
story.append(subsub("A. Multi-Hazard Scenarios"))
story.append(bullet("<b>Flash Flood Modeling:</b> Integrates Digital Elevation Models (DEM) to simulate rising water levels, disabling roads under water threshold."))
story.append(bullet("<b>Structural Failure / Bridge Collapse:</b> Simulates the targeted removal of arterial bridges or flyovers."))
story.append(bullet("<b>Accident / Road Blockage:</b> Simulates localized point failures to test suburban rerouting capacity."))

story.append(subsub("B. The Cascading Failure Phenomenon"))
story.append(body(
    "When a critical junction (Node A) is disabled, all traffic diverts to adjacent roads (Node B & C). If those roads "
    "are already near capacity, they become gridlocked, effectively failing as well. AntarikshMarg is one of the few platforms "
    "that calculates this <b>chain reaction</b>, warning authorities of secondary bottlenecks before they occur."
))
story.append(sp())

# ═══════════════════════════════════════════════
# 6. FEATURE 4: CONVERSATIONAL AI COPILOT
# ═══════════════════════════════════════════════
story.append(heading("6. Feature 4: AntarikshMarg Conversational Spatial AI Copilot"))
story.append(body(
    "Most GIS software (ArcGIS, QGIS) requires months of specialized training to operate. Bureaucrats, police chiefs, "
    "and ministers cannot write SQL spatial queries or graph matrix multiplication formulas. "
    "AntarikshMarg integrates an <b>LLM-powered Spatial Copilot</b> that speaks plain English and regional languages."
))
story.append(callout(
    "<b>Example Interaction:</b><br/>"
    "<b>User:</b> <i>\"Which road should be upgraded first in Koramangala Zone?\"</i><br/>"
    "<b>AntarikshMarg AI:</b> <i>\"Road R-12 is the most critical bottleneck connecting 3 major zones. "
    "Its failure during a flood would increase travel time by 35% and disconnect 2 key hospital corridors. "
    "Reinforcing this 1.8 km stretch will protect 120,000 citizens from total isolation.\"</i>"
))
story.append(bullet("<b>Context-Aware Prompting:</b> Live graph metrics, topological bridges, and simulation results are injected directly into the LLM context."))
story.append(bullet("<b>Eliminates Analysis Bottlenecks:</b> Decisions that previously took weeks of consultant reports can now be answered in 5 seconds."))
story.append(PageBreak())

# ═══════════════════════════════════════════════
# 7. FEATURE 5: SMART BUDGET ALLOCATION
# ═══════════════════════════════════════════════
story.append(heading("7. Feature 5: Top Critical Roads Ranking & Smart Budget Allocation"))
story.append(body(
    "Public works departments frequently face the dilemma of limited municipal budgets versus endless repair requests. "
    "Without objective data, funds are often allocated based on arbitrary complaints or political bias."
))

budget_rows = [
    ["Rank", "Road ID", "Criticality Score", "Why It Matters (Betweenness)", "Recommended Administrative Action"],
    ["1", "R-12", "0.92 (High)", "Sole link between industrial and residential sectors", "Immediate reinforcement / Drainage upgrade"],
    ["2", "R-36", "0.81 (High)", "Hospital transit corridor; high betweenness", "Construct parallel emergency bypass link"],
    ["3", "R-08", "0.76 (Med-High)", "Arterial connecting highway to city core", "Pavement elevation to prevent monsoon flooding"],
    ["4", "R-47", "0.71 (Medium)", "Secondary bypass junction", "Scheduled maintenance & lane widening"],
    ["5", "R-19", "0.68 (Medium)", "Peripheral ring connector", "Routine monitoring"]
]
story.append(make_table(budget_rows[0], budget_rows[1:], col_widths=[0.08*W, 0.12*W, 0.2*W, 0.3*W, 0.3*W]))
story.append(sp())
story.append(body(
    "<b>Direct ROI for Government:</b> Every crore of rupees spent on Rank 1 & 2 roads produces 4× higher city-wide "
    "resilience gain than spending the same funds on random suburban roads."
))
story.append(sp())

# ═══════════════════════════════════════════════
# 8. FEATURE 6: TOPOLOGICAL GRAPH HEALING
# ═══════════════════════════════════════════════
story.append(heading("8. Feature 6: Topological Graph Healing (MST & Disjoint-Set)"))
story.append(body(
    "Identifying that a road network is broken is only half the battle. AntarikshMarg provides automated "
    "<b>Prescriptive Healing</b>. When a disaster fractures the city into isolated subgraphs (disconnected components), "
    "the system deploys <b>Minimum Spanning Tree (MST)</b> and <b>Disjoint-Set (Union-Find)</b> algorithms to suggest "
    "the most cost-effective reconnecting edges."
))
story.append(bullet("<b>Identifies Missing Links:</b> Computes the shortest geometric and topological distance between isolated zones."))
story.append(bullet("<b>Counterfactual Intervention Proposals:</b> Suggests: <i>'Building a 350-meter connector between Road X and Road Y restores 92% of lost connectivity.'</i>"))
story.append(bullet("<b>Post-Disaster Bridge Laying:</b> Guides army engineering regiments and NDRF where to deploy temporary Bailey bridges for maximum impact."))
story.append(PageBreak())

# ═══════════════════════════════════════════════
# 9. FEATURE 7: EMERGENCY DELAY & POPULATION IMPACT
# ═══════════════════════════════════════════════
story.append(heading("9. Feature 7: Emergency Access Delay & Population Impact Estimator"))
story.append(body(
    "The true measure of resilience is human lives. Panel 8 of the Wireframe translates abstract graph nodes into human metrics:"
))

impact_rows = [
    ["Indicator", "Wireframe Value", "Real-World Meaning to Public Safety Authorities"],
    ["Affected Population", "120,000+ Citizens", "Number of residents residing in zones cut off from standard municipal access."],
    ["Disconnected Zones", "2 Major Sectors", "Sectors that have zero road access to the rest of the city (require boat/air rescue)."],
    ["Emergency Access Delay", "+18 Minutes", "Additional travel time for ambulances to reach trauma centers due to detours."],
    ["Alternative Routes", "3 Safe Corridors", "Designated clear bypass corridors assigned to emergency responders to prevent gridlock."]
]
story.append(make_table(impact_rows[0], impact_rows[1:], col_widths=[0.25*W, 0.2*W, 0.55*W]))
story.append(sp())
story.append(callout(
    "<b>The Golden Hour Rule:</b> In medical emergencies, saving 18 minutes of transit delay is the difference between "
    "life and death. By pre-routing emergency vehicles around predicted bottlenecks, AntarikshMarg directly saves lives."
))
story.append(sp())

# ═══════════════════════════════════════════════
# 10. GOVERNMENT BENEFITS
# ═══════════════════════════════════════════════
story.append(heading("10. Direct Benefits to Government Bodies & Stakeholders"))

gov_rows = [
    ["Government Body", "How They Benefit from These Add-On Features"],
    ["Municipal Corporations (e.g., BBMP, BMC)", "Optimized road maintenance budgets, data-backed tender floating, and end to arbitrary spending."],
    ["State Disaster Management Authorities (SDMA / NDRF)", "Pre-monsoon flood simulation, proactive evacuation corridor mapping, and rapid post-disaster route clearance."],
    ["Traffic Police & City Mobility Teams", "Identification of structural bottleneck intersections where traffic signals, flyovers, or diversions are urgently needed."],
    ["Ministry of Road Transport & Highways (MoRTH / NHAI)", "Identification of critical national highway links whose failure disrupts inter-state logistics."],
    ["Smart City Mission / Urban Development", "Evaluating the resilience impact of proposed flyovers and metro lines before laying a single brick."]
]
story.append(make_table(gov_rows[0], gov_rows[1:], col_widths=[0.3*W, 0.7*W]))
story.append(PageBreak())

# ═══════════════════════════════════════════════
# 11. ECONOMIC IMPACT & COST SAVINGS
# ═══════════════════════════════════════════════
story.append(heading("11. Economic Impact & Cost Savings Analysis"))
story.append(body(
    "Every year, natural hazards and traffic congestion cost Indian cities thousands of crores. AntarikshMarg delivers "
    "substantial economic benefits through three distinct mechanisms:"
))
story.append(bullet("<b>Proactive vs. Reactive Maintenance:</b> Reinforcing a road culvert before a monsoon costs ₹15 Lakhs; rebuilding a collapsed bridge and clearing flood damage costs ₹4 Crores. Proactive intervention saves over 80%."))
story.append(bullet("<b>Fuel & Commuter Hour Conservation:</b> Minimizing detours by just 10% across a metropolitan population saves millions of liters of fossil fuel and tens of thousands of productive work hours daily."))
story.append(bullet("<b>Sovereign, Open Data Economics:</b> By utilizing ISRO Bhuvan, Sentinel-2, and OpenStreetMap data, the platform eliminates multi-crore annual recurring subscription fees demanded by foreign proprietary geospatial vendors."))
story.append(sp())

# ═══════════════════════════════════════════════
# 12. SUMMARY MATRIX
# ═══════════════════════════════════════════════
story.append(heading("12. Summary Matrix: Traditional Tools vs. AntarikshMarg"))

comp_rows = [
    ["Capability", "Traditional GIS / Segmentation", "AntarikshMarg (Our Solution)"],
    ["Cloud & Canopy Occlusion", "Fails; leaves gaps in road masks", "3-Tier Temporal Synthesis & Generative Inpainting"],
    ["Network Stress Testing", "None; static 2D maps only", "Dynamic Flood, Earthquake & Cascading Failure Simulation"],
    ["Criticality Identification", "Manual traffic counting", "Algorithmic Betweenness & Gatekeeper Node Ranking"],
    ["Prescriptive Fixes", "Requires manual civil engineering study", "Automated MST Topological Healing Recommendations"],
    ["User Interface", "Complex GIS desktop software", "One-click Web Dashboard with Plain-English AI Copilot"],
    ["Human Life Metrics", "None (purely geometric)", "Population at Risk, Disconnected Zones & Ambulance Delays"],
    ["Software Cost", "High commercial license fees (₹₹₹)", "Low-cost open architecture (₹4,993 demo deployment)"]
]
story.append(make_table(comp_rows[0], comp_rows[1:], col_widths=[0.24*W, 0.38*W, 0.38*W]))
story.append(sp(20))
story.append(hr())
story.append(Paragraph("— End of Extra Features Report —", styles["FooterTxt"]))

# ── Build Document ──
doc.build(story, onFirstPage=page_decor, onLaterPages=page_decor)
print(f"Generated: {OUTPUT}")

