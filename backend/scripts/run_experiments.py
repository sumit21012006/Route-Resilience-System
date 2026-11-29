"""Run reproducible SpaceNet road-segmentation ablations and aggregate results.

From backend::

    python -m scripts.run_experiments --epochs 80

Use ``--dry-run`` to print commands without starting training.
"""
from __future__ import annotations

import argparse
import csv
import json
import subprocess
import sys
from pathlib import Path


def command_for(args, run, output_dir):
    metrics = output_dir / f"{run['name']}.json"
    checkpoint = output_dir / "checkpoints" / f"{run['name']}.pth"
    command = [
        sys.executable, "-m", "app.ml.train",
        "--split-mode", run["split_mode"],
        "--data-root", args.data_root,
        "--epochs", str(args.epochs),
        "--batch-size", str(args.batch_size),
        "--tile-size", str(args.tile_size),
        "--variant", run["variant"],
        "--encoder", run["encoder"],
        "--pos-weight", str(run["pos_weight"]),
        "--seed", str(args.seed),
        "--early-stopping-patience", str(args.patience),
        "--checkpoint", str(checkpoint),
        "--metrics-output", str(metrics),
        "--diagnostics-dir", str(output_dir / "diagnostics" / run["name"]),
        "--diagnostic-images", str(args.diagnostic_images),
    ]
    if run.get("strong_aug"):
        command.append("--strong-aug")
    if run.get("tta"):
        command.append("--tta")
    return command, metrics


def execute(args, run, output_dir):
    command, metrics_path = command_for(args, run, output_dir)
    print("\n$", subprocess.list2cmdline(command), flush=True)
    if args.dry_run:
        return None
    subprocess.run(command, check=True)
    result = json.loads(metrics_path.read_text(encoding="utf-8"))
    result["name"] = run["name"]
    return result


def score(result):
    return result["validation"]["road_present_mean_iou"]


def write_summary(results, output_dir):
    (output_dir / "summary.json").write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    fields = [
        "name", "split_mode", "variant", "encoder", "pos_weight", "strong_aug", "tta",
        "best_epoch", "val_road_mean_iou", "val_road_micro_iou", "val_dice",
        "val_precision", "val_recall", "val_empty_fpr", "test_road_mean_iou",
        "test_road_micro_iou", "test_dice", "test_precision", "test_recall", "test_empty_fpr",
    ]
    with (output_dir / "summary.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        for result in results:
            val, test = result["validation"], result.get("test") or {}
            writer.writerow({
                "name": result["name"], "split_mode": result["split_mode"],
                "variant": result["variant"], "encoder": result["encoder"],
                "pos_weight": result["pos_weight"], "strong_aug": result["strong_aug"],
                "tta": result["tta"], "best_epoch": result["best_epoch"],
                "val_road_mean_iou": val["road_present_mean_iou"],
                "val_road_micro_iou": val["road_present_micro_iou"],
                "val_dice": val["global_dice"], "val_precision": val["global_precision"],
                "val_recall": val["global_recall"], "val_empty_fpr": val["empty_tile_fpr"],
                "test_road_mean_iou": test.get("road_present_mean_iou"),
                "test_road_micro_iou": test.get("road_present_micro_iou"),
                "test_dice": test.get("global_dice"), "test_precision": test.get("global_precision"),
                "test_recall": test.get("global_recall"), "test_empty_fpr": test.get("empty_tile_fpr"),
            })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", default="data/spacenet_roads/pilot")
    parser.add_argument("--output-dir", default="data/experiments/road_ablation")
    parser.add_argument("--epochs", type=int, default=80)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--tile-size", type=int, default=256)
    parser.add_argument("--patience", type=int, default=15)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--diagnostic-images", type=int, default=0)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    baseline_runs = [
        {"name": f"stratified_unet_pw{weight:g}", "split_mode": "stratified",
         "variant": "unet", "encoder": "resnet34", "pos_weight": weight}
        for weight in (1.0, 2.0, 4.0, 8.0)
    ]
    results = [result for run in baseline_runs if (result := execute(args, run, output_dir))]
    best_weight = max(results, key=score)["pos_weight"] if results else 2.0
    followups = [
        {"name": "stratified_unet_strong_aug", "split_mode": "stratified", "variant": "unet",
         "encoder": "resnet34", "pos_weight": best_weight, "strong_aug": True},
        {"name": "stratified_unet_strong_aug_tta", "split_mode": "stratified", "variant": "unet",
         "encoder": "resnet34", "pos_weight": best_weight, "strong_aug": True, "tta": True},
        {"name": "stratified_segformer_mit_b2", "split_mode": "stratified", "variant": "segformer",
         "encoder": "mit-b2", "pos_weight": best_weight, "strong_aug": True},
        {"name": "holdout_unet_strong_aug_tta", "split_mode": "city_holdout", "variant": "unet",
         "encoder": "resnet34", "pos_weight": best_weight, "strong_aug": True, "tta": True},
    ]
    results.extend(result for run in followups if (result := execute(args, run, output_dir)))
    if not args.dry_run:
        write_summary(results, output_dir)
        print(f"\nWrote {output_dir / 'summary.csv'} and {output_dir / 'summary.json'}")


if __name__ == "__main__":
    main()
