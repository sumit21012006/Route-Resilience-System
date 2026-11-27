# Route Resilience

Route Resilience is a course project for testing how a journey changes when mapped roads close. The dashboard shows the source graph and a held-out example from the road extraction experiment. The paper handoff includes methods, evidence, limitations and a phased implementation plan. [Research handoff](RESEARCH.md)

## Try the two workflows

1. Open **Simulate**, select two points on the road network or choose a named hospital or clinic as the destination, then calculate a baseline route. Open **Road closures**, click a junction along the route and apply the closure. Return to **Emergency Route** and compare the same endpoints. For a terrain scenario, open **Flood Sim**, choose a relative water depth above the area's lowest sampled terrain, then repeat the route comparison. Blue junctions have sampled terrain at or below the resulting level surface.
2. Open **Explain**, choose **Use the held-out Paris image** and run the pipeline. Compare the predicted road mask with the reference shown on Overview. The model is a small trained U-Net pilot. Its low held-out recall makes human review essential. The pixel-space graph stays separate from the OpenStreetMap network.

## Change study area

Set `AOI_SOUTH`, `AOI_WEST`, `AOI_NORTH` and `AOI_EAST` in `backend/.env`, then restart the API. The default Bengaluru graph uses the existing local cache. Other bounds select a separate road cache and require Overpass on first load. Supply a DEM covering the new area for flood screening. Read the active bounds and graph fingerprint on Overview or at `/graph/source`.

## Quick Start

### Dependencies are split by what you actually need

| File | Contents | Enables |
|---|---|---|
| `requirements-core.txt` | graph, simulation, API, reports. **No PyTorch.** | everything except `/simulate/flood*` and `/segment/*` |
| `requirements-raster.txt` | core + `rasterio`, `scikit-image` | `/simulate/flood*`, GeoTIFF upload |
| `requirements-ml.txt` | + PyTorch, transformers, etc. (~2.5 GB) | `/segment/*` when `ENABLE_ML=true` |

The segmentation router is **off by default** (`ENABLE_ML=false`). The resilience
engine imports and serves all 19 `/simulate` and 7 `/graph` endpoints with the
entire ML and raster stack absent.

### Backend

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-core.txt

cp .env.example .env          # set GROQ_API_KEY for the copilot

# Build the OSM graph. A Bengaluru Overpass response is ALREADY COMMITTED under
# backend/cache/, and OSMnx reads ./cache by default, so this works OFFLINE and
# produces a connected 13,486-node / 19,117-edge graph. Other AOIs need network.
# Without any graph, /graph/source returns 503 — nothing is synthesised.
python scripts/download_data.py

uvicorn app.main:app --reload --port 8000
curl localhost:8000/graph/source     # record this fingerprint with any result
```

### Frontend

```bash
cd frontend
npm ci
npm run dev                    # http://localhost:3000
```

### Docker

```bash
cp backend/.env.example .env   # set GROQ_API_KEY
docker compose up --build
```

Notes:
* `NEXT_PUBLIC_API_BASE` is **inlined at build time**. Override it as a build
  arg, not a runtime environment variable, and point it at the URL the browser
  reaches (the published host port), not the compose service name.
* `backend/data/` is mounted from the host. Data artifacts are never baked into
  the image; see [`backend/data/README.md`](backend/data/README.md).
* Enable segmentation with
  `BACKEND_REQUIREMENTS=requirements-ml.txt ENABLE_ML=true docker compose up --build`.

### Tests

```bash
cd backend && python -m pytest tests/ -q
STRICT_GRAPH_CACHE=true python -m pytest tests/ -q    # reproducibility mode
```

## Data and research records

The feature inventory and implementation gates are in the [research handoff](RESEARCH.md). Setup instructions for optional geospatial datasets are in the [data guide](backend/data/README.md). The two [synthetic intervention](experiments/POSTMORTEM_H2.md) and [sampling sensitivity](experiments/POSTMORTEM_A5.md) records describe earlier experiments. The [historical claim audit](CLAIMS.md) and [research closure](RESEARCH_CLOSURE.md) remain available for interpreting those results.

The API advertises its installed routes and request schemas at `/docs`. Verify live road restrictions, speeds, water levels and facility status independently before using any result outside a course demonstration.

For a meaningful retraining run, increase the geographically separate sample before changing the architecture, for example `--train-tiles 160 --val-tiles 40 --test-tiles 40`. The trainer weights sparse road pixels and selects its probability threshold on validation imagery; leave the test city untouched. For local deployment, label raw, georeferenced imagery in the target region and keep screenshots with road overlays out of training and evaluation.
