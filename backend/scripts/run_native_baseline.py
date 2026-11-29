"""Run a native SegFormer baseline; preserve deployed model and old results."""
import argparse
import csv
from datetime import datetime, timezone
import hashlib
import json
import logging
import os
from pathlib import Path
import shutil


def append_summary(path, row):
    path = Path(path)
    existing, fields = [], []
    if path.exists():
        with path.open(newline="", encoding="utf-8") as stream:
            reader = csv.DictReader(stream)
            fields = list(reader.fieldnames or [])
            existing = list(reader)
    if any(value.get("name") == row["name"] for value in existing):
        raise ValueError(f"Experiment already recorded: {row['name']}")
    fields += [key for key in row if key not in fields]
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        backup = path.with_name(path.name + "." + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%f") + ".bak")
        shutil.copy2(path, backup)
    temporary = path.with_suffix(".pending.csv")
    with temporary.open("x", newline="", encoding="utf-8") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(existing)
        writer.writerow(row)
    os.replace(temporary, path)


def main():
    runner = argparse.ArgumentParser(description=__doc__)
    runner.add_argument("--seed", type=int, default=42)
    runner.add_argument("--epochs", type=int, default=80)
    runner.add_argument("--batch-size", type=int, default=8)
    runner.add_argument("--num-workers", type=int, default=0)
    runner.add_argument("--output-root", default="data/experiments")
    runner.add_argument(
        "--run-name",
        default=None,
        help="Unique output/summary name; use this for a retry without overwriting a failed run.",
    )
    runner.add_argument(
        "--online-pretrained",
        action="store_true",
        help="Allow an uncached pretrained MIT-B2 download (for a fresh Colab runtime).",
    )
    options = runner.parse_args()
    os.chdir(Path(__file__).resolve().parents[1])
    if options.online_pretrained:
        # The Hugging Face libraries treat explicit offline flags conservatively.
        # Remove both flags before importing app.ml.model / transformers.
        os.environ.pop("HF_HUB_OFFLINE", None)
        os.environ.pop("TRANSFORMERS_OFFLINE", None)
    else:
        os.environ["HF_HUB_OFFLINE"] = "1"
        os.environ["TRANSFORMERS_OFFLINE"] = "1"
    from app.ml.train import build_parser, train
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA unavailable; refusing to silently run this long experiment on CPU")
    manifest = Path("data/spacenet_roads/native/manifest.json")
    protected = Path("data/checkpoints_protected/stratified_segformer_mit_b2.pth")
    if not manifest.is_file() or not protected.is_file():
        raise RuntimeError("Native manifest and protected deployed checkpoint are required")
    run_name = options.run_name or f"native_baseline_seed{options.seed}"
    output = Path(options.output_root) / run_name
    output.mkdir(parents=True, exist_ok=False)
    handler = logging.FileHandler(output / "training.log", encoding="utf-8")
    handler.setFormatter(logging.Formatter("%(asctime)s | %(levelname)s | %(name)s | %(message)s"))
    logging.getLogger().addHandler(handler)
    args = build_parser().parse_args([
        "--split-mode", "stratified", "--split-manifest", str(manifest),
        "--variant", "segformer", "--encoder", "mit-b2", "--tile-size", "256",
        "--pos-weight", "2", "--strong-aug", "--seed", str(options.seed),
        "--epochs", str(options.epochs), "--early-stopping-patience", "15", "--batch-size", str(options.batch_size),
        "--num-workers", str(options.num_workers),
        "--lr", "0.0001", "--weight-decay", "0.0001", "--diagnostic-images", "5",
        "--checkpoint", str(output / "best.pth"), "--metrics-output", str(output / "metrics.json"),
        "--diagnostics-dir", str(output / "diagnostics"),
    ])
    state = {"status": "running", "pid": os.getpid(), "started_at": datetime.now(timezone.utc).isoformat(),
             "arguments": vars(args).copy(), "dataset_mix": "SpaceNet3 Vegas/Paris/Shanghai native",
             "input_scale": "native 1x, 256px crops, 50% overlap", "seed": options.seed,
             "loss": "0.5 weighted BCEWithLogits(pos_weight=2) + 0.5 soft Dice",
             "initialization": "nvidia/mit-b2 pretrained backbone; new road head",
             "manifest_sha256": hashlib.sha256(manifest.read_bytes()).hexdigest(),
             "protected_checkpoint_sha256": hashlib.sha256(protected.read_bytes()).hexdigest()}
    status_path = output / "run.json"
    def save():
        status_path.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    save()
    try:
        result = train(args)
        row = {"name": options.run_name or f"native_segformer_mit_b2_seed{options.seed}", "split_mode": "stratified",
               "variant": "segformer", "encoder": "mit-b2", "pos_weight": 2.0,
               "strong_aug": True, "tta": False, "best_epoch": result["best_epoch"],
               "dataset_mix": state["dataset_mix"], "input_scale": state["input_scale"],
               "loss": state["loss"], "seed": options.seed}
        for prefix, key in (("val", "validation"), ("test", "test")):
            metrics = result[key]
            for suffix, metric in (("road_mean_iou", "road_present_mean_iou"),
                                   ("road_micro_iou", "road_present_micro_iou"),
                                   ("dice", "global_dice"), ("precision", "global_precision"),
                                   ("recall", "global_recall"), ("empty_fpr", "empty_tile_fpr")):
                row[f"{prefix}_{suffix}"] = metrics[metric]
        append_summary(Path("data/experiments/road_ablation/summary.csv"), row)
        state["status"] = "completed"
    except BaseException as exc:
        state.update(status="failed", error=f"{type(exc).__name__}: {exc}")
        logging.exception("Native baseline failed")
        raise
    finally:
        state["finished_at"] = datetime.now(timezone.utc).isoformat()
        save()


if __name__ == "__main__":
    main()
