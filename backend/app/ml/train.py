"""Train and evaluate leakage-safe SpaceNet road-segmentation experiments."""
from __future__ import annotations

import argparse
import json
import logging
import random
import time
from copy import copy
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from PIL import Image
from torch.utils.data import DataLoader, Dataset, random_split

from app.ml.augmentations import get_train_transforms, get_val_transforms
from app.ml.imagery import decode_rgb
from app.ml.model import build_model
from app.ml.splits import build_split_manifest, load_split_manifest
from app.ml.validation import (
    compute_segmentation_metrics,
    predict_probability,
    save_diagnostics,
    select_best_threshold,
)

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)


class RoadDataset(Dataset):
    """Matched RGB/mask chips from one directory or a cross-directory manifest."""

    def __init__(self, data_dir=None, transform=None, crop_size=None,
                 foreground_probability=0.8, records=None, data_root=None):
        self.transform = transform
        self.crop_size = crop_size
        self.foreground_probability = foreground_probability
        self.records = []
        if records is not None:
            if data_root is None:
                raise ValueError("Manifest records require data_root")
            root = Path(data_root)
            self.records = [{**record, "image_path": root / record["image"],
                             "mask_path": root / record["mask"]} for record in records]
        else:
            if data_dir is None:
                raise ValueError("RoadDataset requires data_dir or records")
            data_dir = Path(data_dir)
            image_dir, mask_dir = data_dir / "images", data_dir / "masks"
            mask_stems = {path.stem for path in mask_dir.iterdir() if path.suffix.lower() == ".png"}
            for image_path in sorted(image_dir.iterdir()):
                if image_path.suffix.lower() in {".png", ".jpg", ".jpeg", ".tif", ".tiff"} and image_path.stem in mask_stems:
                    self.records.append({"stem": image_path.stem, "image_path": image_path,
                                         "mask_path": mask_dir / f"{image_path.stem}.png"})
        self.stems = [record["stem"] for record in self.records]
        targets = {record["target_type"] for record in self.records if "target_type" in record}
        if len(targets) > 1:
            raise ValueError("Mixed target definitions require explicit harmonization; buffered centerlines and road surfaces cannot be pooled silently")
        logger.info("Dataset: %d matched image-mask pairs", len(self.records))

    def __len__(self):
        return len(self.records)

    def __getitem__(self, index):
        record = self.records[index]
        image_path, mask_path = Path(record["image_path"]), Path(record["mask_path"])
        image = decode_rgb(image_path.read_bytes(), image_path.name)
        with Image.open(mask_path) as label:
            mask = (np.asarray(label.convert("L")) > 0).astype(np.float32)
        if image.shape[:2] != mask.shape:
            raise ValueError(f"Image/mask dimensions differ for {record['stem']}")
        if self.crop_size:
            image, mask = foreground_crop(image, mask, self.crop_size, self.foreground_probability)
        if self.transform:
            augmented = self.transform(image=image, mask=mask)
            image, mask = augmented["image"], augmented["mask"]
        if not isinstance(image, torch.Tensor):
            image = torch.from_numpy(image.transpose(2, 0, 1)).float() / 255.0
        if not isinstance(mask, torch.Tensor):
            mask = torch.from_numpy(mask).float()
        if mask.ndim == 2:
            mask = mask.unsqueeze(0)
        return image, mask.float()


def foreground_crop(image, mask, size, probability=0.8):
    """Crop aligned native-resolution patches; positive draws contain a road pixel."""
    height, width = mask.shape
    pad_h, pad_w = max(0, size - height), max(0, size - width)
    image = np.pad(image, ((0, pad_h), (0, pad_w), (0, 0)), mode="constant")
    mask = np.pad(mask, ((0, pad_h), (0, pad_w)), mode="constant")
    height, width = mask.shape
    positives = np.argwhere(mask > 0)
    if len(positives) and random.random() < probability:
        y, x = positives[random.randrange(len(positives))]
        top = random.randint(max(0, int(y) - size + 1), min(int(y), height - size))
        left = random.randint(max(0, int(x) - size + 1), min(int(x), width - size))
    else:
        top, left = random.randint(0, height - size), random.randint(0, width - size)
    return image[top:top + size, left:left + size], mask[top:top + size, left:left + size]


class DiceBCELoss(nn.Module):
    def __init__(self, bce_weight=0.5, pos_weight=1.0, smooth=1e-6):
        super().__init__()
        self.bce = nn.BCEWithLogitsLoss(pos_weight=torch.tensor([pos_weight]))
        self.bce_weight, self.smooth = bce_weight, smooth

    def forward(self, logits, targets):
        bce_loss = self.bce(logits, targets)
        probability = torch.sigmoid(logits)
        intersection = (probability * targets).sum()
        dice_loss = 1 - (2 * intersection + self.smooth) / (
            probability.sum() + targets.sum() + self.smooth)
        return self.bce_weight * bce_loss + (1 - self.bce_weight) * dice_loss


def compute_iou(pred_mask, true_mask, threshold=0.5):
    prediction, truth = pred_mask > threshold, true_mask > 0
    intersection, union = int((prediction & truth).sum()), int((prediction | truth).sum())
    return intersection / union if union else 1.0


def best_threshold(probabilities, masks):
    """Backward-compatible threshold helper using road-present micro IoU."""
    probability_list = [probabilities] if isinstance(probabilities, torch.Tensor) else probabilities
    mask_list = [masks] if isinstance(masks, torch.Tensor) else masks
    metrics = select_best_threshold(probability_list, mask_list)
    return metrics["road_present_micro_iou"], metrics["threshold"]


def _manifest_datasets(args):
    root = Path(args.data_root).resolve()
    native_manifest = root / "manifest.json"
    manifest_path = Path(args.split_manifest) if args.split_manifest else native_manifest if native_manifest.exists() else root / f"split_manifest_{args.split_mode}_seed{args.seed}.json"
    if (args.split_manifest or manifest_path == native_manifest) and manifest_path.exists():
        manifest = load_split_manifest(manifest_path)
        if manifest["split_mode"] != args.split_mode:
            raise ValueError("Manifest split mode differs from CLI")
        # A saved split is immutable across model initialization seeds.
        # Native archives are portable: their manifest is adjacent to the PNGs.
        root = manifest_path.resolve().parent if manifest.get("preparation", {}).get("mode") == "native" else Path(manifest["data_root"])
        logger.info("Fixed split seed=%s; training seed=%s", manifest["seed"], args.seed)
    else:
        manifest = build_split_manifest(root, manifest_path, mode=args.split_mode, seed=args.seed)
    transforms = {"train": get_train_transforms(args.tile_size, strong=args.strong_aug),
                  "val": get_val_transforms(args.tile_size, resize=False),
                  "test": get_val_transforms(args.tile_size, resize=False)}
    datasets = {split: RoadDataset(records=manifest["samples"][split], data_root=root,
                                   transform=transforms[split],
                                   crop_size=args.tile_size if split == "train" else None)
                for split in ("train", "val", "test")}
    logger.info("Split manifest: %s (%s)", manifest_path, args.split_mode)
    return datasets, str(manifest_path)


def _legacy_datasets(args):
    dataset = RoadDataset(args.data_dir, transform=get_train_transforms(args.tile_size, strong=args.strong_aug),
                          crop_size=args.tile_size)
    if args.val_dir:
        train_dataset = dataset
        val_dataset = RoadDataset(args.val_dir, transform=get_val_transforms(args.tile_size, resize=False))
        if set(train_dataset.stems) & set(val_dataset.stems):
            raise ValueError("Duplicate chip IDs in training and validation")
    else:
        val_size = max(1, int(0.15 * len(dataset)))
        train_dataset, val_dataset = random_split(dataset, [len(dataset) - val_size, val_size])
        val_dataset.dataset = copy(dataset)
        val_dataset.dataset.transform = get_val_transforms(args.tile_size, resize=False)
        val_dataset.dataset.crop_size = None
    test_dataset = RoadDataset(args.test_dir, transform=get_val_transforms(args.tile_size, resize=False)) if args.test_dir else None
    return {"train": train_dataset, "val": val_dataset, "test": test_dataset}, None


def prepare_datasets(args):
    return _legacy_datasets(args) if args.split_mode == "legacy" else _manifest_datasets(args)


def _loader(dataset, args, shuffle=False, batch_size=1):
    if dataset is None:
        return None
    return DataLoader(dataset, batch_size=batch_size, shuffle=shuffle, num_workers=args.num_workers,
                      pin_memory=torch.cuda.is_available())


@torch.no_grad()
def evaluate(model, loader, args, threshold=None):
    model.eval()
    probabilities, masks, images = [], [], []
    for batch_index, (batch_images, batch_masks) in enumerate(loader):
        if args.max_eval_batches and batch_index >= args.max_eval_batches:
            break
        for image, mask in zip(batch_images.to(args.device), batch_masks):
            probabilities.append(predict_probability(model, image, args.tile_size, args.val_overlap,
                                                     tta=args.tta).cpu())
            masks.append(mask.cpu())
            images.append(image.cpu())
    if not probabilities:
        raise ValueError("Evaluation produced no samples")
    metrics = select_best_threshold(probabilities, masks) if threshold is None else compute_segmentation_metrics(probabilities, masks, threshold)
    records = getattr(loader.dataset, "records", [])[:len(probabilities)]
    dataset_ids = sorted({record.get("dataset_id", "unspecified") for record in records})
    metrics["by_dataset"] = {}
    for dataset_id in dataset_ids:
        indices = [i for i, record in enumerate(records) if record.get("dataset_id", "unspecified") == dataset_id]
        metrics["by_dataset"][dataset_id] = compute_segmentation_metrics(
            [probabilities[i] for i in indices], [masks[i] for i in indices], metrics["threshold"])
    return metrics, images, probabilities, masks


def _metric(value):
    return "N/A" if value is None else f"{value:.4f}"


def _log_metrics(prefix, metrics):
    logger.info("%s road_mean_iou=%s road_micro_iou=%s dice=%.4f precision=%.4f recall=%.4f empty_fpr=%.4f threshold=%.2f",
                prefix, _metric(metrics["road_present_mean_iou"]),
                _metric(metrics["road_present_micro_iou"]), metrics["global_dice"],
                metrics["global_precision"], metrics["global_recall"],
                metrics["empty_tile_fpr"], metrics["threshold"])
    for dataset_id, values in metrics.get("by_dataset", {}).items():
        logger.info("%s dataset=%s road_mean_iou=%s precision=%.4f recall=%.4f",
                    prefix, dataset_id, _metric(values["road_present_mean_iou"]),
                    values["global_precision"], values["global_recall"])


def train(args):
    args.device = "cuda" if torch.cuda.is_available() and not args.cpu else "cpu"
    logger.info("Training on %s", args.device)
    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)

    datasets, manifest_path = prepare_datasets(args)
    if not len(datasets["train"]) or not len(datasets["val"]):
        raise ValueError("Training and validation both require matched image/mask pairs")
    train_loader = _loader(datasets["train"], args, shuffle=True, batch_size=args.batch_size)
    val_loader, test_loader = _loader(datasets["val"], args), _loader(datasets["test"], args)
    weights = None if args.from_scratch else "imagenet"
    model = build_model(args.variant, args.encoder, weights=weights).to(args.device)
    if args.init_checkpoint:
        initial = torch.load(args.init_checkpoint, map_location="cpu", weights_only=True)
        for key in ("variant", "encoder", "tile_size"):
            if key in initial and initial[key] != getattr(args, key):
                raise ValueError(f"Initial checkpoint {key} differs from training configuration")
        model.load_state_dict(initial["model_state_dict"], strict=True)
        logger.info("Fine-tuning checkpoint %s (epoch=%s); fresh optimizer and schedule",
                    args.init_checkpoint, initial.get("epoch"))
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=args.weight_decay)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs)
    criterion = DiceBCELoss(pos_weight=args.pos_weight).to(args.device)
    checkpoint_path = Path(args.checkpoint)
    checkpoint_path.parent.mkdir(parents=True, exist_ok=True)

    best_score, best_metrics, epochs_without_improvement, completed_epochs = -1.0, None, 0, 0
    history = []
    for epoch in range(1, args.epochs + 1):
        model.train()
        epoch_started = time.perf_counter()
        train_loss, batches = 0.0, 0
        for batch_index, (images, masks) in enumerate(train_loader):
            if args.max_train_batches and batch_index >= args.max_train_batches:
                break
            images, masks = images.to(args.device), masks.to(args.device)
            optimizer.zero_grad(set_to_none=True)
            logits = model(images)
            if args.mask_dilation:
                masks = torch.nn.functional.max_pool2d(masks, 2 * args.mask_dilation + 1,
                                                       stride=1, padding=args.mask_dilation)
            loss = criterion(logits, masks)
            loss.backward()
            optimizer.step()
            train_loss += loss.item()
            batches += 1
            if batches % 100 == 0:
                logger.info("Epoch %03d batch %d/%d loss=%.4f elapsed=%.0fs", epoch, batches,
                            len(train_loader), train_loss / batches, time.perf_counter() - epoch_started)
        if not batches:
            raise ValueError("Training produced no batches")

        val_metrics, diagnostic_images, probabilities, truths = evaluate(model, val_loader, args)
        if args.diagnostic_images:
            save_diagnostics(diagnostic_images, probabilities, truths, val_metrics["threshold"],
                             Path(args.diagnostics_dir) / f"epoch_{epoch:03d}",
                             verbose=args.verbose_metrics, max_images=args.diagnostic_images)
        scheduler.step()
        completed_epochs = epoch
        logger.info("Epoch %03d/%d loss=%.4f", epoch, args.epochs, train_loss / batches)
        _log_metrics("Validation", val_metrics)
        history.append({"epoch": epoch, "train_loss": train_loss / batches,
                        "lr": optimizer.param_groups[0]["lr"], "validation": val_metrics})
        checkpoint_path.with_suffix(".history.json").write_text(json.dumps(history, indent=2), encoding="utf-8")

        score = val_metrics["road_present_mean_iou"]
        if score is None:
            raise ValueError("Validation split contains no road-present tiles")
        if score > best_score:
            best_score, best_metrics, epochs_without_improvement = score, val_metrics, 0
            torch.save({"model_state_dict": model.state_dict(), "epoch": epoch, "iou": score,
                        "validation_metrics": val_metrics, "encoder": args.encoder,
                        "variant": args.variant, "tile_size": args.tile_size,
                        "threshold": val_metrics["threshold"], "split_mode": args.split_mode,
                        "split_manifest": manifest_path, "pos_weight": args.pos_weight,
                        "strong_aug": args.strong_aug, "tta": args.tta}, checkpoint_path)
            logger.info("New best checkpoint: road-present mean IoU %.4f", best_score)
        else:
            epochs_without_improvement += 1
            if args.early_stopping_patience and epochs_without_improvement >= args.early_stopping_patience:
                logger.info("Early stopping after %d epochs without improvement", epochs_without_improvement)
                break

    state = torch.load(checkpoint_path, map_location=args.device, weights_only=True)
    model.load_state_dict(state["model_state_dict"])
    test_metrics = None
    if test_loader is not None and not args.skip_test:
        test_metrics, _, _, _ = evaluate(model, test_loader, args, threshold=float(state["threshold"]))
        _log_metrics("Test", test_metrics)
    results = {"checkpoint": str(checkpoint_path), "split_mode": args.split_mode,
               "split_manifest": manifest_path, "variant": args.variant, "encoder": args.encoder,
               "pos_weight": args.pos_weight, "strong_aug": args.strong_aug, "tta": args.tta,
               "epochs_completed": completed_epochs, "best_epoch": int(state["epoch"]),
               "validation": best_metrics, "test": test_metrics}
    results["initial_checkpoint"] = args.init_checkpoint
    if args.metrics_output:
        output = Path(args.metrics_output)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    logger.info("Training complete. Best road-present mean IoU: %.4f", best_score)
    return results


def build_parser():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split-mode", choices=["legacy", "stratified", "city_holdout"], default="legacy")
    parser.add_argument("--data-root", default="data/spacenet_roads/pilot")
    parser.add_argument("--split-manifest")
    parser.add_argument("--data-dir", default="data/spacenet_roads")
    parser.add_argument("--val-dir")
    parser.add_argument("--test-dir")
    parser.add_argument("--epochs", type=int, default=80)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--lr", type=float, default=1e-4)
    parser.add_argument("--weight-decay", type=float, default=1e-4)
    parser.add_argument("--pos-weight", type=float, default=2.0)
    parser.add_argument("--tile-size", type=int, default=256)
    parser.add_argument("--variant", choices=["unet", "deeplabv3plus", "segformer"], default="unet")
    parser.add_argument("--encoder", default="resnet34")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--from-scratch", action="store_true")
    parser.add_argument("--init-checkpoint", help="Fine-tune saved weights with a fresh optimizer; not an exact resume")
    parser.add_argument("--skip-test", action="store_true", help="Validation-only experiment; reserve test for a final candidate")
    parser.add_argument("--strong-aug", action="store_true")
    parser.add_argument("--tta", action="store_true")
    parser.add_argument("--early-stopping-patience", type=int, default=15)
    parser.add_argument("--val-overlap", type=float, default=0.5)
    parser.add_argument("--mask-dilation", type=int, choices=[0, 1, 2], default=0)
    parser.add_argument("--num-workers", type=int, default=0)
    parser.add_argument("--verbose-metrics", action="store_true")
    parser.add_argument("--diagnostic-images", type=int, default=5)
    parser.add_argument("--diagnostics-dir", default="data/training_diagnostics")
    parser.add_argument("--checkpoint", default="data/checkpoints/best_model.pth")
    parser.add_argument("--metrics-output")
    parser.add_argument("--max-train-batches", type=int, default=0, help=argparse.SUPPRESS)
    parser.add_argument("--max-eval-batches", type=int, default=0, help=argparse.SUPPRESS)
    parser.add_argument("--cpu", action="store_true", help=argparse.SUPPRESS)
    return parser


if __name__ == "__main__":
    train(build_parser().parse_args())
