"""Screen road junctions against a constant water-surface elevation."""
from functools import lru_cache
from math import isfinite
from pathlib import Path

from app.provenance import data_path, selected_dem_relative_path


class DEMUnavailable(RuntimeError):
    pass


DEM_PATH = data_path(*selected_dem_relative_path().split("/"))


@lru_cache(maxsize=2)
def _sample(graph, path, modified_ns, size):
    import numpy as np
    import rasterio
    from rasterio.warp import transform

    points = [(node, data["x"], data["y"]) for node, data in graph.nodes(data=True)
              if data.get("x") is not None and data.get("y") is not None
              and isfinite(data["x"]) and isfinite(data["y"])]
    elevations = {}
    with rasterio.open(path) as src:
        if not src.crs:
            raise DEMUnavailable("The DEM needs a coordinate reference system.")
        if points:
            nodes, xs, ys = zip(*points)
            xs, ys = transform(graph.graph.get("crs") or "EPSG:4326", src.crs, xs, ys)
            for node, x, y, value in zip(nodes, xs, ys, src.sample(zip(xs, ys), indexes=1, masked=True)):
                row, col = src.index(x, y)
                if 0 <= row < src.height and 0 <= col < src.width and not np.ma.is_masked(value[0]):
                    meters = float(value[0]) * src.scales[0] + src.offsets[0]
                    if isfinite(meters):
                        elevations[node] = meters
    if not elevations:
        raise DEMUnavailable("The DEM contains no valid elevations at road junctions in this area.")
    return elevations


def initialize_elevations(graph):
    try:
        path = Path(DEM_PATH)
        stat = path.stat()
        return _sample(graph, str(path), stat.st_mtime_ns, stat.st_size)
    except (ImportError, OSError, ValueError, RuntimeError) as exc:
        raise DEMUnavailable(f"Cannot sample {DEM_PATH}: {exc}") from exc


def flood_ablate(graph, water_level):
    return [node for node, elevation in initialize_elevations(graph).items() if elevation <= water_level]


def get_elevation_bounds(graph):
    elevations = initialize_elevations(graph).values()
    return min(elevations), max(elevations)
