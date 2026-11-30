# Route Resilience System

Route Resilience System is a course project for analysing how an urban road network responds to disruption. It combines an OpenStreetMap-based Bengaluru simulation with an experimental satellite-image road-segmentation workflow.

## Features

- Interactive road-network map with graph source and provenance details.
- Shortest-path and alternative-route comparison after selected junction closures.
- Critical-junction analysis using approximate betweenness centrality.
- Cascading-closure scenario based on centrality after each graph perturbation.
- Relative-depth terrain exposure scenario when a DEM is installed.
- Facility accessibility and equity analysis when the required source data are installed.
- Satellite-image road segmentation with a pretrained SegFormer MIT-B2 checkpoint.
- Resolution-preserving sliding-window inference with Gaussian blending, configurable overlap, batch size, and optional flip TTA.
- Image-mask explanation view, skeleton graph construction, and bounded topology healing. This experimental image graph is separate from the Bengaluru OSM graph.

## Project structure

| Location | Purpose |
|---|---|
| `backend/` | FastAPI API, simulations, graph pipeline, ML pipeline, tests |
| `frontend/` | Next.js dashboard |
| `notebooks/route_resilience_native_training_colab.ipynb` | Colab GPU notebook for native-resolution SegFormer training |
| `backend/data/` | Local datasets, checkpoints, and optional simulation artifacts; excluded from Git |
| `docs/Route_Resilience_IEEE_Report.tex` | IEEE-format project report source |

## Run locally on Windows

Open two PowerShell terminals from the repository root.

### Backend

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-ml.txt
Copy-Item .env.example .env
python -m uvicorn app.main:app --reload --port 8000
```

Open `http://127.0.0.1:8000/docs` to inspect the API. The first Bengaluru graph load uses the included OSM cache if it is available; another city requires network access to OpenStreetMap/Overpass.

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

## Environment configuration

Create `backend/.env` from `backend/.env.example`. The important settings are:

```dotenv
# Bengaluru study area
STUDY_AREA=bengaluru
AOI_SOUTH=12.9200
AOI_WEST=77.5700
AOI_NORTH=12.9900
AOI_EAST=77.6400

# Experimental road-mask model
ENABLE_ML=true
MODEL_VARIANT=segformer
MODEL_ENCODER=mit-b2
MODEL_CHECKPOINT=data/checkpoints_protected/stratified_segformer_mit_b2.pth
TILE_SIZE=256
INFERENCE_OVERLAP=0.5
INFERENCE_BATCH_SIZE=4
INFERENCE_FLIP_TTA=false

# Optional, clearly labelled synthetic traffic demonstration -- not survey data
ALLOW_SYNTHETIC_OD=false
```

The checkpoint is local and deliberately excluded from Git. If it is absent, image segmentation reports that the model is unavailable while OSM-based graph tools continue to work. Keep `INFERENCE_FLIP_TTA=false` for normal website use; it increases inference time and is intended for evaluation.

### Change city

Set `STUDY_AREA=pune` or `STUDY_AREA=bengaluru`, restart the backend, and reload the page. For a custom place, set `STUDY_AREA=custom` and update all four `AOI_*` values together. A new bounding box creates a different OSM graph and invalidates graph metrics cached for Bengaluru. Flood analysis also requires a DEM covering the new area.

## Optional simulation data

Several features return an explicit data-unavailable result until their source files are installed:

| Feature | Required local artifact |
|---|---|
| Flood exposure | `backend/data/rasters/dem.tif` |
| Traffic impact | `backend/data/census/od_matrix.csv` |

For a classroom-only traffic demonstration without a survey, generate deterministic synthetic matrices from the saved city road graphs, then opt in explicitly:

```powershell
cd backend
.\.venv\Scripts\python.exe scripts\generate_synthetic_od.py --city bengaluru
.\.venv\Scripts\python.exe scripts\generate_synthetic_od.py --city pune
```

Set `ALLOW_SYNTHETIC_OD=true` and select the matching `STUDY_AREA`. The API labels every resulting traffic response as `synthetic`; the generated trip counts are a gravity-model illustration, not measured traffic or a valid planning estimate.
| Road-condition forecast | `backend/data/infrastructure/road_conditions.csv` |
| Accessibility/equity | population and facility data described by the API response |

See [`backend/data/README.md`](backend/data/README.md) for expected schemas and provenance rules.

## Share the training notebook

Commit and push this repository, then send your teammate the GitHub repository URL. They can download the notebook directly from `notebooks/route_resilience_native_training_colab.ipynb` or open it in Colab.

The notebook itself is small; the dataset and checkpoints are not. To run it, your teammate needs access to the same Drive folder structure used by the notebook:

```text
MyDrive/RouteResilience/
  repo/route_resilience_colab_source.zip
  data/spacenet_roads/native_archive_parts/
  checkpoints_protected/checkpoint_parts/
  results/
```

Share that `RouteResilience` Drive folder with them, or ask them to create the same structure using their own authorised SpaceNet data and checkpoint. The notebook validates archive parts and the protected checkpoint hash before training. For website deployment only, they need the reassembled `stratified_segformer_mit_b2.pth` checkpoint, not the 2.7 GB native training archive.

## Training and interruption behaviour

The current trainer saves the **best validation checkpoint**: model weights, architecture metadata, selected threshold, and validation metrics. It does not save optimizer state, scheduler state, or random-generator state. Therefore an interrupted run cannot continue exactly from its last epoch. You can use the saved best checkpoint for inference, but restarting training currently begins from epoch 1.

For long runs, use the Colab notebook because it writes the best checkpoint directly to Drive after each validation improvement. Do not overwrite the deployed checkpoint until a completed validation and test comparison supports replacement.

## Test and build checks

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests -q

cd ..\frontend
npm run build
```

## Scope

The Bengaluru workflow is a scenario-analysis tool built on mapped roads. The satellite workflow is an experimental road detector trained on a limited SpaceNet subset. Outputs from uploaded imagery should be reviewed before being used to change a geographic road graph or make planning decisions.
