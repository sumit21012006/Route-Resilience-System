# Route Resilience System

Route Resilience System is a decision-support course project for analysing how an urban road network responds to closures, flooding, and traffic demand. It combines OpenStreetMap road graphs for Bengaluru and Pune with an experimental SegFormer road-segmentation workflow for uploaded satellite images.

## Available features

- Interactive city road atlas with junction and segment inspection.
- Betweenness criticality, articulation points, graph metrics, and provenance.
- Junction-closure ablation and cascading-failure simulation.
- Emergency routing, alternative routes, meeting-point selection, and relief-camp allocation.
- Relative flood-depth exposure using city-specific DEM rasters.
- Traffic-impact modelling using clearly labelled synthetic OD demonstrations when explicitly enabled.
- Hospital, fire-station, and police accessibility from cached or live OpenStreetMap facilities.
- Single-image road segmentation with a pretrained SegFormer MIT-B2 checkpoint.
- Resolution-preserving tiled inference, Gaussian overlap blending, confidence maps, Grad-CAM, skeleton graph extraction, and bounded topology healing.
- Optional Groq-backed planning copilot when an API key is supplied.

## Repository layout

| Location | Purpose |
|---|---|
| `backend/` | FastAPI service, graph algorithms, simulation, ML inference/training, and tests |
| `frontend/` | Next.js dashboard |
| `backend/data/` | Bundled city graphs, DEMs, synthetic OD fixtures, and data documentation |
| `notebooks/04_full_data_preprocessing_pipeline.ipynb` | Native-resolution data preparation and feature engineering |
| `notebooks/05_segmentation_training_and_evaluation.ipynb` | Training, validation, XAI, and topology evaluation |
| `notebooks/route_resilience_native_training_colab.ipynb` | Colab GPU training workflow |
| `notebooks/route_resilience_kaggle.ipynb` | Kaggle GPU fine-tuning workflow |
| `docs/Route_Resilience_IEEE_Report.tex` | IEEE-format project report source |
| `docs/Route_Resilience_Viva_Talking_Script.md` | Demonstration script and viva preparation |

## Faculty package: fastest setup on Windows

The faculty ZIP includes the deployed checkpoint, Bengaluru and Pune graphs, and both DEMs. Extract it to a normal writable folder, open PowerShell in that folder, then run:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup_faculty.ps1
powershell -ExecutionPolicy Bypass -File .\start_demo.ps1
```

The setup script creates `backend/.venv`, installs the ML-enabled backend requirements, installs frontend packages with `npm ci`, and creates local environment files from the committed examples. The first installation needs internet access and several gigabytes of free disk space because PyTorch is included. After both servers start, open `http://localhost:3000`.

Prerequisites: 64-bit Python 3.10-3.12, Node.js 20 LTS or newer, npm, and Windows PowerShell. An NVIDIA GPU is optional; CPU inference works but is slower.

## Manual setup

Open two PowerShell terminals from the repository root.

### Backend

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-ml.txt
Copy-Item .env.example .env
python -m uvicorn app.main:app --reload --port 8000
```

Open `http://127.0.0.1:8000/docs` for the API schema.

### Frontend

```powershell
cd frontend
npm ci
Copy-Item .env.local.example .env.local
npm run dev
```

Open `http://localhost:3000`.

## Environment configuration

Create `backend/.env` from `backend/.env.example`. The defaults run the Bengaluru demonstration:

```dotenv
STUDY_AREA=bengaluru
AOI_SOUTH=12.9200
AOI_WEST=77.5700
AOI_NORTH=12.9900
AOI_EAST=77.6400

ENABLE_ML=true
MODEL_VARIANT=segformer
MODEL_ENCODER=mit-b2
MODEL_CHECKPOINT=data/checkpoints_protected/stratified_segformer_mit_b2.pth
TILE_SIZE=256
INFERENCE_OVERLAP=0.5
INFERENCE_BATCH_SIZE=4
INFERENCE_FLIP_TTA=false

ALLOW_SYNTHETIC_OD=false
GROQ_API_KEY=
```

Set `STUDY_AREA=pune` and restart the backend to load the bundled Pune graph and `dem_pune.tif`. Named study areas select their saved graph and DEM; the four AOI coordinates are used for external facility queries. For a new city, use `STUDY_AREA=custom`, update all four `AOI_*` values, and allow the backend to download an OpenStreetMap graph.

Set `ALLOW_SYNTHETIC_OD=true` only for the labelled classroom traffic demonstration. The included OD matrices are generated gravity-model examples, not survey observations and not valid planning evidence.

Keep `INFERENCE_FLIP_TTA=false` for normal use. TTA can improve evaluation stability but increases latency. If CUDA-enabled PyTorch is installed, the model automatically uses the GPU.

## Data availability and provenance

The repository/faculty package contains the two city road graphs, Bengaluru and Pune DEMs, cached demonstration facilities, and synthetic OD fixtures. Missing optional inputs return an explicit data-unavailable response instead of fabricated values. See [`backend/data/README.md`](backend/data/README.md) for schemas, provenance, and limitations.

The deployed model checkpoint is intentionally excluded from ordinary Git history because it is about 105 MB. It is included in the faculty ZIP at:

```text
backend/data/checkpoints_protected/stratified_segformer_mit_b2.pth
```

## Training and evaluation

The deployed MIT-B2 model was selected on validation data from a leakage-safe multi-city SpaceNet split. The completed ablation table and the IEEE report describe the measured configuration. The native-resolution run stopped after early stopping; its best checkpoint was epoch 11. Training scripts save the best model and history, but they do not save optimizer/scheduler/RNG state, so an interrupted run can be fine-tuned from saved weights but cannot be resumed exactly.

Use the preprocessing and training notebooks for a reproducible walkthrough. Large SpaceNet source imagery is not distributed in Git or the faculty runtime package.

## Verification

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests -q

cd ..\frontend
npm run build
```

## Scope and limitations

The city simulations operate on mapped OpenStreetMap roads. The Vision page is a separate experimental detector trained on a limited SpaceNet subset; it does not automatically replace the city graph. Uploaded imagery, synthetic traffic, flood exposure, and generated recommendations require human review before any real planning use.
