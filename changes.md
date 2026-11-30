# Changes Summary — 2026-11-30

This log covers all repository syncs, committed work, and current working-tree updates completed today across **Route Resilience System** (`backend/` and `frontend/`).

---

## 1. Upstream Git Sync & Merge (`2558a72`)
Merged collaborator updates from `origin/ml/tiled-inference` into `main` alongside earlier local interactive map exploration fixes:
- **ML Inference, Tiling & Documentation (`d30bf1b`, `3f20605`, `6e90250`):** Added SegFormer `mit-b2` checkpoint path documentation, tiling/native-data evaluation helpers, and training provenance cleanup.
- **Default Runtime Data Bundle (`95431f0`):** Bundled Bengaluru baseline network (`osm_fallback.gpickle`), criticality cache, Pune optional graph (`osm_pune.gpickle`), SRTM DEM (`backend/data/rasters/dem.tif`), and cached Overpass POIs (`facilities_*.json`).
- **Study Area Map Centering (`55ce2bf`):** Centered Leaflet `MapContainer` dynamically on active graph bounds in `frontend/components/RoadMap.tsx`.
- **Merged Commit (`2558a72`):** Combined upstream changes with local clickable graph inspection on `/map` (`NodesBrowser`, `EdgesBrowser`, `SelectedFeatureCard`, `GraphEdgesLayer`, `GraphNodesLayer`, `SelectedFeatureLayer`).

---

## 2. Frontend Design Overhaul (`0aa79d6`)
Refactored `frontend/` across 19 UI files to remove generic template styling and establish an editorial cartographic / survey-instrumentation aesthetic:
- **Typography & Color System (`frontend/app/layout.tsx`, `frontend/tailwind.config.ts`, `frontend/app/globals.css`):** Switched from `Inter` / `Space Grotesk` / `JetBrains Mono` and neon teal (`#00E5B4`) + `#0B0F1A` surfaces to `Newsreader` (display), `IBM Plex Sans` (body), and `IBM Plex Mono` (telemetry/IDs) on obsidian/basalt surfaces (`#0F1110`, `#161918`, `#1E2320`, `#0B0D0C`), warm parchment text (`#F3EFE6`, `#C7C2B6`, `#8F968E`), Survey Brass (`#D99B26`), Verdigris Sage (`#2E9B77` / `#4DC49C`), Signal Terracotta (`#D9534F` / `#F28B88`), and Steel Blue (`#5EA8C8` / `#7CC2DF`).
- **Components & Chrome (`NavShell.tsx`, `ProvenanceBadge.tsx`, `SplitMapView.tsx`, `components/ui/*`):** Replaced `lucide-react` header icon boxes, `<Sparkles />`, checkmark bullets, drop shadows, `backdrop-blur`, dot grids, `animate-bounce`, and map marker emojis (`🚒`, `🚓`, `🚨`, `⛺`) with numbered section navigation (`01`–`07`), crisp `1px` `#2A2F2C` borders (`rounded-sm`), geometric SVG markers/badges (`F`, `P`, `E`, `H`, `C1`..`Cn`), and `[M]`/`[D]`/`[S]`/`[!]` telemetry tags.
- **Interactive Overview Demo & Skeleton Loaders (`frontend/app/page.tsx`, `map/page.tsx`, `simulate/page.tsx`, `explain/page.tsx`, `analytics/page.tsx`, `reports/page.tsx`, `copilot/page.tsx`):** Added an interactive Split-Curtain Inspector slider on Overview (`/`) comparing `/road-pilot/tile.png`, `reference.png`, and `prediction.png`, plus structured `animate-pulse` loading skeletons.
- **ML Checkpoint Setup:** Added `checkpoints_protected-20261129T214249Z-1-001.zip` and `notebooks/route_resilience_native_training_colab.ipynb` (`0aa79d6`).

---

## 3. Current Uncommitted Improvements (`16` modified files)

### A. Road Graph Consolidation Without Off-Road Chaining
- **`backend/app/graph_pipeline/graph_build.py`, `backend/app/api/graph.py`:**
  - Replaced transitive `ox.consolidate_intersections()` buffer unioning (which chained narrow 2.5m–13m residential lanes in Rajendranagar/Ambedkarnagar into `degree=42` / `degree=28` starbursts across building footprints) with `_find_oneway_junction_clusters()` and `_consolidate_and_normalize_osm()`.
  - Merges only compact clusters connected by short `oneway=True` dual-carriageway segments (`<= 28m` length at `12m` tolerance) within a strict `36m` complete-linkage diameter and max `10` nodes per cluster, removing `0`-hop roundabout self-loops while keeping all two-way residential lane grids (`oneway=False`) untouched on their exact streets.
  - Preserves intermediate `LineString` road vertices (shifting only the merged endpoint) and normalizes NumPy scalar attributes via `_to_json_safe()` for clean JSON serialization.
- **Rebuilt Artifacts (`backend/data/graphs/osm_fallback.gpickle`, `osm_fallback_criticality.pickle`):**
  - Bengaluru graph consolidated from `13,486` nodes / `19,117` edges to **`12,622` nodes / `18,099` edges** (`1` connected component, `0` self-loops, fingerprint `af8e6a9aa6775f7aed3891f597ce013c7b3b003644fcf700962982c8706c71c3`).
  - **South End Circle** (`12.93673, 77.58006`) merged from 6 carriageway micro-nodes into **1 node** (`248776656`, `degree: 12`, highest degree city-wide), while **Ambedkarnagar** and **Rajendranagar** remain aligned along streets (`max degree: 4`).
  - Criticality caches (`betweenness`, `closeness`, `articulation_points`, `edge_betweenness`) recomputed and verified against the new fingerprint.

### B. Map Zoom-Level Node Decluttering
- **`frontend/components/RoadMap.tsx`:** Added `getNodeMinDegreeForZoom()` to `GraphNodesLayer`:
  - `zoom < 14`: displays hubs (`degree >= 4` -> `2,238` / `12,622` nodes)
  - `14 <= zoom < 15`: displays intersections (`degree >= 3` -> `10,319` / `12,622` nodes)
  - `zoom >= 15` (or graphs `<= 500` nodes): displays all `12,622` nodes including degree-1/2 endpoints
  - Surfaces a compact `NODES: DEG >= ...` pill while filtered; sidebar selection (`SelectedFeatureLayer`) still zooms directly to any node at `zoom >= 16`.

### C. Simulate: Compare Scenarios & Traffic Modeler Fixes
- **`backend/app/simulation/scenarios.py`, `backend/app/api/simulation.py`:**
  - Switched `run_multi_scenario()` to `compute_graph_metrics(perturbed, fast=True)`, eliminated duplicate ablation work, and added `components`, `unreachable_fraction`, `reachable_path_inflation`, and `avg_path_length` (mean trip duration from `compute_resilience_index()`). Benchmark runtime dropped to `4.7s` for Baseline + South End Circle.
  - Reused `ri_bc["baseline_avg_path"]` in `ablate_compare()` instead of a redundant 4th baseline calculation (`16.8s` for 3 strategies).
- **`frontend/lib/api.ts`, `frontend/app/simulate/page.tsx`:**
  - Added a **Scenario & strategy setup** panel (`Top-N` slider `3–15` + queued closure/flood summary), wired `compareAblation(compareTopN)` + `runScenarios(...)`, and replaced card snippets with full **Strategy Benchmark** and **Custom Map Scenarios** tables (`RI`, `LCC Share`, `Groups`, `Mean Trip`, `winner_label`, CSV download, `ProvenanceBadge`).
  - Unlocked the **Model Traffic Impact** button when no `od_matrix.csv` is installed so clicking it triggers the HTTP `503 DataUnavailablePanel` instead of failing silently, and added inline upload readiness cues under **Validate and install survey** plus tab-specific empty states.

### D. Urban Planning Copilot Groq Fix
- **`backend/app/integrations/groq_client.py`, `frontend/app/copilot/page.tsx`:**
  - Resolved `404 model_not_found` for `llama-3.3-70b-versatile` on the active Groq key by updating `DEFAULT_GROQ_MODEL` to `openai/gpt-oss-120b`, adding `_pick_available_model()` automatic discovery/fallback across `client.models.list()`, wrapping `AsyncGroq` in `async with` for clean connection closure, increasing `max_tokens` to `2048`, and updating the Copilot UI subtitle.

### E. Network Analytics Speed & Error Recovery
- **`backend/app/simulation/timeline.py`:** Passed `fast=True` to `compute_graph_metrics()` in `_record_day()` and hoisted `compute_betweenness(G_baseline)` outside the recovery loop, cutting 11-day `/simulate/timeline` runtime from `~91s` to **`5.41s`**.
- **`frontend/app/analytics/page.tsx`:** Added automatic single mount retry (`loadResilience`), an interactive **Retry** button on connection errors, and error clearing when running timelines.

### F. Comprehensive Multi-Day Rain & Rising-Water Situation Reports
- **`backend/app/api/reports.py`, `backend/app/reports/generator.py`:**
  - Added `POST /reports/preview` and extended `ReportRequest` on `POST /reports/generate` with `rain_days`, `water_rise_m`, `recovery_days`, and `repair_rate`.
  - `_build_flood_and_impacts()` evaluates `dem.tif` terrain elevations across a day-by-day rise/recession schedule and depth-sensitivity sweep, snaps cached OSM hospitals/clinics (`397`) and fire/police stations (`49`) to report operational vs inundated facilities and junctions losing hospital routes, measures `compute_resilience_index()` detour impacts and Top-10 gatekeeper flood exposure, and records dataset coverage + provenance honestly.
  - Upgraded `generate_pdf_report()` with embedded Matplotlib charts (progression curve, depth sensitivity curve, cascade timeline) and formatted tables (`169,595`-byte `%PDF-1.4` verified on sample 5-day / `+15m` run).
- **`frontend/lib/api.ts`, `frontend/app/reports/page.tsx`:** Added sliders/presets for **Rain Duration (`1–14d`)**, **Peak Water Rise (`1–35m`)**, **Drainage Window (`0–10d`)**, **Cascade Repair/Day**, 5 section toggles, **Preview Impact** (interactive summary cards, Recharts area chart, daily table, facilities & routing stats), and **Download PDF**.

---

## 4. Verification Snapshot
- **Frontend TypeScript:** `.\node_modules\.bin\tsc --noEmit --incremental false --types "node,react,react-dom,leaflet,d3-scale"` passed with exit code `0` after the latest frontend edits.
- **Backend & Endpoints (`http://127.0.0.1:8000`):** Uvicorn running with `12,622`-node graph and verified caches; direct Python checks passed for `graph_source`, `graph_criticality`, `graph_to_geojson`, `hospital_accessibility`, `simulate_flood`, `route`, `ablate_compare` (`16.8s`), `scenarios` (`4.7s`), `timeline` (`5.41s`), `copilot_chat` (`openai/gpt-oss-120b` + `404` fallback), `preview_report` (`21.01s`), and `generate_report` (`11.13s`, valid `%PDF-1.4`).
- **Frontend Dev Server (`http://localhost:3000`):** Next.js dev server running with clean compilation across routes; `pytest` was not run (`No module named pytest` in `backend/.venv`).
