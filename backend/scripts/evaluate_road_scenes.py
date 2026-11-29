"""Evaluate complete parent scenes from a fixed split manifest; never tune thresholds."""
import argparse
from collections import defaultdict
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
import torch
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
from app.ml import inference
from app.ml.imagery import decode_rgb
from app.ml.scene_metrics import cldice, path_similarity, stitch_quadrants, stitch_native, water_metrics
from app.ml.splits import load_split_manifest
from app.ml.validation import compute_segmentation_metrics


def evaluate_scenes(args):
    if args.split == "test" and not args.final_candidate:
        raise ValueError("Test evaluation requires --final-candidate; select on validation first")
    output = Path(args.output)
    if (output / "report.json").exists():
        raise ValueError("Completed report exists; choose a fresh output directory")
    manifest_path = Path(args.manifest)
    manifest = load_split_manifest(manifest_path)
    root = Path(args.data_root or manifest["data_root"])
    parents = defaultdict(list)
    for record in manifest["samples"][args.split]:
        parents[record["parent_scene"]].append(record)
    # Check all splits, not only the requested one, before permitting evaluation.
    owner = {}
    for split, records in manifest["samples"].items():
        for record in records:
            previous = owner.setdefault(record["parent_scene"], split)
            if previous != split:
                raise ValueError("Parent-scene leakage in manifest")
    if not parents:
        raise ValueError("No scenes in selected split")
    model = inference._get_model()
    output.mkdir(parents=True, exist_ok=True)
    rows, probabilities, truths, chip_probabilities, chip_truths = [], [], [], [], []
    for index, (scene, records) in enumerate(sorted(parents.items())):
        if args.limit_scenes and index >= args.limit_scenes:
            break
        native = all("crop_x" in record for record in records)
        stitch = stitch_native if native else stitch_quadrants
        rgb = stitch(records, lambda record: decode_rgb((root / record["image"]).read_bytes(), record["image"]))
        def load_mask(record):
            with Image.open(root / record["mask"]) as image:
                return np.asarray(image.convert("L")) > 0
        truth = stitch(records, load_mask)
        prediction, probability = inference.run_inference(rgb)
        metrics = compute_segmentation_metrics([torch.from_numpy(probability)], [torch.from_numpy(truth)], model.threshold)
        paths = path_similarity(prediction, truth, seed=args.seed, max_paths=args.paths)
        rows.append({"scene": scene, "city": records[0]["city"], "cldice": cldice(prediction, truth),
                     "path_similarity_approx": paths["score"], "reference_paths": paths["reference_paths"],
                     "proposal_paths": paths["proposal_paths"], "unmatched_paths": paths["unmatched_paths"],
                     "precision": metrics["global_precision"], "recall": metrics["global_recall"],
                     "iou": metrics["road_present_micro_iou"], **water_metrics(probability)})
        probabilities.append(torch.from_numpy(probability))
        truths.append(torch.from_numpy(truth))
        # Pixel metrics on scenes, empty-TILE metrics on the original quadrants.
        h, w = truth.shape[0] // 2, truth.shape[1] // 2
        windows = [(record["crop_y"], record["crop_x"], record["crop_height"], record["crop_width"])
                   for record in records] if native else [(y, x, h, w) for y, x in ((0, 0), (0, w), (h, 0), (h, w))]
        for y, x, crop_h, crop_w in windows:
            chip_probabilities.append(torch.from_numpy(probability[y:y+crop_h, x:x+crop_w]))
            chip_truths.append(torch.from_numpy(truth[y:y+crop_h, x:x+crop_w]))
        np.save(output / f"{scene}_probability.npy", probability)
        Image.fromarray(prediction * 255).save(output / f"{scene}_prediction.png")
    aggregate = compute_segmentation_metrics(probabilities, truths, model.threshold)
    tiles = compute_segmentation_metrics(chip_probabilities, chip_truths, model.threshold)
    report = {"split": args.split, "smoke_only": bool(args.limit_scenes), "seed": args.seed,
              "dataset_mix": "SpaceNet Vegas/Shanghai/Paris", "input_scale": 1.0,
              "loss": "unchanged deployed checkpoint", "threshold": float(model.threshold),
              "manifest_sha256": hashlib.sha256(manifest_path.read_bytes()).hexdigest(),
              "checkpoint_sha256": hashlib.sha256(Path(inference.CHECKPOINT).read_bytes()).hexdigest(),
              "scene_metrics": aggregate, "tile_metrics": tiles,
              "cldice_mean": float(np.mean([row["cldice"] for row in rows])),
              "path_metric": "skeleton_shortest_path_similarity_approximation_NOT_APLS",
              "reference_paths": sum(row["reference_paths"] for row in rows),
              "proposal_paths": sum(row["proposal_paths"] for row in rows),
              "paths_per_direction_per_scene": args.paths, "snap_radius_px": 3, "min_path_length_px": 32,
              "water_metrics": water_metrics(np.array([])), "scenes": rows,
              "limitations": "Stitched 512px pilot scenes retain prior downsampling. Pixel skeleton graph; no official APLS control-point insertion. Tiny/no-path scenes have null path scores."}
    (output / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    with (output / "scenes.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    print(json.dumps({key: value for key, value in report.items() if key != "scenes"}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", default="data/spacenet_roads/pilot/split_manifest_stratified_seed42.json")
    parser.add_argument("--data-root")
    parser.add_argument("--split", choices=["val", "test"], default="val")
    parser.add_argument("--final-candidate", action="store_true")
    parser.add_argument("--output", required=True)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--paths", type=int, default=100)
    parser.add_argument("--limit-scenes", type=int, default=0, help="Nonzero marks result smoke-only")
    arguments = parser.parse_args()
    if arguments.limit_scenes < 0 or arguments.paths < 1:
        parser.error("--limit-scenes >= 0 and --paths >= 1 required")
    evaluate_scenes(arguments)
