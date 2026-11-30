"""
Explainability: Grad-CAM implementation for road segmentation models.
Returns a heatmap overlay aligned to the input image.
"""
import logging
from typing import Optional

import numpy as np
import torch
import torch.nn.functional as F
import cv2

from app.ml.inference import _get_model, MEAN, STD, INFERENCE_OVERLAP
from app.ml.tiling import _reflect_indices, tiled_layout

logger = logging.getLogger(__name__)


class GradCAM:
    """
    Gradient-weighted Class Activation Mapping for segmentation models.
    Hooks into the final convolutional layer to capture activations + gradients.
    """

    def __init__(self, model: torch.nn.Module, target_layer_name: Optional[str] = None):
        self.model = model
        self.activations = None
        self.gradients = None
        self._hook_handles = []

        layer = self._find_target_layer(model, target_layer_name)
        if layer is not None:
            self._hook_handles.append(layer.register_forward_hook(self._save_activation))
            self._hook_handles.append(layer.register_full_backward_hook(self._save_gradient))
        else:
            logger.warning("Could not find target layer for Grad-CAM — returning blank overlay")

    def _find_target_layer(self, model, name):
        """Auto-detect the last Conv2d layer if name not specified."""
        last_conv = None
        for n, m in model.named_modules():
            if isinstance(m, torch.nn.Conv2d):
                if name is None or name in n:
                    last_conv = m
        return last_conv

    def _save_activation(self, module, input, output):
        self.activations = output.detach()

    def _save_gradient(self, module, grad_input, grad_output):
        self.gradients = grad_output[0].detach()

    def generate(self, input_tensor: torch.Tensor, threshold: float) -> np.ndarray:
        """
        Generate a Grad-CAM heatmap for the given input.

        Returns: float32 numpy array in [0, 1] of shape (H, W).
        """
        self.model.zero_grad()
        output = self.model(input_tensor)   # (1, 1, H, W)

        # Explain only pixels that the same tile classifies as road.  The old
        # global mean made a large water body look important even when it was
        # not present in the final thresholded road mask.
        probability = torch.sigmoid(output)
        selected = probability >= threshold
        if not selected.any():
            return np.zeros(tuple(input_tensor.shape[-2:]), dtype=np.float32)
        road_score = probability[selected].mean()
        road_score.backward()

        if self.activations is None or self.gradients is None:
            logger.warning("Grad-CAM hooks not triggered — returning uniform heatmap")
            return np.ones(input_tensor.shape[-2:], dtype=np.float32) * 0.5

        # Global average pool gradients over spatial dims → channel weights
        weights = self.gradients.mean(dim=(2, 3), keepdim=True)  # (1, C, 1, 1)
        cam = (weights * self.activations).sum(dim=1, keepdim=True)  # (1, 1, H, W)
        cam = F.relu(cam)
        cam = F.interpolate(cam, size=input_tensor.shape[-2:], mode="bilinear", align_corners=False)
        cam = cam.squeeze().cpu().numpy()

        # Normalize to [0, 1]
        cam_min, cam_max = cam.min(), cam.max()
        if cam_max > cam_min:
            cam = (cam - cam_min) / (cam_max - cam_min)
        else:
            cam = np.zeros_like(cam)

        return cam.astype(np.float32)

    def remove_hooks(self):
        for h in self._hook_handles:
            h.remove()


def tiled_gradcam(model: torch.nn.Module, image_np: np.ndarray, overlap: float = INFERENCE_OVERLAP) -> np.ndarray:
    """Stitch Grad-CAM maps from the exact reflected windows used for masking.

    This is intentionally sequential: gradients are retained for one tile at a
    time, keeping GPU memory bounded even for a full city screenshot.
    """
    arr = (image_np.astype(np.float32) / 255.0 - MEAN) / STD
    image = torch.from_numpy(arr.transpose(2, 0, 1)).cpu()
    height, width = image.shape[-2:]
    tile_size = int(model.tile_size)
    stride, halo, padded_h, padded_w, weight = tiled_layout(height, width, tile_size, overlap)
    total = torch.zeros((padded_h, padded_w), dtype=torch.float32)
    weights = torch.zeros_like(total)
    try:
        device = next(model.parameters()).device
    except StopIteration:
        device = torch.device("cpu")

    cam_gen = GradCAM(model)
    try:
        for y in range(0, padded_h - tile_size + 1, stride):
            rows = _reflect_indices(y - halo, tile_size, height)
            for x in range(0, padded_w - tile_size + 1, stride):
                columns = _reflect_indices(x - halo, tile_size, width)
                tile = image[:, rows[:, None], columns[None, :]].unsqueeze(0).to(device)
                cam = torch.from_numpy(cam_gen.generate(tile, float(model.threshold)))
                total[y:y + tile_size, x:x + tile_size] += cam * weight
                weights[y:y + tile_size, x:x + tile_size] += weight
    finally:
        cam_gen.remove_hooks()
    stitched = total[halo:halo + height, halo:halo + width] / weights[halo:halo + height, halo:halo + width]
    stitched = stitched.numpy()
    minimum, maximum = float(stitched.min()), float(stitched.max())
    return ((stitched - minimum) / (maximum - minimum)).astype(np.float32) if maximum > minimum else np.zeros_like(stitched)


def generate_gradcam(model_image_np: np.ndarray, visual_image_np: np.ndarray, target_class: int = 1) -> np.ndarray:
    """
    Generate a Grad-CAM overlay for the given RGB tile.

    Returns:
        uint8 RGB overlay image (H, W, 3) — Jet colormap on the original image.
    """
    h, w = visual_image_np.shape[:2]
    model = _get_model()
    model.eval()

    cam_resized = tiled_gradcam(model, model_image_np)

    # Apply jet colormap
    heatmap = cv2.applyColorMap((cam_resized * 255).astype(np.uint8), cv2.COLORMAP_JET)
    heatmap_rgb = cv2.cvtColor(heatmap, cv2.COLOR_BGR2RGB)

    # Overlay on visual image (not the scrambled model image)
    overlay = cv2.addWeighted(visual_image_np.astype(np.uint8), 0.55, heatmap_rgb, 0.45, 0)
    return overlay
