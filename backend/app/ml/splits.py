"""Leakage-safe SpaceNet split manifests.

The prepared pilot stores cities in train/val/test folders for the original
city-holdout benchmark.  A manifest provides a second logical view over those
same files without copying imagery or allowing chips from one parent scene to
cross split boundaries.
"""
from __future__ import annotations

import json
import random
import re
from collections import defaultdict
from pathlib import Path
from typing import Iterable

import numpy as np
from PIL import Image


CHIP_RE = re.compile(r"^(?P<city>AOI_\d+_[^_]+)_(?P<scene>img[^_]+)_(?P<chip>\d+)$")
CITY_HOLDOUT = {
    "AOI_2_Vegas": "train",
    "AOI_4_Shanghai": "val",
    "AOI_3_Paris": "test",
}
SPLITS = ("train", "val", "test")


def parse_chip_stem(stem: str) -> dict[str, str]:
    match = CHIP_RE.fullmatch(stem)
    if not match:
        raise ValueError(
            f"Unsupported SpaceNet chip name {stem!r}; expected "
            "AOI_<n>_<city>_img<id>_<chip>."
        )
    values = match.groupdict()
    values["parent_scene"] = f"{values['city']}_{values['scene']}"
    return values


def parent_scene_id(stem: str) -> str:
    return parse_chip_stem(stem)["parent_scene"]


def discover_samples(root: str | Path) -> list[dict]:
    """Find matched image/mask chips below the existing source split folders."""
    root = Path(root).resolve()
    samples = []
    seen = set()
    for source_split in SPLITS:
        image_dir = root / source_split / "images"
        mask_dir = root / source_split / "masks"
        if not image_dir.is_dir() or not mask_dir.is_dir():
            continue
        for image_path in sorted(image_dir.iterdir()):
            if image_path.suffix.lower() not in {".png", ".jpg", ".jpeg", ".tif", ".tiff"}:
                continue
            mask_path = mask_dir / f"{image_path.stem}.png"
            if not mask_path.is_file():
                continue
            parsed = parse_chip_stem(image_path.stem)
            if image_path.stem in seen:
                raise ValueError(f"Duplicate chip ID discovered: {image_path.stem}")
            seen.add(image_path.stem)
            with Image.open(mask_path) as label:
                has_roads = bool(np.asarray(label.convert("L")).any())
            samples.append({
                "stem": image_path.stem,
                "city": parsed["city"],
                "parent_scene": parsed["parent_scene"],
                "chip": int(parsed["chip"]),
                "has_roads": has_roads,
                "image": image_path.relative_to(root).as_posix(),
                "mask": mask_path.relative_to(root).as_posix(),
                "source_split": source_split,
                "dataset_id": "spacenet3",
                "target_type": "buffered_centerline",
            })
    if not samples:
        raise ValueError(f"No matched SpaceNet image/mask chips found below {root}")
    return samples


def _split_counts(count: int, ratios: tuple[float, float, float]) -> tuple[int, int, int]:
    raw = [count * ratio for ratio in ratios]
    counts = [int(value) for value in raw]
    for index in sorted(range(3), key=lambda i: raw[i] - counts[i], reverse=True)[: count - sum(counts)]:
        counts[index] += 1
    if count >= 3:
        for empty_index in [i for i, value in enumerate(counts) if value == 0]:
            donor = max(range(3), key=lambda i: counts[i])
            counts[donor] -= 1
            counts[empty_index] += 1
    return tuple(counts)


def _balanced_scene_order(groups: Iterable[tuple[str, list[dict]]], rng: random.Random):
    """Interleave road-present/empty parents so each slice stays representative."""
    strata = {True: [], False: []}
    for scene, samples in groups:
        strata[any(sample["has_roads"] for sample in samples)].append((scene, samples))
    rng.shuffle(strata[True])
    rng.shuffle(strata[False])
    ordered = []
    while strata[True] or strata[False]:
        for key in (True, False):
            if strata[key]:
                ordered.append(strata[key].pop())
    return ordered


def _stratified_samples(samples: list[dict], seed: int, ratios: tuple[float, float, float]):
    by_city_scene = defaultdict(lambda: defaultdict(list))
    for sample in samples:
        by_city_scene[sample["city"]][sample["parent_scene"]].append(sample)

    result = {split: [] for split in SPLITS}
    for city in sorted(by_city_scene):
        rng = random.Random(f"{seed}:{city}")
        ordered = _balanced_scene_order(by_city_scene[city].items(), rng)
        counts = _split_counts(len(ordered), ratios)
        offset = 0
        for split, count in zip(SPLITS, counts):
            selected = ordered[offset:offset + count]
            offset += count
            result[split].extend(sample for _, scene_samples in selected for sample in scene_samples)
    for values in result.values():
        values.sort(key=lambda sample: sample["stem"])
    return result


def _city_holdout_samples(samples: list[dict]):
    result = {split: [] for split in SPLITS}
    for sample in samples:
        try:
            split = CITY_HOLDOUT[sample["city"]]
        except KeyError as exc:
            raise ValueError(f"No city-holdout assignment for {sample['city']}") from exc
        result[split].append(sample)
    for values in result.values():
        values.sort(key=lambda sample: sample["stem"])
    return result


def build_split_manifest(
    root: str | Path,
    output: str | Path,
    mode: str = "stratified",
    seed: int = 42,
    ratios: tuple[float, float, float] = (0.70, 0.15, 0.15),
) -> dict:
    if mode not in {"stratified", "city_holdout"}:
        raise ValueError("mode must be 'stratified' or 'city_holdout'")
    if len(ratios) != 3 or not np.isclose(sum(ratios), 1.0) or any(value <= 0 for value in ratios):
        raise ValueError("split ratios must contain three positive values summing to 1")

    root = Path(root).resolve()
    samples = discover_samples(root)
    split_samples = (
        _stratified_samples(samples, seed, ratios)
        if mode == "stratified"
        else _city_holdout_samples(samples)
    )
    manifest = {
        "schema_version": 1,
        "split_mode": mode,
        "seed": seed,
        "ratios": {split: ratio for split, ratio in zip(SPLITS, ratios)},
        "data_root": str(root),
        "samples": split_samples,
    }
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def load_split_manifest(path: str | Path) -> dict:
    manifest = json.loads(Path(path).read_text(encoding="utf-8"))
    if manifest.get("schema_version") != 1 or set(manifest.get("samples", {})) != set(SPLITS):
        raise ValueError(f"Invalid road split manifest: {path}")
    return manifest
