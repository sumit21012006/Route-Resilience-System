"""
Albumentations-based augmentation pipelines.
Includes occlusion simulation transforms:
- Tree canopy / shadow patches (CoarseDropout)
- Cloud blobs (Perlin-noise approximation via GaussianBlur + brightness)
- Vehicle clutter (small random rectangles)
- Atmospheric haze (fog simulation)
"""
import numpy as np
import cv2
import albumentations as A
from albumentations.pytorch import ToTensorV2

_ALBUMENTATIONS_V2 = tuple(int(part) for part in A.__version__.split(".")[:2]) >= (2, 0)


def _fill_argument(value):
    """Keep occlusion fills valid on both local Albumentations 1.x and Colab 2.x."""
    return {"fill": value} if _ALBUMENTATIONS_V2 else {"fill_value": value}


def _noise_transform(p: float):
    if _ALBUMENTATIONS_V2:
        # v2 uses standard deviation relative to a 255-valued input.
        return A.GaussNoise(std_range=(0.009, 0.022), p=p)
    return A.GaussNoise(var_limit=(5.0, 30.0), p=p)


def _fog_transform(p: float):
    if _ALBUMENTATIONS_V2:
        return A.RandomFog(fog_coef_range=(0.3, 0.6), alpha_coef=0.1, p=p)
    return A.RandomFog(fog_coef_lower=0.3, fog_coef_upper=0.6, alpha_coef=0.1, p=p)


def get_train_transforms(tile_size: int = 512, strong: bool = False) -> A.Compose:
    """Paired geometric transforms plus optional cross-city radiometric variation."""
    geometric = [
        # Native-resolution paired crops are selected by RoadDataset.
        A.HorizontalFlip(p=0.5),
        A.VerticalFlip(p=0.5),
        A.RandomRotate90(p=0.5),
    ]
    radiometric = [A.RandomBrightnessContrast(brightness_limit=0.15, contrast_limit=0.15, p=0.3)]
    if strong:
        radiometric = [
            A.RandomBrightnessContrast(brightness_limit=0.35, contrast_limit=0.35, p=0.7),
            A.HueSaturationValue(hue_shift_limit=25, sat_shift_limit=35, val_shift_limit=25, p=0.5),
            A.OneOf([
                A.RandomGamma(gamma_limit=(65, 145), p=1.0),
                A.CLAHE(clip_limit=(2.0, 5.0), tile_grid_size=(8, 8), p=1.0),
            ], p=0.45),
            A.OneOf([
                _noise_transform(p=1.0),
                A.GaussianBlur(blur_limit=(3, 5), p=1.0),
            ], p=0.35),
            A.ToGray(p=0.10),
            A.ChannelDropout(channel_drop_range=(1, 1), **_fill_argument(0), p=0.10),
            _canopy_occlusion(p=0.25),
            _shadow_overlay(p=0.20),
            _cloud_blob(p=0.10),
            _vehicle_clutter(tile_size, p=0.15),
        ]
    return A.Compose([
        *geometric,
        *radiometric,
        # Normalize (ImageNet stats)
        A.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
        ToTensorV2(),
    ])


def get_val_transforms(tile_size: int = 512, resize: bool = True) -> A.Compose:
    """Minimal transforms for validation (normalize only)."""
    return A.Compose([
        *([A.Resize(tile_size, tile_size, interpolation=cv2.INTER_LINEAR)] if resize else []),
        A.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
        ToTensorV2(),
    ])


def get_occluded_test_transforms(tile_size: int = 512, occlusion_type: str = "canopy") -> A.Compose:
    """
    Create an 'occluded test set' by applying heavy occlusion to clean tiles.
    Used to compute Occlusion-Recall separately from baseline IoU.
    """
    occ_map = {
        "canopy":  _canopy_occlusion(p=1.0),
        "shadow":  _shadow_overlay(p=1.0),
        "cloud":   _cloud_blob(p=1.0),
        "vehicle": _vehicle_clutter(tile_size, p=1.0),
    }
    return A.Compose([
        A.Resize(tile_size, tile_size),
        occ_map.get(occlusion_type, _canopy_occlusion(p=1.0)),
        A.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
        ToTensorV2(),
    ])


# ── Occlusion transforms ──────────────────────────────────────────────────────

def _canopy_occlusion(p: float = 0.5) -> A.BasicTransform:
    """Simulate tree canopy occlusion with irregular dark-green patches."""
    return A.CoarseDropout(
        num_holes_range=(4, 12),
        hole_height_range=(16, 64),
        hole_width_range=(16, 64),
        **_fill_argument((34, 85, 34)),   # dark green
        p=p,
    )


def _shadow_overlay(p: float = 0.4) -> A.BasicTransform:
    """Simulate cast shadows (abrupt brightness drop in random regions)."""
    return A.RandomShadow(
        shadow_roi=(0, 0, 1, 1),
        num_shadows_limit=(1, 3),
        shadow_dimension=6,
        p=p,
    )


def _cloud_blob(p: float = 0.2) -> A.BasicTransform:
    """Simulate cloud/haze occlusion with random bright white patches + blur."""
    return A.OneOf([
        _fog_transform(p=1.0),
        A.CoarseDropout(
            num_holes_range=(1, 4), 
            hole_height_range=(64, 128), 
            hole_width_range=(64, 128),
            **_fill_argument(220),  # white-ish cloud
            p=1.0,
        ),
    ], p=p)


def _vehicle_clutter(tile_size: int, p: float = 0.3) -> A.BasicTransform:
    """Simulate vehicle clutter (small rectangles of various colors)."""
    return A.CoarseDropout(
        num_holes_range=(10, 30),
        hole_height_range=(2, max(4, tile_size // 64)),
        hole_width_range=(4, max(8, tile_size // 32)),
        **_fill_argument(0),
        p=p,
    )
