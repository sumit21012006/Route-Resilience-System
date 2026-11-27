"""Compare registered images for changes in the model's road predictions."""
import numpy as np
from app.ml.inference import run_inference


def detect_road_damage(pre_image, post_image):
    if pre_image.shape != post_image.shape:
        raise ValueError("Supply co-registered RGB tiles with identical dimensions.")
    before = run_inference(pre_image)[0].astype(bool)
    after = run_inference(post_image)[0].astype(bool)
    lost = before & ~after
    return {
        "lost_mask": lost,
        "baseline_road_pixels": int(before.sum()),
        "lost_road_pixels": int(lost.sum()),
        "gained_road_pixels": int((after & ~before).sum()),
        "lost_fraction": float(lost.sum() / before.sum()) if before.any() else None,
    }
