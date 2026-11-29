# Local data artifacts

Large data and trained weights are intentionally excluded from Git. Endpoints that require a missing artifact return an explicit unavailable response; they do not invent substitute values.

| Artifact | Path | Used by |
|---|---|---|
| Digital elevation model | `rasters/dem.tif` | Flood exposure |
| OD matrix | `census/od_matrix.csv` | Traffic-impact simulation |
| Road conditions | `infrastructure/road_conditions.csv` | Road-condition forecasting |
| WorldPop/census data | `infrastructure/worldpop_bengaluru.csv` | Accessibility/equity analysis |
| Road-segmentation checkpoint | `experiments/road_ablation/checkpoints/stratified_segformer_mit_b2.pth` | Explain/image segmentation |
| Native SpaceNet crops | `spacenet_roads/native/` | Native-resolution training |

## Input formats

`census/od_matrix.csv`

```csv
origin_zone,dest_zone,origin_lat,origin_lon,dest_lat,dest_lon,daily_trips
```

`infrastructure/road_conditions.csv`

```csv
segment_id,zone,road_type,length_km,structural_health_index,degradation_rate_per_year,annual_maintenance_budget_inr
```

The DEM must cover the configured AOI and use elevation values in metres. Do not use a map screenshot as a DEM or traffic dataset.

## Data provenance

Record the source, licence, date, geographical coverage, and preprocessing for every imported artifact. A model output, terrain exposure score, or route calculation is only as reliable as the geographic data and assumptions that support it.
