"""Compare legacy resize and Gaussian tiled inference without changing weights.

From backend: python -m scripts.compare_road_inference --image <Pune.png>
Produces comparison.png, probabilities/masks, and summary.csv/summary.json.
"""
import argparse
import csv
import hashlib
import json
import time
from pathlib import Path

import numpy as np
import torch
from dotenv import load_dotenv
from PIL import Image, ImageDraw

# Resolve .env before inference reads configuration at import time.
load_dotenv(Path(__file__).resolve().parents[1] / ".env")
from app.ml import inference
from app.ml.imagery import decode_rgb
from app.ml.tiling import tiled_probability


def compare(args):
    source = Path(args.image)
    rgb = decode_rgb(source.read_bytes(), source.name)
    height, width = rgb.shape[:2]
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    if (output / "summary.json").exists():
        raise ValueError("Choose a new --output directory to preserve the previous experiment")
    model = inference._get_model().eval()
    rows, panels = [], []

    def synchronize():
        if inference.DEVICE == "cuda":
            torch.cuda.synchronize()

    def predict(mode, scale):
        scaled = np.asarray(Image.fromarray(rgb).resize(
            (max(1, round(width * scale)), max(1, round(height * scale))), Image.Resampling.BILINEAR))
        with torch.inference_mode():
            if mode == "resize":
                logits = model(inference.preprocess(scaled, model.tile_size))
                return inference.postprocess(logits, (height, width), model.threshold)[1]
            normalized = (scaled.astype(np.float32) / 255 - inference.MEAN) / inference.STD
            probability = tiled_probability(
                model, torch.from_numpy(normalized.transpose(2, 0, 1)), model.tile_size,
                args.overlap, args.batch_size, args.flip_tta,
            ).squeeze(0).numpy()
            return np.asarray(Image.fromarray(probability).resize((width, height), Image.Resampling.BILINEAR))

    for mode, scale in [("resize", 1.0), ("tiled", .5), ("tiled", 1.0), ("tiled", 2.0)]:
        # Warm up each shape, then report repeated inference-only timings.
        predict(mode, scale)
        timings = []
        for _ in range(args.repeats):
            synchronize()
            started = time.perf_counter()
            probability = predict(mode, scale)
            synchronize()
            timings.append(time.perf_counter() - started)
        mask = probability > model.threshold
        name = f"{mode}_{scale:g}x"
        np.save(output / f"{name}_probability.npy", probability)
        Image.fromarray(mask.astype("uint8") * 255).save(output / f"{name}_mask.png")
        overlay = rgb.copy()
        overlay[mask] = (.55 * overlay[mask] + .45 * np.array([255, 40, 20])).astype("uint8")
        panel = Image.new("RGB", (width, height + 40))
        panel.paste(Image.fromarray(overlay), (0, 40))
        ImageDraw.Draw(panel).text((8, 8), f"{name} road={mask.mean():.2%} latency={np.mean(timings):.3f}s", fill="white")
        panels.append(panel)
        rows.append({"name": name, "dataset_mix": "user supplied evaluation imagery",
                     "input_scale": scale, "loss": "unchanged deployed checkpoint",
                     "seed": "deterministic inference", "threshold": float(model.threshold),
                     "road_pixel_fraction": float(mask.mean()),
                     "latency_mean_s": float(np.mean(timings)), "latency_std_s": float(np.std(timings)),
                     "repeats": args.repeats, "tta": args.flip_tta if mode == "tiled" else False})
    canvas = Image.new("RGB", (width * 2, (height + 40) * 2))
    for index, panel in enumerate(panels):
        canvas.paste(panel, ((index % 2) * width, (index // 2) * (height + 40)))
    canvas.save(output / "comparison.png")
    report = {"image": str(source), "image_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
              "checkpoint": inference.CHECKPOINT,
              "checkpoint_sha256": hashlib.sha256(Path(inference.CHECKPOINT).read_bytes()).hexdigest(),
              "tile_size": model.tile_size, "overlap": args.overlap, "batch_size": args.batch_size,
              "device": inference.DEVICE, "runs": rows,
              "accuracy_metrics": None, "note": "No reference mask: road fraction is not accuracy. Visual review required."}
    (output / "summary.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    with (output / "summary.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--image", required=True)
    parser.add_argument("--output", default="data/experiments/pune_tiled_comparison")
    parser.add_argument("--overlap", type=float, default=.5)
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument("--flip-tta", action="store_true")
    parser.add_argument("--repeats", type=int, default=3)
    arguments = parser.parse_args()
    if arguments.repeats < 1:
        parser.error("--repeats must be positive")
    compare(arguments)
