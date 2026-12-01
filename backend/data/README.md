# Runtime data artifacts

The small, default runtime bundle is versioned with this repository so a fresh
clone can demonstrate the Bengaluru road map, emergency-service layers and
terrain-based flood exposure without an external Overpass request. Large
training datasets and learned weights remain outside Git; see the project
README for their shared Drive location.

| Artifact | Path | Used by |
|---|---|---|
| Digital elevation models | `rasters/dem.tif`, `rasters/dem_pune.tif` | Flood exposure for the selected study area |
| OD matrix | `census/od_matrix.csv` | Traffic-impact simulation |
| Road conditions | `infrastructure/road_conditions.csv` | Road-condition forecasting |
| WorldPop/census data | `infrastructure/worldpop_bengaluru.csv` | Accessibility/equity analysis |
| Road-segmentation checkpoint | `checkpoints_protected/stratified_segformer_mit_b2.pth` | Explain/image segmentation |
| Native SpaceNet crops | `spacenet_roads/native/` | Native-resolution training |

## Bundled Bengaluru and Pune artifacts

The following files are included in the repository for repeatable local
demonstrations. They are snapshots, not live operational feeds.

| Files | Coverage | Source and attribution | Purpose |
|---|---|---|---|
| `rasters/dem.tif` | 12--13°N, 77--78°E | SRTM-derived 1-arc-second elevation tile; public-domain US government elevation data | Terrain sampling for the Bengaluru flood simulation |
| `rasters/dem_pune.tif` | Pune AOI: 18.4832--18.5471°N, 73.8129--73.8868°E | SRTM-derived 1-arc-second elevation tile; public-domain US government elevation data | Terrain sampling for the Pune flood simulation |
| `graphs/osm_fallback.gpickle`, `graphs/osm_fallback_criticality.pickle` | Bengaluru AOI: 12.92, 77.57, 12.99, 77.64 | OpenStreetMap contributors, ODbL | Default road network and precomputed criticality cache |
| `cache/facilities_*.json` | Same Bengaluru AOI | OpenStreetMap contributors, obtained through Overpass API, ODbL | Hospital/clinic, fire-station and police layers when Overpass is unavailable |
| `graphs/osm_pune.gpickle` | Pune AOI: 18.485, 73.815, 18.545, 73.885 | OpenStreetMap contributors, ODbL | Optional saved graph for the Pune study area |

The graph snapshots record their AOI and download timestamp internally. If you
change the study area, rebuild the graph and refresh the amenity cache; do not
treat the bundled Bengaluru facilities as valid for another city. Credit
OpenStreetMap contributors whenever maps or derived outputs are published.

## Deliberately not bundled

`census/od_matrix.csv`, `infrastructure/road_conditions.csv` and
`infrastructure/worldpop_bengaluru.csv` are not present on this machine.
Consequently, traffic-impact, road-condition and population-based analyses
continue to report data unavailable rather than producing made-up estimates.

### Synthetic OD demonstration only

`scripts/generate_synthetic_od.py` can create `od_matrix_bengaluru_synthetic.csv`
and `od_matrix_pune_synthetic.csv` from the matching cached OSM graph. They use
a deterministic gravity-style distance-decay model and a fixed small-AOI demo
total. They contain **no observed travel survey data**. They are disabled unless
`ALLOW_SYNTHETIC_OD=true` is set, and the API marks outputs as `synthetic`.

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
