"""
Training script for road segmentation model.

Usage:
    python -m app.ml.train \
        --data-dir /path/to/tiles \
        --epochs 50 \
        --batch-size 8 \
        --variant unet \
        --encoder resnet50
"""
import random
from copy import copy
import argparse
import os
import logging
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader, random_split
from PIL import Image

from app.ml.imagery import decode_rgb
from app.ml.model import build_model
from app.ml.augmentations import get_train_transforms, get_val_transforms

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)


# ── Dataset ───────────────────────────────────────────────────────────────────

class RoadDataset(Dataset):
    """
    Expects directory structure:
        data-dir/
            images/  *.png | *.jpg | *.tif
            masks/   *.png  (binary, same stem as image)
    """

    def __init__(self, data_dir: str, transform=None):
        self.data_dir = Path(data_dir)
        self.image_dir = self.data_dir / "images"
        self.mask_dir  = self.data_dir / "masks"
        
        # Only keep stems where BOTH an image AND a mask exist
        mask_stems = {p.stem for p in self.mask_dir.iterdir() if p.suffix == ".png"}
        self.stems = sorted(
            p.stem
            for p in self.image_dir.iterdir()
            if p.suffix in {".png", ".jpg", ".tif", ".tiff"}
            and p.stem in mask_stems
        )
        
        self.transform = transform
        logger.info(f"Dataset: {len(self.stems)} matched image-mask pairs "
                    f"(from {sum(1 for _ in self.image_dir.iterdir())} images, "
                    f"{len(mask_stems)} masks)")

    def __len__(self):
        return len(self.stems)

    def __getitem__(self, idx):
        stem = self.stems[idx]
        
        # Find image file
        for ext in [".png", ".jpg", ".tif", ".tiff"]:
            img_path = self.image_dir / f"{stem}{ext}"
            if img_path.exists():
                break

        mask_path = self.mask_dir / f"{stem}.png"
        
        image = decode_rgb(img_path.read_bytes(), img_path.name)
        with Image.open(mask_path) as label:
            mask = (np.array(label.convert("L")) > 0).astype(np.float32)

        if self.transform:
            augmented = self.transform(image=image, mask=mask)
            image, mask = augmented["image"], augmented["mask"]

        # Convert to tensors
        if not isinstance(image, torch.Tensor):
            image = torch.from_numpy(image.transpose(2, 0, 1)).float() / 255.0
        if not isinstance(mask, torch.Tensor):
            mask  = torch.from_numpy(mask).float()
            
        # Ensure mask has a channel dimension [1, H, W]
        if mask.ndim == 2:
            mask = mask.unsqueeze(0)

        return image, mask.float()


# ── Loss ──────────────────────────────────────────────────────────────────────

class DiceBCELoss(nn.Module):
    def __init__(self, bce_weight=0.5, pos_weight=1.0):
        super().__init__()
        self.bce = nn.BCEWithLogitsLoss(pos_weight=torch.tensor([pos_weight]))
        self.bce_weight = bce_weight

    def forward(self, logits, targets):
        bce_loss = self.bce(logits, targets)
        prob = torch.sigmoid(logits)
        intersection = (prob * targets).sum()
        dice_loss = 1 - (2 * intersection + 1) / (prob.sum() + targets.sum() + 1)
        return self.bce_weight * bce_loss + (1 - self.bce_weight) * dice_loss


# ── Metrics ───────────────────────────────────────────────────────────────────

def compute_iou(pred_mask, true_mask, threshold=0.5):
    pred = (pred_mask > threshold).float()
    intersection = (pred * true_mask).sum()
    union = pred.sum() + true_mask.sum() - intersection
    return (intersection / (union + 1e-8)).item()


def best_threshold(probabilities, masks):
    """Pick the operating point on validation imagery, never on the test city."""
    return max(((compute_iou(probabilities, masks, threshold), threshold)
                for threshold in np.arange(0.2, 0.81, 0.05)), key=lambda item: item[0])


# ── Training loop ─────────────────────────────────────────────────────────────

def train(args):
    device = "cuda" if torch.cuda.is_available() else "cpu"
    logger.info(f"Training on {device}")

    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    dataset = RoadDataset(args.data_dir, transform=get_train_transforms(args.tile_size))
    if args.val_dir:
        train_ds = dataset
        val_ds = RoadDataset(args.val_dir, transform=get_val_transforms(args.tile_size))
        if set(train_ds.stems) & set(val_ds.stems):
            raise ValueError("Duplicate chip IDs in training and validation")
    else:
        val_size = max(1, int(0.15 * len(dataset)))
        train_ds, val_ds = random_split(dataset, [len(dataset) - val_size, val_size])
        val_ds.dataset = copy(dataset)
        val_ds.dataset.transform = get_val_transforms(args.tile_size)
    if not len(train_ds) or not len(val_ds):
        raise ValueError("Training and validation both require matched image and mask pairs")

    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True, num_workers=0, pin_memory=True)
    val_loader   = DataLoader(val_ds,   batch_size=args.batch_size, shuffle=False, num_workers=0, pin_memory=True)

    model = build_model(variant=args.variant, encoder=args.encoder, weights=None if args.from_scratch else "imagenet").to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs)
    criterion = DiceBCELoss(pos_weight=args.pos_weight).to(device)

    best_iou = -1.0
    Path(args.checkpoint).parent.mkdir(parents=True, exist_ok=True)

    for epoch in range(1, args.epochs + 1):
        model.train()
        train_loss = 0.0
        for images, masks in train_loader:
            images, masks = images.to(device), masks.to(device)
            optimizer.zero_grad()
            logits = model(images)
            loss = criterion(logits, masks)
            loss.backward()
            optimizer.step()
            train_loss += loss.item()

        # Validation
        model.eval()
        probabilities, truths = [], []
        with torch.no_grad():
            for images, masks in val_loader:
                images, masks = images.to(device), masks.to(device)
                probabilities.append(torch.sigmoid(model(images)).cpu())
                truths.append(masks.cpu())
        val_iou, threshold = best_threshold(torch.cat(probabilities), torch.cat(truths))

        scheduler.step()
        avg_loss = train_loss / len(train_loader)
        logger.info(f"Epoch {epoch:03d}/{args.epochs} | loss={avg_loss:.4f} | val_iou={val_iou:.4f} | threshold={threshold:.2f}")

        if val_iou > best_iou:
            best_iou = val_iou
            torch.save({"model_state_dict": model.state_dict(), "epoch": epoch, "iou": val_iou,
                        "encoder": args.encoder, "variant": args.variant, "tile_size": args.tile_size,
                        "threshold": threshold},
                       args.checkpoint)
            logger.info(f"  ✓ New best checkpoint saved (IoU={best_iou:.4f})")

    logger.info(f"Training complete. Best IoU: {best_iou:.4f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data-dir",   default="data/spacenet_roads")
    parser.add_argument("--epochs",     type=int,   default=50)
    parser.add_argument("--batch-size", type=int,   default=8)
    parser.add_argument("--lr",         type=float, default=1e-4)
    parser.add_argument("--pos-weight", type=float, default=8.0, help="Road-pixel BCE weight; tune from training data only")
    parser.add_argument("--tile-size",  type=int,   default=512)
    parser.add_argument("--variant",    default="unet")
    parser.add_argument("--encoder",    default="resnet50")
    parser.add_argument("--val-dir", help="Separate region with images/ and masks/")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--from-scratch", action="store_true")
    parser.add_argument("--checkpoint", default="data/checkpoints/best_model.pth")
    train(parser.parse_args())
