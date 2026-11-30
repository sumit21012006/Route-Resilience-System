# Route Resilience System
## Presentation Script and Viva Preparation Guide

**Project team:** Prof. Dr. Kalyani Ghuge, Adish Nair, Sumit P. Mane, Nihar Mehakare, and Apurva Mengule<br>
**Department:** Computer Science and Engineering (AI & ML), Vishwakarma Institute of Technology, Pune

---

## 1. The project in one sentence

Route Resilience is a decision-support prototype that represents a city road network as a graph, tests how closures and floods affect connectivity and routes, and uses a trained satellite-image segmentation model to explore how roads could be extracted when an existing map is incomplete.

## 2. Thirty-second answer

Use this if the examiner begins with, “What is your project?”

> Our project studies what happens to an urban road network during disruption. We obtain a geographic road graph from OpenStreetMap, where junctions are nodes and road segments are edges. We calculate critical junctions, simulate closures and terrain exposure, and compare normal and disrupted routes. We also trained and evaluated road-segmentation models on SpaceNet imagery. The current deployed image model is a pretrained SegFormer MIT-B2. Its output is converted into an experimental road graph through skeletonization and bounded gap healing. We keep this image-derived graph separate from the geographic city graph because an unverified prediction should never silently replace mapped roads.

## 3. The problem we are solving

### Talking script

> During a flood, landslide, accident, or infrastructure failure, the question is not simply whether a road exists. The useful questions are: Which junctions carry many routes? Which closure splits the network? Can an ambulance still reach a hospital? How much longer is the alternative route? Which areas become isolated?
>
> Ordinary navigation applications find a route under current conditions, but our project is designed for controlled what-if analysis. The user can deliberately remove junctions, run a cascading-stress model, compare routes, and inspect a resilience score and its components.
>
> The second problem is map availability. OpenStreetMap is useful, but a disaster or recent development can make any static map incomplete. We therefore added an experimental satellite-image pipeline. It predicts road pixels, converts them into a graph, and allows us to inspect whether the predicted topology is connected enough for analysis.

### Strong one-line motivation

> A road mask tells us where road-like pixels are; a graph tells us whether people can still travel through them.

## 4. Objectives

State four objectives rather than reading a long list.

> First, build a reproducible road graph for a selected study area. Second, identify structural bottlenecks and quantify the effect of selected failures. Third, compare normal and disrupted routes and support emergency-access analysis. Fourth, evaluate whether deep-learning road segmentation can supply useful topology when mapped data are incomplete.

The present system supports Bengaluru and Pune profiles. Bengaluru is the primary bundled demonstration. Pune is an additional study-area profile with its own saved road graph and DEM.

## 4.1 Slide 2 — four distinct solution pillars

Use these four boxes on the **Our Solution** slide instead of repeating the same road-extraction point.

### INTEGRATED ROAD EXTRACTION & GRAPH INTELLIGENCE

**AI-powered extraction of road-probability masks from satellite imagery, followed by skeletonization and bounded healing to build reviewable vector networks.**

### DISASTER-AWARE NETWORK STRESS TESTING

**Graph-based simulation of junction closures, cascading stress and terrain-based flood exposure to reveal bottlenecks, fragmented zones and access loss.**

### RESILIENCE-BASED EMERGENCY ROUTING

**Comparison of baseline and disrupted routes to identify detours, unreachable locations and practical alternatives for emergency access.**

### EXPLAINABLE MULTI-CITY DECISION SUPPORT

**Interactive Bengaluru and Pune analysis with centrality maps, scenario comparison, Grad-CAM and provenance labels for transparent planning.**

---

# Part I — Architecture walkthrough

## 5. How to introduce the architecture diagram

> This diagram shows the complete proposed architecture. Some blocks are implemented in the current prototype and some are planned operational extensions. I will distinguish them rather than claiming that every source and model shown here is already connected.

That sentence is important. The supplied diagram includes Sentinel-2, Resourcesat LISS-IV, Cartosat-3, multi-temporal fusion, DeepLabV3+, cloud removal, and occlusion-aware learning. The current repository does **not** implement every one of those blocks.

## 6. Layer 1: data acquisition

### Talking script

> The system has two different data streams. The first is a geographic road network from OpenStreetMap. This is the basis of the city simulation because it contains coordinates, road geometry, lengths, and road attributes. The second is RGB satellite or aerial imagery for road segmentation.
>
> Model training currently uses the SpaceNet Roads dataset, specifically imagery from Las Vegas, Shanghai, and Paris. For disaster operations, the proposed sources include Sentinel-1 or Sentinel-2, ISRO Bhuvan products, Resourcesat, Cartosat, or authorised commercial imagery. Those live feeds are a proposed integration; the current website accepts an uploaded image rather than automatically tasking a satellite.

### Why two sources?

OSM provides usable graph geometry immediately. Imagery can reveal unmapped roads or post-event change, but it requires interpretation and validation. The system therefore treats OSM as the geographic analysis graph and the image result as experimental evidence.

### Operational disaster-imagery answer

> During cloudy floods, radar imagery such as Sentinel-1 is preferable because it can observe through cloud and at night. For clear optical scenes, Sentinel-2 or higher-resolution authorised imagery may be used. In India, an urban authority can also obtain event products through ISRO/NRSC Bhuvan disaster services. The imagery must retain coordinates, acquisition time, resolution, and licence information.

## 7. Layer 2: preprocessing

### Implemented now

- RGB decoding for PNG, JPEG, and supported GeoTIFF input.
- ImageNet mean and standard-deviation normalization.
- Identical geometric transforms for images and masks.
- Nearest-neighbour handling for mask geometry.
- Foreground-biased training crops.
- Brightness, contrast, colour, gamma, blur, and noise augmentation in the strong-augmentation configuration.
- Native-resolution overlapping inference instead of resizing the complete screenshot into a square.

### Talking script

> Preprocessing must preserve the road label. A rotation or crop applied to the image must be applied identically to its mask. Radiometric augmentation changes only the image, never the class mask. Mask resizing uses nearest-neighbour interpolation because bilinear interpolation would create invalid fractional labels at the boundary.
>
> Deployment scale was a major issue in this project. The old path compressed an entire Pune screenshot into one small square, destroying narrow streets. The corrected path processes overlapping tiles at the original aspect ratio and blends probability maps with a Gaussian window. We average probabilities, not hard binary masks, and threshold only after blending.

### Proposed but not yet complete

- Automatic cloud and shadow masking.
- Radiometric harmonisation between different satellite sensors.
- Automatic image registration between pre-event and post-event acquisitions.
- Live STAC/Bhuvan imagery search by area and date.

## 8. Layer 3: AI-based road extraction

### Talking script

> We compared a convolutional U-Net with a ResNet34 encoder against SegFormer with a pretrained MIT-B2 encoder. U-Net uses skip connections to recover local boundary detail. ResNet34 provides pretrained visual features and residual blocks. SegFormer uses a hierarchical transformer encoder and combines multiscale features in a lightweight segmentation decoder.
>
> The deployed model is SegFormer MIT-B2 because it achieved the best validation road-present mean IoU among our completed configurations. Pretraining matters: the MIT-B2 backbone begins with visual features learned from a large image corpus rather than learning every edge and texture from our limited road dataset.

### Exact model output

The model returns a one-channel logit map. A sigmoid converts each logit (z_i) into road probability:

\[
p_i=\frac{1}{1+e^{-z_i}}.
\]

The saved validation threshold converts probability into a binary road mask:

\[
\hat y_i=\mathbb{1}[p_i\geq\tau].
\]

The deployed completed checkpoint uses a threshold of approximately 0.55 in the recorded Pune diagnostic. The threshold is selected on validation data, not on test images.

### Loss function

> Roads occupy a small part of most images, so ordinary accuracy can be misleading. A model could label nearly everything as background and still obtain high accuracy. We combine weighted binary cross-entropy with soft Dice loss.

\[
\mathcal{L}=0.5\mathcal{L}_{BCE}+0.5\mathcal{L}_{Dice}
\]

\[
\mathcal{L}_{Dice}=1-\frac{2\sum_i p_i y_i+10^{-6}}
{\sum_i p_i+\sum_i y_i+10^{-6}}.
\]

Binary cross-entropy supervises individual pixels. Dice loss directly rewards overlap and is less dominated by background pixels. The completed best SegFormer configuration used positive-class weight 2 rather than 8 because larger weights increased false positives without giving a consistent IoU gain.

### Training configuration to remember

- Optimizer: AdamW.
- Learning rate: (10^{-4}) in the native baseline configuration.
- Weight decay: (10^{-4}).
- Scheduler: cosine annealing.
- Maximum schedule: 80 epochs.
- Early-stopping patience: 15 epochs.
- Training patch size: 256 pixels for the completed ablation checkpoint.
- Model selection: validation road-present mean IoU.
- Threshold selection: validation probabilities only.
- Test set: reported after selecting the final candidate.

Do not claim that training completed for all 80 epochs. Early stopping and best-checkpoint selection mean the best epoch can occur earlier. The completed SegFormer row records best epoch 70.

## 9. Why SegFormer, U-Net, and ResNet are not interchangeable names

> U-Net is a complete encoder-decoder segmentation architecture. ResNet34 is used as the U-Net encoder; it is not the whole segmentation model. SegFormer is a different segmentation architecture whose encoder is a hierarchical Mix Transformer, here MIT-B2. We compared complete pipelines, not three interchangeable classifiers.

## 10. Grad-CAM and confidence

### Talking script

> The confidence view shows the road probability at each pixel. Grad-CAM answers a different question: which internal image regions influenced selected road predictions? It is an attribution map, not another road mask and not a calibrated confidence score.
>
> We corrected a deployment inconsistency in Grad-CAM. The old explanation compressed the full image and optimised the mean road score, while the mask used tiled inference. This could highlight a river even when the final mask rejected it. The current implementation uses the same reflected windows, normalization, overlap, original resolution, Gaussian blending, and saved threshold as mask inference. It explains only pixels classified as road within each tile.

Even after this correction, Grad-CAM can highlight context outside a predicted road. A river bank, shadow, or roof edge may contribute to a nearby decision. Red means “strong relative influence within this image,” not “100 percent road.”

## 11. Layer 4: road-network reconstruction

### Talking script

> A binary road mask is thick and raster-based. To perform network analysis, we thin it to a one-pixel skeleton. Junctions and endpoints become nodes; chains of skeleton pixels become edges. This creates a graph in image-pixel coordinates.
>
> Segmentation can leave small gaps because of trees, shadows, or weak contrast. We therefore provide bounded topological healing. Candidate connections between nearby components are ranked geometrically, and a minimum-spanning-tree or disjoint-set procedure adds a limited set of links that reduce fragmentation.

### Essential limitation

> Healing is a geometric hypothesis, not proof that a physical road exists. It can connect two aligned fragments correctly, but it can also bridge a river, compound wall, or railway. For that reason, the healed image graph is quarantined from the OSM analysis graph and must be reviewed visually.

### What “connectivity ratio” means

The interface compares largest-component size after healing with largest-component size before healing. A value of 1.0 means healing did not enlarge the largest connected component. It does **not** mean 100 percent segmentation accuracy.

## 12. Layer 5: graph intelligence

### Nodes and edges

> In the city graph, a node is normally a junction or road endpoint. An edge is a road segment connecting two nodes. The edge stores length, estimated speed, and modelled travel time. Nodes are not buildings, road pixels, or arbitrary hardcoded dots.

### Betweenness centrality

For node (v):

\[
C_B(v)=\sum_{s\ne v\ne t}\frac{\sigma_{st}(v)}{\sigma_{st}},
\]

where \(\sigma_{st}\) is the number of shortest paths between (s) and (t), and \(\sigma_{st}(v)\) is the number of those paths passing through (v).

### Talking script

> Betweenness identifies junctions that mediate many shortest paths. A high score means the node is structurally important under the selected graph and edge weights. It does not directly mean high measured traffic volume. We use deterministic sampled Brandes centrality for large graphs because exact all-pairs computation is expensive. The cache includes the graph fingerprint and sample count so a result from another city or sampling configuration is not reused incorrectly.

If asked why the old map showed critical nodes only in northern Bengaluru:

> The earlier result was affected by too few sampled pivots and a cache that did not distinguish sampling configurations strongly enough. We increased the effective sample size, made cache keys sample-aware, and fingerprinted the graph. Remaining spatial concentration may still reflect network structure, but it is no longer explained by the old five-pivot calculation.

### Articulation point

An articulation point is a node whose removal increases the number of connected components. It is a strict topological property. A high-betweenness node need not be an articulation point, and an articulation point need not have the highest betweenness.

## 13. Layer 6: disaster-stress simulation

### Junction ablation

> Ablation means deliberately removing selected nodes and all incident road segments from a copy of the graph. We then recompute connectivity, routes, and resilience measures. It is a what-if experiment; the original graph remains unchanged.

### Cascading closure

> The cascade starts with user-selected failed nodes. After removing them, the system recomputes betweenness on the perturbed graph. Nodes whose centrality is at least a chosen fraction of the new maximum are marked as newly stressed and removed in the next iteration. The simulation stops when no new node qualifies, the graph becomes too small, or the iteration limit is reached.

Do not describe this as a physical traffic-flow model. It does not model queue length, signal timing, lane capacity, driver behaviour, or dynamic traffic assignment. It is a graph-stress proxy.

### Flood exposure

> The flood simulation samples DEM elevation at road junctions. The user enters water depth relative to the local minimum terrain. The backend converts that to a water-surface elevation and marks junctions at or below it as exposed.

If (h_{min}) is the minimum valid junction elevation and (d) is user-selected relative depth:

\[
h_{water}=h_{min}+d,
\qquad
V_f=\{v\in V:h(v)\leq h_{water}\}.
\]

This is a static level-set screening method. It does not simulate rainfall, drainage, river hydraulics, flow velocity, infiltration, or flood duration. Say “terrain exposure scenario,” not “flood forecast.”

### Routing

> Baseline and disrupted paths are computed with Dijkstra's algorithm using edge travel time or length. Dijkstra is suitable because edge weights are non-negative. Alternative routes are generated by penalising edges in the primary route and solving again. This encourages topologically different routes, but it is not the same as a calibrated traffic assignment model.

### Resilience index

The implemented scalar index is:

\[
RI=\frac{\text{mean baseline path time}}
{\text{mean perturbed path time}},
\]

with a declared penalty assigned to sampled pairs that become unreachable.

> A value near one means sampled travel times changed little. A lower value indicates longer or impossible trips. Because the unreachable penalty introduces a network-dependent floor, the scalar should not be compared blindly across different cities. We also report the unreachable fraction and reachable-path inflation separately; those two values are easier to interpret.

### Traffic impact and OD data

> A traffic-impact model needs origin-destination demand. Real operational use should rely on a household travel survey, transit study, mobile-network aggregate, or transport-authority matrix. For classroom demonstration, we generated deterministic synthetic OD matrices for Bengaluru and Pune using zones from the cached road graph and a distance-decay gravity model.

The Bengaluru synthetic matrix contains 1,260 positive OD pairs and approximately 360,000 demonstration daily trips. The Pune matrix contains 1,258 pairs and approximately 180,000. These totals are fixed demo scales for the small AOIs. They are not observed city-wide travel counts. The API marks all dependent results as `synthetic` and requires explicit `ALLOW_SYNTHETIC_OD=true` opt-in.

## 14. Layer 7: visualisation and decision support

> The Next.js dashboard presents the graph, centrality, facilities, closures, routes, flood exposure, traffic impact, and image-analysis outputs. The FastAPI backend owns the algorithms and data provenance. This separation keeps computational logic testable and prevents the browser from inventing scientific results.

### What Compare Scenario does

> Compare Scenario runs multiple closure sets against the same baseline graph. It helps answer whether one disruption causes more fragmentation, route inflation, or unreachable pairs than another. The comparison is meaningful only when all scenarios use the same graph, weights, and metric settings.

---

# Part II — Dataset, training, and evaluation

## 15. SpaceNet data and leakage prevention

### Talking script

> The completed ablation study used 960 SpaceNet chips drawn from Las Vegas, Shanghai, and Paris. For the production-style split, approximately 70 percent was used for training, 15 percent for validation, and 15 percent for testing, giving 672, 144, and 144 chips.
>
> We did not split neighbouring quadrants independently. Tiles originating from the same parent scene remain in one split. Otherwise nearly identical spatial content could appear in both training and validation and inflate the result. We save the deterministic manifest so every model sees the same split.

The controlled city-holdout experiment used Las Vegas for training, Shanghai for validation, and Paris for testing. This is deliberately harder because the test city is geographically unseen.

## 16. Native-resolution data preparation

> An early preparation method divided a parent image and then resized each part to 256 pixels. That lost thin-road detail. The corrected preparation cuts native-resolution 256-pixel crops with overlap and records the parent-scene identity. The native archive contains 16,800 training, 3,600 validation, and 3,600 test crops. Training on this larger set was still in progress, so we do not replace the completed deployed checkpoint without a finished validation and test comparison.

## 17. Why validation uses sliding windows

> Training sees fixed-size patches. If validation shrinks an entire large scene to that size, roads appear at a different scale. Sliding-window validation keeps the patch resolution consistent with training, overlaps neighbouring predictions, and averages probabilities in the overlap. The same method is now used by the website.

## 18. Metrics you must know

### Intersection over Union

\[
IoU=\frac{TP}{TP+FP+FN}.
\]

It measures overlap between predicted and reference road pixels. True negatives are excluded, which is useful for sparse foregrounds.

### Precision

\[
Precision=\frac{TP}{TP+FP}.
\]

High precision means predicted roads are usually correct.

### Recall

\[
Recall=\frac{TP}{TP+FN}.
\]

High recall means reference roads are usually recovered.

### Dice/F1

\[
Dice=\frac{2TP}{2TP+FP+FN}.
\]

For binary segmentation, Dice is the pixel-level F1 score.

### Empty-tile false-positive rate

This is the fraction of tiles with no labelled roads in which the model predicts at least one road pixel. It exposes hallucination on pure background scenes.

### clDice and path similarity

clDice compares skeletons and foreground support, making it relevant to thin connected structures. The project also includes a sampled shortest-path similarity approximation for stitched scenes. It must not be called the official SpaceNet APLS implementation.

## 19. Completed measured results

| Configuration | Best epoch | Validation road-present mean IoU | Test road-present mean IoU | Test Dice | Test precision | Test recall | Empty-tile FPR |
|---|---:|---:|---:|---:|---:|---:|---:|
| U-Net/ResNet34, positive weight 2 | 62 | 0.4593 | 0.4784 | 0.6565 | 0.6193 | 0.6984 | 0.3077 |
| U-Net + strong augmentation | 30 | 0.4464 | 0.4671 | 0.6569 | 0.6295 | 0.6868 | 0.3846 |
| U-Net + strong augmentation + TTA | 56 | 0.4683 | 0.4892 | 0.6784 | 0.6420 | 0.7191 | 0.0769 |
| SegFormer MIT-B2 + strong augmentation | 70 | **0.4829** | **0.4986** | **0.6853** | **0.6473** | **0.7280** | 0.2308 |

### How to present the table

> SegFormer has the highest validation and test road-present mean IoU in the completed comparison, so it is the current deployed candidate. Its test Dice is 0.6853, precision 0.6473, and recall 0.7280. Recall is higher than precision, meaning it recovers more roads but still creates false positives. The 23.1 percent empty-tile event rate sounds precise, but the test set has only 13 empty tiles; it corresponds to three affected tiles. We therefore treat it as a warning, not a stable estimate of real-world false-positive probability.

## 20. Positive-weight ablation

Completed U-Net validation road-present mean IoU:

| Positive weight | Validation IoU |
|---:|---:|
| 1 | 0.4495 |
| 2 | **0.4593** |
| 4 | 0.4514 |
| 8 | 0.4496 |

> Increasing positive weight did not monotonically improve the model. Weight 2 performed best in this controlled comparison. Weight 8 encouraged aggressive road responses and contributed to false positives. This is why class imbalance should be measured and tuned rather than answered with the largest possible weight.

## 21. Cross-city result

> In the strict city-holdout U-Net experiment, validation road-present mean IoU was 0.1697 on Shanghai and test mean IoU was 0.2212 on Paris. This large drop compared with the stratified split is direct evidence of domain shift. A model that performs reasonably on represented SpaceNet cities is not automatically validated for Pune or Bengaluru.

Possible reasons include road width, building density, vegetation, water, sensor characteristics, colour, shadows, annotation style, and screenshot resampling. The experiment demonstrates the transfer gap but does not isolate one cause.

## 22. Pune screenshot interpretation

> We tested the same checkpoint on a Pune screenshot at several input scales. The old full-image resize produced only 2.26 percent predicted road coverage. Native tiled inference at the supplied 1x scale produced 7.02 percent. This proves that the inference path changed what spatial information reached the model. It does not prove 7.02 percent accuracy because we do not have a verified Pune ground-truth mask for that screenshot.

The supplied-resolution output detected many roads but still missed canopy-covered streets and sometimes responded to riverbank-like structures. Those observations motivate Indian annotations, water supervision, and hard-negative training.

---

# Part III — Live demonstration script

## 23. Recommended five-minute demo order

### Step 1: establish the data source

> I am starting with the Road Network Map. The geographic simulation graph comes from the selected OSM study-area cache. The dots are junctions or endpoints; the lines are road segments.

Show the source/provenance if available.

### Step 2: show criticality

> This layer shows approximate weighted betweenness. Brighter high-score nodes participate in a larger share of sampled shortest paths. This is structural importance, not measured vehicle volume.

Click one node and point out its score.

### Step 3: close a junction

> I will select a junction and simulate a closure. The backend removes it from a copy of the graph, measures connectivity, and compares baseline with perturbed routes.

Show route difference, component count, or reachability.

### Step 4: show a flood scenario

> The flood control is relative water depth above the minimum valid terrain in this AOI. The result marks DEM-sampled junctions below the resulting level. This is exposure screening, not a hydrodynamic forecast.

### Step 5: show image segmentation

> This separate Vision workflow accepts an RGB image. SegFormer predicts road probability on overlapping native-resolution tiles. We blend probabilities, apply the saved threshold, and return the binary mask.

Show Original, Confidence, Road Mask, and Grad-CAM.

### Step 6: build the experimental graph

> The mask is skeletonized into nodes and edges. Healing can suggest short links between disconnected fragments. This graph remains in image coordinates and cannot replace the city graph automatically.

End with the decision-support value:

> The key contribution is the traceable path from data to road probabilities, topology, disruption, and route consequence, while keeping assumptions visible.

## 24. Demo recovery lines

If an external service fails:

> This layer depends on an external Overpass or imagery service. The core graph simulation uses a saved, fingerprinted city graph so the demonstration remains reproducible.

If the ML checkpoint is unavailable:

> The segmentation endpoint fails explicitly rather than returning a placeholder mask. The OSM-based planning functions remain independent.

If a feature reports “data unavailable”:

> This is deliberate. The provenance layer returns HTTP 503 when a required measured artifact is missing instead of manufacturing a value.

If synthetic OD results appear:

> This run is marked synthetic. It demonstrates routing mechanics under demand; it is not an observed traffic estimate.

---

# Part IV — Viva questions and model answers

## 25. Problem and novelty

### Q1. What is novel about this project?

**Short answer:** It connects road segmentation to graph-level disruption analysis while keeping the image-derived and authoritative geographic graphs separate.

**Expanded answer:** Many demonstrations stop at a visually attractive mask or centrality map. Our system traces data provenance, converts masks to topology, supports explicit failure scenarios, and reports limitations. The strongest engineering decision is that an uploaded unverified mask cannot silently replace the OSM network used for city decisions.

### Q2. Is this a prediction system or a simulation system?

It contains both. The ML component predicts a road mask from imagery. The graph component simulates stated scenarios such as junction removal or static terrain exposure. It does not predict that a disaster will occur.

### Q3. Who is the intended user?

Urban planners, disaster-management teams, transport analysts, and researchers who need rapid what-if analysis. The present version is a course-project prototype, not a certified operational platform.

### Q4. Why not simply use Google Maps?

Google Maps is designed for navigation and has licensing and reproducibility constraints. It does not expose all internal graph assumptions or allow arbitrary scientific perturbation. OSM is open and reproducible. Google screenshots are also a poor training or operational source because scale, resampling, labels, timestamps, and reuse rights may be unclear.

### Q5. Why use ML if OSM already supplies roads?

OSM is the best current basis for the geographic simulation. ML is useful when maps are stale, incomplete, or unavailable, and for comparing pre-event and post-event imagery. The model does not replace OSM automatically; it produces evidence for review.

## 26. ML architecture

### Q6. Why choose segmentation instead of object detection?

Roads are long, thin, connected structures with arbitrary shapes. Bounding boxes are a poor representation. Semantic segmentation gives a class probability for every pixel and preserves geometry needed for skeletonization.

### Q7. Why SegFormer MIT-B2?

It offers hierarchical multiscale features, wider contextual modelling than a local convolution alone, manageable compute, and available pretrained weights. It also gave the best validation IoU in our completed comparison. We selected it by measurement, not because transformers are automatically superior.

### Q8. Why keep U-Net?

U-Net is a strong and understandable convolutional baseline. Its skip connections are useful for narrow structures, and the comparison tells us whether the added transformer complexity is justified in this dataset.

### Q9. What does ResNet34 do?

It is the encoder in the U-Net configuration. Residual connections improve optimisation of deeper convolutional networks, while ImageNet pretraining supplies reusable low- and mid-level visual features.

### Q10. What exactly is pretrained?

The SegFormer MIT-B2 encoder is loaded from genuine pretrained weights. The binary segmentation head is task-specific and trained for road/non-road output. For U-Net, the ResNet34 encoder uses ImageNet weights.

### Q11. Why not train from scratch?

The labelled road dataset is small relative to modern model capacity. Pretraining improves convergence and reduces dependence on memorising the training cities. It does not remove domain shift.

### Q12. What is the difference between a logit, probability, and mask?

A logit is the unrestricted raw network output. Sigmoid maps it to a probability-like value between zero and one. Thresholding that value produces a binary mask.

### Q13. Why does training loss decrease while validation IoU stalls?

The training objective and validation metric are different. BCE and Dice operate on continuous probabilities and training patches; IoU is thresholded and evaluated on held-out scenes. The model may become more confident on easy training pixels without improving difficult validation boundaries. Overfitting and domain mismatch can also produce this pattern.

### Q14. Why use BCE plus Dice?

BCE gives stable pixelwise gradients. Dice directly rewards foreground overlap and counters background dominance. Their combination balances local classification and region-level agreement.

### Q15. Why not use accuracy?

Most pixels are background. A model can obtain high accuracy by predicting very few roads. IoU, Dice, precision, recall, empty-tile FPR, and connectivity metrics expose errors that accuracy hides.

### Q16. Why was positive weight 8 harmful?

It made each missed road pixel very expensive, encouraging the model to classify ambiguous linear structures as roads. This raised false positives on canals, roofs, and shadows. In our ablation, weight 2 produced the best validation mean IoU.

### Q17. What is TTA?

Test-time augmentation predicts transformed versions of the same image, reverses the transforms, and averages probabilities. It can reduce orientation-specific error but increases latency. The website defaults to TTA off; it is mainly an evaluation option.

### Q18. What is early stopping?

Training stops after the monitored validation metric fails to improve for a fixed patience. The best validation checkpoint is preserved. This limits unnecessary overfitting and compute.

### Q19. Can interrupted training resume?

The current trainer saves best model weights and metrics, but not complete optimizer, scheduler, random-generator, and epoch state. The saved model can be used for inference or deliberate fine-tuning, but exact continuation from the interrupted epoch is not yet supported.

### Q20. Why use a GPU?

SegFormer training involves large tensor operations and backpropagation across many image patches. GPUs execute these operations in parallel. A CUDA-enabled PyTorch build is required; merely having CUDA DLLs installed does not make a CPU-only PyTorch package use the GPU.

## 27. Data and preprocessing

### Q21. What data trained the deployed model?

The completed deployed comparison uses SpaceNet Roads imagery from Las Vegas, Shanghai, and Paris. The native-resolution archive is a corrected larger preparation of the original SpaceNet scenes; its final comparison was not complete at the time of reporting.

### Q22. Why do parent scenes stay in one split?

Adjacent crops share roads, buildings, lighting, and texture. Splitting them across train and validation leaks spatial information and produces an overly optimistic score. Grouping by parent scene prevents that leakage.

### Q23. Why is a multi-city stratified split useful?

It produces a practical detector for environments represented during training while preserving city proportions in each split. It is appropriate for production-style performance within known domains.

### Q24. Why also use a city-holdout split?

It measures geographical transfer. Training on Vegas, validating on Shanghai, and testing on Paris asks whether the model works in unseen urban fabric. The large performance drop showed that this remains a weakness.

### Q25. Why not mix SpaceNet and DeepGlobe immediately?

Their annotation meanings can differ. SpaceNet commonly represents buffered road centerlines, while DeepGlobe uses road-surface masks. Mixing them without a declared harmonisation rule gives contradictory supervision. Access and licence conditions must also be respected.

### Q26. Why nearest-neighbour interpolation for masks?

Masks contain class labels, not continuous colour. Bilinear interpolation invents fractional boundary values. Nearest-neighbour preserves the original class IDs.

### Q27. What is foreground-biased cropping?

Random training crops are selected to contain positive road pixels most of the time, while retaining some empty examples. This ensures the model sees enough road signal without forgetting how background looks.

### Q28. How would you improve Indian generalisation?

Create a labelled Indian evaluation set first. Then add legally obtained Indian road imagery for training, balance cities and datasets, include verified river/canal/railway hard negatives, add water supervision, preserve ground-sample scale, and run controlled ablations. Improvements must be measured on an untouched Indian test set.

## 28. Inference and Grad-CAM

### Q29. Why did resizing the whole image fail?

It distorted aspect ratio and shrank narrow roads below the model's useful scale. The model had been trained on local patches, so full-image resizing also created a train-deployment scale mismatch.

### Q30. How does tiled inference avoid seams?

The image is reflect-padded. Overlapping tiles are processed separately. Each probability map is weighted by a two-dimensional Gaussian, accumulated, and divided by the summed weights. Central tile pixels contribute more than uncertain tile boundaries.

### Q31. Why average probabilities instead of masks?

Probability averaging preserves confidence information in overlaps. Averaging hard masks loses that information and creates abrupt voting artefacts. The threshold is applied once after blending.

### Q32. What is Grad-CAM?

Grad-CAM uses gradients of a selected road score with respect to convolutional feature maps. Spatially averaged gradients weight activation channels, and the weighted maps produce a coarse attribution heatmap.

### Q33. Why can Grad-CAM highlight a river when the mask is correct?

Attribution is not classification. Water boundaries can influence the decision for nearby road pixels. The old implementation also used a mismatched whole-image path and a global mean target; that has been corrected. A highlighted region still means influence, not a predicted road.

### Q34. Is Grad-CAM trustworthy for a transformer?

It is a qualitative debugging aid. Our implementation hooks an appropriate convolutional layer in the segmentation model's decoding path. It does not expose every attention mechanism, and its heatmap is too coarse to serve as pixel-level proof.

## 29. Graph reconstruction and healing

### Q35. How do pixels become a graph?

The binary mask is morphologically cleaned and skeletonized. Junction and endpoint pixels become nodes. Traversed skeleton chains become weighted edges. The output remains in image-pixel coordinates unless the image carries a valid georeferencing transform.

### Q36. What is MST healing?

Nearby disconnected components generate candidate links. A minimum-spanning-tree/disjoint-set strategy selects a small set of low-distance links that connect components without adding every possible edge.

### Q37. Can healing infer a road behind trees?

It can propose a connection between nearby aligned fragments. It cannot prove the hidden road exists. A planner must compare the proposal with imagery, another date, or mapped evidence.

### Q38. Why not automatically merge the image graph into OSM?

The image graph may contain false positives, lacks reliable geography when produced from a screenshot, and may represent a different date or scale. Automatic replacement would contaminate every downstream result. The system isolates it by design.

## 30. Graph algorithms

### Q39. What is betweenness centrality?

It is the fraction of shortest-path relationships mediated by a node. High betweenness indicates structural dependency under the selected weights.

### Q40. Is betweenness the same as traffic?

No. It assumes shortest-path movement and does not use observed OD demand or capacity. It is a topological proxy. Traffic assignment requires demand, route choice, congestion functions, and calibration.

### Q41. What is closeness centrality?

Closeness is the inverse of the average shortest-path distance from a node to reachable nodes. It measures how centrally located a node is in path-distance terms.

### Q42. What is an articulation point?

It is a node whose removal increases the number of connected components. This is a binary topological property, unlike continuous centrality scores.

### Q43. Why sample betweenness?

Exact Brandes computation on a large city graph is expensive. Deterministic pivot sampling estimates the distribution faster. The sample count and seed are recorded and cache-aware.

### Q44. Why use Dijkstra rather than A*?

Dijkstra is simple, exact for non-negative weights, and suitable for the graph sizes in the prototype. A* could improve query speed using a geographic heuristic, but it would not change the optimal route if the heuristic is admissible.

### Q45. How are alternative routes obtained?

The system penalises edges on the current best path and runs Dijkstra again. This encourages a distinct route. It is a heuristic alternative-route method, not a full (k)-shortest-path or traffic-equilibrium model.

## 31. Simulation and planning

### Q46. What does ablation mean?

It means removing selected graph elements to study their contribution. Node ablation removes a junction and all road segments incident to it.

### Q47. How does cascading failure work?

After each removal, centrality is recalculated. Nodes above the relative stress threshold become the next removal set. The process terminates naturally when no new nodes qualify or when the iteration limit is reached.

### Q48. Does the cascade represent real congestion?

No. It represents redistribution of shortest-path structural importance. It lacks capacity, queues, signals, and time-dependent demand. We label it as a graph-stress scenario.

### Q49. How is flood depth handled?

The UI uses relative depth above the minimum DEM-sampled road elevation. The backend marks road nodes below the resulting constant water surface. It is understandable for a user but still a simplified level-set model.

### Q50. Why is a DEM required?

A satellite screenshot shows appearance, not terrain height. Flood exposure requires elevation for the same geographic coordinates. A georeferenced DEM supplies that information.

### Q51. What would be needed for a real flood forecast?

Rainfall or river boundary conditions, terrain and drainage data, channel geometry, infiltration, temporal hydrodynamics, calibration against observed events, and uncertainty analysis. Our model provides only static terrain screening.

### Q52. How are traffic impacts calculated?

OD coordinates snap to nearest graph junctions. Baseline and post-closure shortest travel times are compared. Trips are classified as delayed, severed, outside the graph, or baseline-unreachable. Delay is aggregated into commuter-hours.

### Q53. Are the current OD matrices real?

No. The optional Bengaluru and Pune matrices are deterministic synthetic demonstrations. The API labels them synthetic. Real conclusions require measured and licensed OD data.

### Q54. Why use a gravity model for synthetic OD?

It gives higher interaction to larger activity proxies and nearer zones through distance decay, producing more plausible structure than uniform random pairs. Without population and employment observations, it remains illustrative rather than calibrated.

## 32. Software and reliability

### Q55. What is the technology stack?

FastAPI and Python provide the API and scientific pipeline. NetworkX handles graph algorithms. PyTorch and Transformers provide ML training and inference. Rasterio processes DEM data. OSMnx obtains road networks. Next.js and TypeScript implement the dashboard, with Leaflet for interactive maps.

### Q56. Why separate frontend and backend?

The backend can validate inputs, load models, run graph algorithms, attach provenance, and be tested independently. The frontend focuses on interaction and visualisation. This prevents scientific logic from being duplicated in browser code.

### Q57. How do you prevent stale cache errors?

Graph-derived caches are tied to graph fingerprints and algorithm parameters such as centrality sample count. A changed city or graph therefore does not reuse an incompatible result.

### Q58. How do you change city?

Set `STUDY_AREA=bengaluru` or `STUDY_AREA=pune` and restart the backend. A custom city requires a valid bounding box, a refreshed OSM graph, matching facilities, a covering DEM, and appropriate traffic/population inputs. Changing only the map centre is not enough.

### Q59. What happens when required data are missing?

The API returns an explicit unavailable response, normally HTTP 503, listing the missing artifact. It does not return a placeholder number. Synthetic data require separate, visible opt-in.

### Q60. How do you verify the system?

The backend has tests for data parsing, split leakage, segmentation metrics, tiled inference, graph resilience, provenance, native preparation, and model loading. The frontend is checked with a production build. Model results are selected on validation data and reported separately on test data.

## 33. Results and limitations

### Q61. What is your best model result?

The completed SegFormer MIT-B2 configuration achieved validation road-present mean IoU 0.4829 and test mean IoU 0.4986, with test Dice 0.6853, precision 0.6473, and recall 0.7280.

### Q62. Is an IoU of 0.4986 good?

It is the best completed result in our controlled comparison, but it is not sufficient evidence for arbitrary operational use. The city-holdout result and Pune qualitative errors show limited geographical transfer. A “good” threshold depends on annotation quality and application risk.

### Q63. Why is recall higher than precision?

The model is relatively willing to mark linear structures as roads. It recovers more labelled road pixels but also predicts canals, roofs, shadows, or boundaries. Water and hard-negative supervision are natural next steps.

### Q64. Why can IoU be acceptable while routing fails?

A short missing bridge or junction can disconnect a route while affecting very few pixels. Conversely, a thick but connected prediction may have lower boundary accuracy but better topology. This is why IoU must be combined with clDice and path-based measures.

### Q65. What is the biggest limitation?

The segmentation training domain does not adequately represent Indian urban imagery, and the Pune screenshot lacks verified ground truth. Therefore the Indian result is qualitative, not a measured accuracy claim.

### Q66. What would you implement next?

First, finish the native-resolution comparison. Second, create an untouched, human-verified Indian evaluation set. Third, add legally sourced Indian training data and water/hard-negative labels. Fourth, measure clDice and path similarity on stitched scenes. Only then test connectivity-aware loss or multi-temporal disaster imagery.

### Q67. Why not immediately add another advanced architecture?

The observed failures are dominated by scale mismatch, domain shift, label coverage, and semantic confusion. A more fashionable model name does not fix missing supervision. Controlled data improvements provide stronger evidence.

## 34. Challenging examiner questions

### Q68. Your architecture diagram says Sentinel-2, LISS-IV, Cartosat-3, multi-temporal fusion, and DeepLabV3+. Show where they are implemented.

> Those blocks describe the proposed operational architecture, not all current integrations. The implemented data sources are OSM and SpaceNet plus user-uploaded imagery. The implemented trained architectures are U-Net/ResNet34 and SegFormer MIT-B2. Live sensor retrieval, automatic cloud masking, multi-temporal fusion, and DeepLabV3+ remain future extensions. We should label those blocks as proposed in the presentation.

### Q69. Are you “AI-maxxing” by adding ML where OSM already solves the problem?

> OSM solves the mapped-network baseline better than our current image model, so we use it for the city graph. ML has a separate role: analysing imagery where the map is stale or unavailable and supporting change review. Keeping both graph states separate is specifically meant to avoid using ML for namesake.

### Q70. Can the model infer a hidden road just because two segments are collinear?

> The segmentation model can learn contextual continuation but has no hard collinearity rule. The healing stage can propose a bounded connection between fragments, but the proposal is not accepted as physical truth without review.

### Q71. Why should a planner trust your output?

> They should trust the traceability, not every prediction. The system reports source, assumptions, missing artifacts, synthetic status, and model confidence. Operational trust would additionally require local validation, current data, uncertainty thresholds, human review, and agency acceptance testing.

### Q72. What happens if the satellite image is not georeferenced?

> The output graph remains in pixel coordinates. It can be inspected for topology but cannot be safely merged with city roads or used for geographic routing. A valid CRS and affine transform are necessary for integration.

### Q73. Could Grad-CAM prove the model learned roads rather than textures?

> No. Grad-CAM can reveal influential regions and expose suspicious cues, but it cannot prove semantic understanding. Cross-city performance, controlled augmentations, hard-negative tests, and annotated error analysis provide stronger evidence.

### Q74. Is your Resilience Index scientifically universal?

> No. It contains an unreachable-trip penalty and is best used for paired scenarios on the same baseline network. We report unreachable fraction and reachable-path inflation separately and avoid claiming universal comparability across cities.

### Q75. Why call synthetic OD realistic?

> We should call it structurally plausible demonstration demand, not realistic measured traffic. The gravity model gives distance-decayed flows and reproducible totals, but it has no observed population, employment, mode share, or calibration. The API marks it synthetic for exactly this reason.

---

# Part V — Quick revision sheet

## 35. Ten facts to memorise

1. Current geographic graph source: OpenStreetMap.
2. Current completed training dataset: 960 SpaceNet chips from Las Vegas, Shanghai, and Paris.
3. Leakage-safe stratified split: 672 train, 144 validation, 144 test.
4. Current deployed model: pretrained SegFormer MIT-B2 with a one-channel binary head.
5. Loss: 0.5 weighted BCE + 0.5 soft Dice, with epsilon (10^{-6}).
6. Best completed validation road-present mean IoU: 0.4829.
7. Corresponding test mean IoU: 0.4986; Dice 0.6853; precision 0.6473; recall 0.7280.
8. City-holdout U-Net test mean IoU: 0.2212, showing domain shift.
9. Website inference: native-resolution overlapping tiles with Gaussian probability blending.
10. OSM city graph and image-derived pixel graph are stored separately.

## 36. Five limitations to admit without hesitation

1. The model is not yet validated quantitatively on an Indian ground-truth set.
2. Static DEM thresholding is not a hydrodynamic flood forecast.
3. Betweenness and cascade are structural proxies, not calibrated traffic flow.
4. Synthetic OD data are for demonstration only.
5. Topological healing can create physically false links and requires review.

## 37. Five contributions to defend

1. Leakage-safe multi-city training and a controlled city-holdout benchmark.
2. Measured comparison between U-Net/ResNet34 and pretrained SegFormer.
3. Corrected native-resolution tiled validation and web inference.
4. End-to-end mask-to-graph-to-disruption workflow with graph-state isolation.
5. Explicit provenance that distinguishes measured, derived, synthetic, and unavailable results.

## 38. Safe terminology

| Prefer | Avoid |
|---|---|
| terrain-exposure scenario | flood prediction |
| structural criticality | actual traffic volume |
| synthetic demonstration OD | real OD data |
| image-derived experimental graph | updated city map |
| attribution heatmap | proof of model reasoning |
| candidate healed connection | recovered hidden road |
| measured test result on SpaceNet | accuracy in Pune/Bengaluru |

## 39. Closing statement

> This project taught us that road resilience is not one model or one score. Image segmentation, graph topology, terrain, routing, and demand each answer a different question. Our system connects them while preserving their boundaries. The completed experiments support SegFormer as the best current SpaceNet model, but they also show that domain shift and local validation matter more than adding architecture names. The next credible step is a verified Indian evaluation set and locally relevant supervision.

---

# Appendix A — Environment and run commands

## Backend

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload --port 8000
```

## Frontend

```powershell
cd frontend
npm run dev
```

## Important environment configuration

```dotenv
STUDY_AREA=bengaluru
ENABLE_ML=true
MODEL_VARIANT=segformer
MODEL_ENCODER=mit-b2
MODEL_CHECKPOINT=data/checkpoints_protected/stratified_segformer_mit_b2.pth
TILE_SIZE=256
INFERENCE_OVERLAP=0.5
INFERENCE_BATCH_SIZE=4
INFERENCE_FLIP_TTA=false
ALLOW_SYNTHETIC_OD=false
```

For Pune, set `STUDY_AREA=pune` and restart the backend. Matching graph, DEM, facilities, and traffic inputs must cover Pune; changing only the visible map centre does not change the analysis.

# Appendix B — Two-minute compressed script

> Route Resilience is a decision-support prototype for studying urban road disruption. The geographic workflow loads an OpenStreetMap road network. Junctions become nodes, road segments become weighted edges, and we use NetworkX to calculate centrality, articulation points, components, and routes. A planner can remove junctions, compare baseline and disrupted paths, run a structural cascade, and screen DEM-based terrain exposure.
>
> The ML workflow is separate. We trained U-Net/ResNet34 and pretrained SegFormer MIT-B2 on a leakage-safe SpaceNet split covering Las Vegas, Shanghai, and Paris. SegFormer achieved the best completed validation road-present mean IoU of 0.4829 and test mean IoU of 0.4986. The strict city-holdout result was only 0.2212, which warns us that cross-city generalisation is still limited.
>
> At deployment, we preserve image resolution with overlapping tiles and Gaussian probability blending. The road mask can be skeletonized into an experimental pixel graph, and bounded MST healing can suggest short missing links. We do not let that unverified graph replace the geographic OSM graph. Flood screening, centrality, cascades, and synthetic traffic outputs are also labelled with their assumptions. The project's value is therefore not just a mask or dashboard; it is a traceable workflow from spatial data to network consequence.
