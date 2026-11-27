"""Evaluate the selected checkpoint and publish a replayable held-out example."""
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, label
from skimage.morphology import skeletonize

from app.ml.imagery import decode_rgb
from app.ml.inference import CHECKPOINT, run_inference


def connectivity_check(truth, pred, seed):
    """Count fixed reference pairs preserved within a chip. Distances are in pixels."""
    reference, _ = label(truth, structure=np.ones((3, 3)))
    predicted, _ = label(pred, structure=np.ones((3, 3)))
    points = np.argwhere(skeletonize(truth))
    if len(points) < 2:
        return 0, 0, 0
    dist, nearest = distance_transform_edt(~pred, return_indices=True)
    rng = np.random.default_rng(seed)
    pairs = set()
    snapped = connected = 0
    has_prediction = pred.any()
    for a, b in rng.integers(0, len(points), size=(5000, 2)):
        first, second = tuple(points[a]), tuple(points[b])
        pair = tuple(sorted((a, b)))
        if pair in pairs or reference[first] != reference[second] or np.linalg.norm(points[a] - points[b]) < 32:
            continue
        pairs.add(pair)
        if has_prediction and dist[first] <= 3 and dist[second] <= 3:
            snapped += 1
            connected += int(predicted[tuple(nearest[:, first[0], first[1]])] ==
                             predicted[tuple(nearest[:, second[0], second[1]])])
        if len(pairs) == 100:
            break
    return len(pairs), snapped, connected


def main():
    root = Path("data/spacenet_roads/pilot/test")
    output = Path("../frontend/public/road-pilot")
    paths = sorted((root / "images").glob("*.png"))
    if not paths:
        raise ValueError("Prepare the held-out pilot images before running evaluation.")
    output.mkdir(parents=True, exist_ok=True)
    tp = fp = fn = pixels = 0
    pairs = np.zeros(3, dtype=int)
    evaluated_chips = 0
    for index, path in enumerate(paths):
        rgb = decode_rgb(path.read_bytes(), path.name)
        truth = np.array(Image.open(root / "masks" / path.name)) > 0
        pred = run_inference(rgb)[0].astype(bool)
        counts = connectivity_check(truth, pred, 42 + index)
        pairs += counts
        evaluated_chips += int(counts[0] > 0)
        tp += int((truth & pred).sum())
        fp += int((~truth & pred).sum())
        fn += int((truth & ~pred).sum())
        pixels += truth.size
        if index == 0:
            Image.fromarray(rgb).save(output / "tile.png")
            for name, mask in [("reference", truth), ("prediction", pred)]:
                Image.fromarray((mask * 255).astype("uint8")).save(output / f"{name}.png")

    evidence = {
        "example": paths[0].stem, "test_chips": len(paths),
        "test_tiles": len({p.stem.rsplit("_", 1)[0] for p in paths}),
        "checkpoint_sha256": hashlib.sha256(Path(CHECKPOINT).read_bytes()).hexdigest(),
        "true_positive": tp, "false_positive": fp, "false_negative": fn, "pixels": pixels,
        "iou": tp / max(1, tp + fp + fn), "precision": tp / max(1, tp + fp),
        "recall": tp / max(1, tp + fn), "all_road_iou": (tp + fn) / pixels,
        "source": "https://spacenet.ai/spacenet-roads-dataset/",
        "license": "CC BY-SA 4.0", "threshold": 0.5,
        "pair_test": {"eligible_chips": evaluated_chips, "reference_pairs": int(pairs[0]),
                      "both_ends_snapped": int(pairs[1]), "connected_in_prediction": int(pairs[2])},
    }
    (output / "evaluation.json").write_text(json.dumps(evidence, indent=2) + "\n")
    print(json.dumps(evidence, indent=2))


if __name__ == "__main__":
    main()
