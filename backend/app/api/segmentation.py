"""
/segment  — road segmentation endpoints.
POST /segment          → run inference on an uploaded tile
POST /segment/explain  → return Grad-CAM / SHAP overlay for a tile
"""
import io
import base64
import logging
from typing import Optional

import numpy as np
from fastapi import APIRouter, File, UploadFile, HTTPException
from fastapi.responses import JSONResponse
from PIL import Image

from app.ml.inference import run_inference, fuse_predictions
from app.ml.imagery import decode_rgb
from app.ml.explain import generate_gradcam
from app.ml.model import ModelUnavailable

logger = logging.getLogger(__name__)
router = APIRouter()


def _encode_mask(mask: np.ndarray) -> str:
    """Encode a binary uint8 mask as a base64 PNG string."""
    img = Image.fromarray((mask.astype(np.float32).clip(0, 1) * 255).astype(np.uint8), mode="L")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


def _encode_rgb(image_np: np.ndarray) -> str:
    """Encode an RGB uint8 image as a base64 PNG string."""
    img = Image.fromarray(image_np.astype(np.uint8), mode="RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


@router.post("/")
async def segment_tile(file: UploadFile = File(...)):
    """
    Accept a satellite image tile (RGB PNG/JPEG/GeoTIFF) and return:
    - binary road mask (base64 PNG)
    - confidence map (base64 PNG)
    - model IoU on internal validation set (if cached)
    """
    try:
        image_np = decode_rgb(await file.read(), file.filename or "")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Cannot parse image: {exc}")

    try:
        mask, confidence = run_inference(image_np)
    except ModelUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Inference failed")
        raise HTTPException(status_code=500, detail=f"Inference error: {exc}")

    return JSONResponse({
        "mask_b64": _encode_mask(mask),
        "confidence_b64": _encode_mask(confidence),
        "tile_size": list(image_np.shape[:2]),
        "road_pixel_ratio": float(mask.mean()),
    })


@router.post("/explain")
async def explain_tile(file: UploadFile = File(...), target_class: Optional[int] = 1):
    """
    Return a Grad-CAM saliency overlay highlighting which regions drove
    the road segmentation prediction.
    """
    try:
        model_image_np = visual_image_np = decode_rgb(await file.read(), file.filename or "")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Cannot parse image: {exc}")

    try:
        overlay = generate_gradcam(model_image_np, visual_image_np, target_class=target_class)
    except ModelUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Explainability failed")
        raise HTTPException(status_code=500, detail=f"Explain error: {exc}")

    return JSONResponse({
        "overlay_b64": _encode_rgb(overlay),
        "method": "grad-cam",
        "target_class": target_class,
    })


@router.post("/change-detect")
async def change_detect(
    pre_image: UploadFile = File(..., description="Pre-disaster satellite tile (RGB PNG/JPG)"),
    post_image: UploadFile = File(..., description="Post-disaster satellite tile (RGB PNG/JPG, same AOI)"),
):
    """Compare predicted road presence on two aligned images of the same scene."""
    from app.ml.change_detection import detect_road_damage

    try:
        before = decode_rgb(await pre_image.read(), pre_image.filename or "")
        after = decode_rgb(await post_image.read(), post_image.filename or "")
        result = detect_road_damage(before, after)
    except ModelUnavailable as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    result["lost_mask_b64"] = _encode_mask(result.pop("lost_mask"))
    result["interpretation"] = "Changes in predicted road pixels require human review for alignment, shadows and actual damage."
    return result
