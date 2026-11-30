"""Gaussian probability blending with CPU accumulators and bounded GPU batches."""
import math

import torch


def _reflect_indices(start, size, length):
    indices = torch.arange(start, start + size)
    if length == 1:
        return torch.zeros_like(indices)
    period = 2 * (length - 1)
    indices = indices.remainder(period)
    return torch.minimum(indices, period - indices).long()


def tiled_layout(height, width, tile_size=256, overlap=0.5):
    """Return the common geometry and blending window for tiled inference.

    Explanation maps use this too, so they are generated from precisely the
    same reflected windows and Gaussian overlap as segmentation probabilities.
    """
    if height < 1 or width < 1:
        raise ValueError("Expected positive image dimensions")
    if tile_size < 2 or not 0 <= overlap < 1:
        raise ValueError("tile_size >= 2 and 0 <= overlap < 1 required")
    stride = max(1, round(tile_size * (1 - overlap)))
    halo = tile_size // 2
    padded_h = tile_size + math.ceil(max(0, height + 2 * halo - tile_size) / stride) * stride
    padded_w = tile_size + math.ceil(max(0, width + 2 * halo - tile_size) / stride) * stride
    axis = torch.arange(tile_size, dtype=torch.float32) - (tile_size - 1) / 2
    gaussian = torch.exp(-0.5 * (axis / (tile_size / 4)) ** 2)
    return stride, halo, padded_h, padded_w, gaussian[:, None] * gaussian[None, :]


@torch.inference_mode()
def tiled_probability(model, image, tile_size=256, overlap=0.5, batch_size=4, flip_tta=False):
    """Normalized CHW input; reflect edges, return original-size CPU probabilities.

    A half-tile halo keeps image boundaries away from window boundaries. CPU
    storage grows with image size; GPU activations grow only with batch size.
    Reflection uses indices so even 1-pixel and sub-tile inputs are supported.
    """
    if image.ndim != 3 or min(image.shape[-2:]) < 1:
        raise ValueError("Expected a non-empty CHW image")
    if tile_size < 2 or not 0 <= overlap < 1 or batch_size < 1:
        raise ValueError("tile_size >= 2, 0 <= overlap < 1, batch_size >= 1 required")
    image = image.detach().cpu()
    try:
        device = next(model.parameters()).device
    except StopIteration:
        device = image.device
    height, width = image.shape[-2:]
    stride, halo, padded_h, padded_w, weight = tiled_layout(height, width, tile_size, overlap)
    total = torch.zeros((1, padded_h, padded_w), dtype=torch.float32)
    weights = torch.zeros_like(total)
    patches, positions = [], []

    def flush():
        batch = torch.stack(patches).to(device)
        probability = model(batch).sigmoid().float()
        if flip_tta:
            for dimension in (-1, -2):
                probability += model(batch.flip((dimension,))).sigmoid().flip((dimension,)).float()
            probability /= 3
        for prob, (y, x) in zip(probability.cpu(), positions):
            total[:, y:y + tile_size, x:x + tile_size] += prob * weight
            weights[:, y:y + tile_size, x:x + tile_size] += weight
        patches.clear()
        positions.clear()

    for y in range(0, padded_h - tile_size + 1, stride):
        rows = _reflect_indices(y - halo, tile_size, height)
        for x in range(0, padded_w - tile_size + 1, stride):
            columns = _reflect_indices(x - halo, tile_size, width)
            patches.append(image[:, rows[:, None], columns[None, :]])
            positions.append((y, x))
            if len(patches) == batch_size:
                flush()
    if patches:
        flush()
    return (total[:, halo:halo + height, halo:halo + width] /
            weights[:, halo:halo + height, halo:halo + width])
