"""Decode RGB uploads with the same radiometry used to prepare training chips."""
import io

import numpy as np
from PIL import Image


def decode_rgb(contents: bytes, filename: str) -> np.ndarray:
    if not filename.lower().endswith((".tif", ".tiff")):
        with Image.open(io.BytesIO(contents)) as image:
            return np.array(image.convert("RGB"))

    from rasterio.io import MemoryFile

    with MemoryFile(contents) as memory, memory.open() as src:
        if src.count < 3:
            raise ValueError("An RGB raster needs three bands in red, green, blue order.")
        bands = src.read([1, 2, 3], masked=True)
    if bands.dtype == np.uint8:
        return np.moveaxis(bands.filled(0), 0, -1)
    result = np.zeros(bands.shape, dtype=np.uint8)
    for index, band in enumerate(bands):
        values = np.ma.masked_invalid(band)
        if values.count():
            low, high = np.percentile(values.compressed(), [2, 98])
            if high > low:
                result[index] = ((values.astype(float) - low) * (255 / (high - low))).clip(0, 255).filled(0)
    return np.moveaxis(result, 0, -1)
