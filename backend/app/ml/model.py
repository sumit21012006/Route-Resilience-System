"""
Segmentation model definitions.

Default: U-Net with a pretrained ResNet encoder (segmentation-models-pytorch).
Alternative: SegFormer with a genuinely pretrained MIT-B2 backbone.
"""
import os
import logging
from typing import Literal, Optional

import torch
import torch.nn as nn

logger = logging.getLogger(__name__)

ModelVariant = Literal["unet", "deeplabv3plus", "segformer"]


class ModelUnavailable(RuntimeError):
    """Inference requires a compatible trained road-segmentation checkpoint."""


def build_model(
    variant: ModelVariant = "unet",
    encoder: str = "resnet50",
    weights: Optional[str] = "imagenet",
    num_classes: int = 1,
) -> nn.Module:
    """
    Build and return a segmentation model.

    Args:
        variant: Architecture variant.
        encoder: SMP encoder name or Hugging Face SegFormer checkpoint suffix.
        weights: Pre-trained weights (imagenet or None).
        num_classes: Output channels (1 for binary road mask).

    Returns:
        PyTorch nn.Module ready for training or inference.
    """
    if variant == "segformer":
        return _build_segformer(num_classes, encoder=encoder, weights=weights)
    else:
        return _build_smp(variant, encoder, weights, num_classes)


def _build_smp(variant, encoder, weights, num_classes):
    try:
        import segmentation_models_pytorch as smp
    except ImportError:
        raise RuntimeError("segmentation-models-pytorch not installed. Run: pip install segmentation-models-pytorch")

    in_channels = 3  # RGB

    kwargs = dict(encoder_name=encoder, encoder_weights=weights, in_channels=in_channels, classes=num_classes)

    if variant == "unet":
        model = smp.Unet(**kwargs)
    elif variant == "deeplabv3plus":
        model = smp.DeepLabV3Plus(**kwargs)
    else:
        raise ValueError(f"Unknown SMP variant: {variant}")

    logger.info(f"Built SMP model: {variant} / encoder={encoder} / weights={weights}")
    return model


def _build_segformer(num_classes: int, encoder="mit-b2", weights="imagenet"):
    """
    SegFormer with a pretrained MIT backbone via Hugging Face Transformers.
    Wraps SegformerForSemanticSegmentation with a thin adapter for
    (B, C, H, W) → (B, num_classes, H, W) output.
    """
    if weights is None:
        raise RuntimeError("SegFormer must use pretrained backbone weights; remove --from-scratch.")
    try:
        from transformers import SegformerForSemanticSegmentation
    except ImportError:
        raise RuntimeError("transformers not installed. Run: pip install transformers")

    source = encoder if encoder.startswith("nvidia/") else f"nvidia/{encoder}"
    if source == "nvidia/resnet34":
        source = "nvidia/mit-b2"
    try:
        model = SegformerForSemanticSegmentation.from_pretrained(
            source,
            num_labels=num_classes,
            ignore_mismatched_sizes=True,
        )
    except Exception as exc:
        raise RuntimeError(
            f"Could not load pretrained SegFormer weights from {source!r}. "
            "Check network/cache access; random initialization is intentionally disabled."
        ) from exc
    logger.info("Built SegFormer with pretrained backbone: %s", source)
    return SegFormerWrapper(model, pretrained_source=source)


class SegFormerWrapper(nn.Module):
    """Thin wrapper to produce (B, num_classes, H, W) from SegFormer."""

    def __init__(self, base_model, pretrained_source):
        super().__init__()
        self.model = base_model
        self.pretrained_source = pretrained_source

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        outputs = self.model(pixel_values=x)
        logits = outputs.logits  # (B, num_classes, H/4, W/4)
        # Upsample to original resolution
        logits = nn.functional.interpolate(logits, size=x.shape[-2:], mode="bilinear", align_corners=False)
        return logits


def load_checkpoint(model: nn.Module, checkpoint_path: str, device: str = "cpu") -> nn.Module:
    """Load a saved .pth checkpoint into the model."""
    if not os.path.exists(checkpoint_path):
        raise ModelUnavailable(f"Trained road checkpoint missing: {checkpoint_path}. Train the model or configure MODEL_CHECKPOINT.")

    try:
        state = torch.load(checkpoint_path, map_location=device, weights_only=True)
        model.load_state_dict(state.get("model_state_dict", state))
        logger.info(f"Loaded checkpoint from {checkpoint_path}")
    except Exception as exc:
        raise ModelUnavailable(f"Cannot load trained checkpoint {checkpoint_path}: {exc}") from exc
    return model
