# Can satellite road masks support road-access planning after a closure?

**Research handoff · 28 November 2026**
The course project has two experiments. In the first, a model identifies candidate road pixels in satellite imagery and a reviewer inspects its mistakes. In the second, a planner closes junctions on a mapped Bengaluru network and compares a trip before and after the closure. Connecting the two experiments requires geographically aligned, independently verified road observations. Until then, each has its own ground truth and result.

## A paper the team can write

**Proposed question.** How well does a road-segmentation model transfer to a new city, and what evidence would justify using its predictions to update a road-access map? A narrow, testable contribution is an audit of the gap between pixel overlap and usable connectivity. A missed bridge can break a journey even when most road pixels are correct. Conversely, one predicted connection between an overpass and a road below it can create a trip that is physically impossible. SpaceNet's organizers make path similarity part of the evaluation of road extraction. [Van Etten, Lindenbaum and Bacastow, SpaceNet](https://arxiv.org/abs/1807.01232)

**Operational question for the demo.** Can a trip between two chosen junctions still be made under a specified closure assumption? In the planner, pick a start and choose a mapped hospital or clinic as the destination. Show the original route, the detour or loss of connectivity, and the assumptions behind travel time. The facility location snaps to a road junction. Entrance access and clinical services need separate confirmation. Flood disruption and access to emergency medical services have been studied together using observed events. Our constant water surface is a sensitivity experiment. A claim about a historical flood requires a dated inundation layer or closure observations and contemporaneous roads. [Road network disruptions during extreme flooding events and their impact on access to emergency medical services](https://www.sciencedirect.com/science/article/pii/S0048969724072978)

## Data and methods

| Input | How to use it | Main source of uncertainty |
|---|---|---|
| SpaceNet 3 pansharpened RGB and road centerlines | Fit a binary U-Net. For the pilot, sample 16 Las Vegas parent tiles for training, four Shanghai tiles for checkpoint selection and four Paris tiles for the final check. Seed 42, four non-overlapping quadrants per parent, each resized to 256 × 256. | The training target is a 16-source-pixel-wide line drawn around a labeled centerline. This width defines the task and can change IoU. The 16 Paris chips represent only four independent parent tiles. [SpaceNet dataset and labeling guide](https://spacenet.ai/spacenet-roads-dataset/) |
| OpenStreetMap drive network | Identify junctions by their mapped IDs. Fix the graph fingerprint, start, destination, closure set and weighting before comparing routes. | The local analysis graph is undirected. Class-based speeds, missing one-way restrictions, road works and the boundary of the study area limit which detours it can represent. [OSMnx author documentation](https://osmnx.readthedocs.io/en/stable/) |
| Local elevation raster | Sample valid elevations at junctions. Apply a chosen water surface in the same vertical datum. Count exposed junctions, incident segments and unknown samples. | Terrain elevation alone cannot resolve road deck height, drainage, flow barriers or actual passability. Verify the provenance of the local file separately. USGS SRTM global elevations use EGM96. [USGS SRTM specification](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-digital-elevation-shuttle-radar-topography-mission-srtm-1) |
| Building footprints and replacement values, for a later loss study | Intersect a validated depth grid with building geometries. Assign occupancy, calculate exposed floor area, then apply a regional depth–damage curve and dated unit cost. Record unclassified area separately. | A footprint alone supplies neither occupancy nor floor count. Costs require a documented country, currency and price year. Report coverage and sensitivity before any monetary total. [Huizinga, de Moel and Szewczyk, JRC flood depth–damage functions](https://publications.jrc.ec.europa.eu/repository/handle/JRC105688) |

## Evaluation protocol

1. Fix the split by geography before tiling. Train the U-Net with an ImageNet-initialized ResNet-18 encoder. Choose both the checkpoint and probability threshold by Shanghai foreground IoU, then evaluate Paris once. ResNet is the feature encoder. Junction IDs on the Bengaluru map come from OSM. Do not use rendered map screenshots: labels and road overlays leak the target into the input.
2. Pool true positives, false positives and false negatives on held-out imagery. Report foreground IoU, precision and recall, plus all-road and all-background baselines. Report counts alongside ratios, particularly for low road coverage. The first sorted test chip is the example figure, selected independently of its score.
3. For the full study, add a simple train-only pixel classifier, repeat training over several seeds and expand the number of independent parent tiles. Report per-tile results and bootstrap by parent tile. Keep a fresh city or region for the final comparison after changing any model using pilot findings.
4. Trace representative omissions and false connections. Compare reference and predicted graphs in the **same pixel or metric coordinate frame**. Fix the snapping distance, path-pair sample and treatment of disconnected pairs before comparing path similarity. Record false joins at overpasses and inferred links introduced by healing.
5. For Bengaluru, preselect trip pairs and compare baseline, manually specified closures and DEM scenarios. Report reachable pairs, severed pairs and median detour **among pairs that remain reachable**. Log raster coverage and excluded pairs. A zero detour and an unreachable destination are distinct outcomes.

## Pilot results from this checkout

| Method | Foreground IoU | Precision | Recall |
|---|---:|---:|---:|
| Predict background everywhere | 0.00% | Undefined | 0.00% |
| Predict road everywhere | 2.03% | 2.03% | 100.00% |
| U-Net with ResNet-18 | 3.53% | 14.73% | 4.44% |

The fourth of six epochs attained the best Shanghai validation IoU (13.64%). On 1,048,576 Paris test pixels, the selected checkpoint produced 945 true positives, 5,470 false positives and 20,359 false negatives. It recovered roughly one in 23 labeled road pixels. This pilot clears the all-road IoU baseline by 1.50 percentage points and provides weak evidence for transfer. It cannot support routing from its predicted masks. The four parent tiles are too few for a city-wide accuracy estimate. The next experiment should compare more independent regions and a simple trained baseline before tuning on these failures. [Counts and checkpoint digest](frontend/public/road-pilot/evaluation.json)

### Did any reference paths survive in the predicted mask?

On each Paris chip, we skeletonized the reference mask and sampled up to 100 distinct pairs of centerline pixels in the same eight-connected reference component, at least 32 pixels apart. The evaluator draws at most 5,000 candidates per chip with seed 42 plus the sorted chip index. Each endpoint can snap up to three pixels to predicted road. A pair survives if both snapped endpoints share an eight-connected predicted component. This measures connectivity inside the cropped raster. It cannot determine grade-separated crossings or travel time.

Across 13 eligible chips, the evaluator sampled **1,123 pairs**. Both endpoints snapped for **21** pairs. **Zero** pairs retained a connected path in the predicted mask. Pairs share pixels and parent imagery, so they are repeated observations from four tiles. The result explains a concrete demo design decision: the pilot can propose image regions for review, while mapped roads provide the network for route comparisons. [Reproducible evaluation](backend/scripts/evaluate_road_pilot.py)

## Bengaluru terrain sensitivity

The live API sampled all 13,486 mapped junctions in the local graph. The minimum valid sampled elevation was 877 m and the maximum was 946 m. The table counts one edge once even when both endpoints are below the scenario level. These are reproducible model outputs for the supplied raster. A comparison to a dated flood footprint is still required to assess inundation accuracy.

| Constant water surface | Junctions at or below level | Incident road segments removed |
|---:|---:|---:|
| 890 m | 2,261 | 3,363 |
| 910 m | 9,866 | 14,031 |
| 930 m | 13,334 | 18,949 |

Reproduce with `POST /simulate/flood` and a JSON body such as `{"water_depth_m": 33}` (or the legacy absolute `water_level` field). The graph fingerprint was `168295173ddc997e664d0cc06342af800cb245fb80cde7c7519f243c95a2d2b1`. The SHA-256 of the local DEM was `2fb3b859474c6dced7991184a2ed63a99051cb53c77a907d20159748632abd06`. These identifiers verify the input versions. The DEM file's original acquisition record still needs to be attached to a paper submission.

## What the teammate can draft now

Write the introduction around one decision made by a mapping analyst. Use a methods figure with imagery → prediction → human review on one row and mapped roads + specified closures → route comparison on another. Mark the georeferenced review step as future work. Table 1 can use the dataset split above. Table 2 should use the machine-generated counts after evaluation. Figure 2 should show the held-out image, reference mask and prediction at the same scale. In the discussion, explain how domain shift and the undirected graph constrain the findings.

The repository also contains a previous synthetic-graph intervention study. Its own postmortem reports a failed intervention hypothesis. Cite that result only for its original graphs and objective. It supplies no local flood labels or Bengaluru validation. [Original experiment record](experiments/POSTMORTEM_H2.md)

## Function inventory and release gates

| Capability | What can be demonstrated | Evidence or dependency |
|---|---|---|
| Graph source, GeoJSON, metrics, centrality and criticality | Read the active mapped network, component membership and sampled centrality. | Pin the fingerprint. Normalized rankings depend on the sample and graph boundary. |
| Segment, explain, change detection | Run a trained binary road model, inspect a saliency overlay and compare predicted road pixels on registered image pairs. | The checkpoint and raster dependencies are required. Appearance change needs manual review. |
| Graph build and heal | Skeletonize a mask and inspect connectivity after proposed links. | Links are algorithmic guesses in tile coordinates. A georeferenced reference network is required to evaluate routing accuracy. |
| Route, close junctions, flood and flood curve | Compare a selected trip and identify junctions below an absolute elevation. | DEM coverage is reported. Directionality and deck clearance remain field-validation gates. |
| Cascade, scenario comparison, timeline, fragility and resilience score | Measure graph changes under assumed closures and repair schedules. | Topology, speed assumptions and simulation rules determine outputs. Additional iterations are scenarios, not dated forecasts. |
| Intervention comparison, prescription, vulnerability, recommendations and investment simulation | Research-only graph perturbation and comparison. | Indicative costs and ranks have no calibrated fiscal or engineering meaning. The prior study did not validate a preferred policy. |
| Hospital, emergency-service and equity layers | Snap mapped facility locations to the graph and compare access. | Overpass availability, POI completeness and a local vulnerability or population dataset govern coverage. A clinic marker cannot establish trauma-care capacity. |
| Meeting points and shelter assignment | Cluster surviving junctions for site review, or assign supplied demand to supplied shelter capacities subject to modeled travel time. | Meeting-point density counts graph junctions. The allocation needs actual shelter and demand records for a real exercise. |
| Traffic and asset degradation | Compute closure delays for supplied OD counts. The degradation endpoint consumes a road-condition inventory. | Counts, speed assumptions and survey date determine trip results. The degradation assumptions require local calibration. |
| Reports and copilot | Export graph summaries or ask about context available to the configured language model. | PDF output is descriptive. Provider credentials are required for chat. Generated text needs verification against numeric endpoints. |

## Shortest integration path

| Order | Deliverable | Acceptance evidence |
|---|---|---|
| 1 · Course demo | Remove invented impact counts. Display graph source and DEM coverage. Compare an actual baseline trip and a chosen closure. | Repeat with the same input, a disconnected trip and a missing raster. Inspect the measured outputs and the unavailable state. |
| 2 · ML pilot, parallel with the demo | Prepare named SpaceNet chips, fit the model, score a geographically separate test set and show a replayable example. | Record the checkpoint SHA-256, sample IDs, confusion counts and the actual HTTP inference response. |
| 3 · Research experiment | Obtain georeferenced imagery and independently traced reference roads for a held-out local area. Evaluate segmentation, topology and route reachability together. | Reproduce the same-area baseline and paired comparison from a fixed data manifest. Report failure cases and uncertainty. |
| 4 · Field validation | Add a directed drive graph, dated observed closure extents, facility entrance locations and a source for road speeds. | Compare predicted detours and facility access against dated reference cases. Add damage costing only after local exposure and valuation are available. |

## Reproducing the pilot

Run these commands from `backend` with the project Python environment and ML dependencies. The first command downloads public SpaceNet data. The training command writes the selected checkpoint at `data/checkpoints/best_model.pth`. Use `--checkpoint` and set `MODEL_CHECKPOINT` for evaluation to preserve a different trained model.

```powershell
.\.venv\Scripts\python -m scripts.prepare_road_pilot
.\.venv\Scripts\python -m app.ml.train --data-dir data/spacenet_roads/pilot/train --val-dir data/spacenet_roads/pilot/val --tile-size 256 --batch-size 4 --encoder resnet18 --epochs 6 --lr 0.001
.\.venv\Scripts\python -m scripts.evaluate_road_pilot
```

Pilot inputs and model weights are local artifacts. Use the evaluation output in `frontend/public/road-pilot/evaluation.json` for numerical claims. The generated example includes a transformed SpaceNet image and a rasterization of its road labels. Retain dataset attribution when sharing the figure.

The download script accepts `--train-tiles`, `--val-tiles`, and `--test-tiles`; increase those counts by geography before changing the model. The loss weights rare road pixels and the saved checkpoint carries the best validation threshold. A production-quality local study needs independently traced, raw local imagery, split by place and acquisition date; the supplied map screenshot is useful only as a qualitative domain-shift example.

The published example and its reference raster are cropped, contrast-scaled and resized derivatives of SpaceNet 3. Credit SpaceNet and preserve the license when distributing the figure. [Dataset](https://spacenet.ai/spacenet-roads-dataset/) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
