"""Native-resolution inference, TTA, segmentation metrics, and diagnostics."""
from pathlib import Path
import logging

import numpy as np
import torch
from PIL import Image, ImageDraw
from app.ml.tiling import tiled_probability

logger = logging.getLogger(__name__)


@torch.no_grad()
def sliding_probability(model, image, patch_size, overlap=0.5):
    """Shared website/validation Gaussian tiling on normalized CHW imagery."""
    return tiled_probability(model, image, patch_size, overlap).to(image.device)


@torch.no_grad()
def predict_probability(model, image, patch_size, overlap=0.5, tta=False):
    """Predict a probability map, optionally averaging six aligned TTA views."""
    transforms = [(lambda value: value, lambda value: value)]
    if tta:
        transforms.extend([
            (lambda value: torch.flip(value, (-1,)), lambda value: torch.flip(value, (-1,))),
            (lambda value: torch.flip(value, (-2,)), lambda value: torch.flip(value, (-2,))),
            (lambda value: torch.rot90(value, 1, (-2, -1)), lambda value: torch.rot90(value, -1, (-2, -1))),
            (lambda value: torch.rot90(value, 2, (-2, -1)), lambda value: torch.rot90(value, -2, (-2, -1))),
            (lambda value: torch.rot90(value, 3, (-2, -1)), lambda value: torch.rot90(value, -3, (-2, -1))),
        ])
    aligned = [
        inverse(sliding_probability(model, forward(image), patch_size, overlap))
        for forward, inverse in transforms
    ]
    return torch.stack(aligned).mean(dim=0)


def _ratio(numerator, denominator, empty_value):
    return float(numerator / denominator) if denominator else float(empty_value)


def compute_segmentation_metrics(probabilities, masks, threshold):
    """Aggregate global and road/empty-tile metrics from per-image tensors."""
    if len(probabilities) != len(masks) or not probabilities:
        raise ValueError("Metrics require equal, non-empty probability and mask sequences")

    global_tp = global_fp = global_fn = 0
    road_tp = road_fp = road_fn = 0
    road_ious = []
    road_precisions = []
    road_recalls = []
    road_dice = []
    empty_fp_pixels = []

    for probability, mask in zip(probabilities, masks):
        prediction = probability.detach().cpu() > threshold
        truth = mask.detach().cpu() > 0
        tp = int((prediction & truth).sum())
        fp = int((prediction & ~truth).sum())
        fn = int((~prediction & truth).sum())
        global_tp += tp
        global_fp += fp
        global_fn += fn
        if bool(truth.any()):
            road_tp += tp
            road_fp += fp
            road_fn += fn
            road_ious.append(_ratio(tp, tp + fp + fn, 1.0))
            road_precisions.append(_ratio(tp, tp + fp, 0.0))
            road_recalls.append(_ratio(tp, tp + fn, 0.0))
            road_dice.append(_ratio(2 * tp, 2 * tp + fp + fn, 1.0))
        else:
            empty_fp_pixels.append(fp)

    road_count = len(road_ious)
    empty_count = len(empty_fp_pixels)
    return {
        "threshold": float(threshold),
        "tiles": len(probabilities),
        "road_present_tiles": road_count,
        "empty_tiles": empty_count,
        "road_present_mean_iou": float(np.mean(road_ious)) if road_ious else None,
        "road_present_micro_iou": _ratio(road_tp, road_tp + road_fp + road_fn, 1.0) if road_count else None,
        "empty_tile_fpr": _ratio(sum(value > 0 for value in empty_fp_pixels), empty_count, 0.0),
        "mean_false_positive_pixels_empty": float(np.mean(empty_fp_pixels)) if empty_fp_pixels else 0.0,
        "global_precision": _ratio(global_tp, global_tp + global_fp, 1.0),
        "global_recall": _ratio(global_tp, global_tp + global_fn, 1.0),
        "global_dice": _ratio(2 * global_tp, 2 * global_tp + global_fp + global_fn, 1.0),
        "road_present_mean_precision": float(np.mean(road_precisions)) if road_precisions else None,
        "road_present_mean_recall": float(np.mean(road_recalls)) if road_recalls else None,
        "road_present_mean_dice": float(np.mean(road_dice)) if road_dice else None,
        "true_positive_pixels": global_tp,
        "false_positive_pixels": global_fp,
        "false_negative_pixels": global_fn,
    }


def select_best_threshold(probabilities, masks, thresholds=None):
    """Select threshold using road-present micro IoU, never empty-tile accuracy."""
    thresholds = thresholds if thresholds is not None else np.arange(0.2, 0.81, 0.05)
    candidates = [compute_segmentation_metrics(probabilities, masks, value) for value in thresholds]
    return max(candidates, key=lambda metrics: metrics["road_present_micro_iou"] or -1.0)


def save_diagnostics(images, probabilities, masks, threshold, output, verbose=False, max_images=5):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    groups = {True: [], False: []}
    for index, (image, prob, mask) in enumerate(zip(images, probabilities, masks)):
        pred, truth = prob > threshold, mask > 0
        union = (pred | truth).sum().item()
        iou = (pred & truth).sum().item() / union if union else 1.0
        has_roads = bool(truth.any())
        groups[has_roads].append(iou)
        if verbose:
            logger.info("Validation image %d roads=%s IoU=%.4f", index, has_roads, iou)
        if index >= max_images:
            continue
        rgb = image.numpy().transpose(1, 2, 0)
        rgb = np.clip((rgb * np.array([.229,.224,.225]) + np.array([.485,.456,.406])) * 255, 0, 255).astype('uint8')
        p = prob.squeeze().numpy()
        heat = np.stack([p, np.zeros_like(p), 1-p], axis=-1)
        panels = [rgb, np.repeat(truth.squeeze().numpy()[...,None]*255, 3, axis=-1), (heat*255).astype('uint8'), np.repeat(pred.squeeze().numpy()[...,None]*255, 3, axis=-1)]
        canvas = Image.new('RGB', (rgb.shape[1]*4, rgb.shape[0]+24))
        draw = ImageDraw.Draw(canvas)
        for j, (panel, title) in enumerate(zip(panels, ['Image','Ground truth','Probability','Prediction'])):
            canvas.paste(Image.fromarray(panel.astype('uint8')), (j*rgb.shape[1],24))
            draw.text((j*rgb.shape[1]+4,4), title, fill='white')
        canvas.save(output / f'validation_{index:02d}.png')
    if verbose:
        for roads, scores in groups.items():
            logger.info("Validation group roads=%s count=%d mean_IoU=%s", roads, len(scores), np.mean(scores) if scores else 'N/A')
