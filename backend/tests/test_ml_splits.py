import json
from pathlib import Path

import numpy as np
from PIL import Image

from app.ml.splits import build_split_manifest, parent_scene_id


def _make_city(root: Path, source_split: str, city: str, scenes: int = 20):
    image_dir = root / source_split / "images"
    mask_dir = root / source_split / "masks"
    image_dir.mkdir(parents=True, exist_ok=True)
    mask_dir.mkdir(parents=True, exist_ok=True)
    for scene in range(scenes):
        for chip in range(4):
            stem = f"{city}_img{scene:04d}_{chip}"
            Image.fromarray(np.zeros((8, 8, 3), dtype=np.uint8)).save(image_dir / f"{stem}.png")
            mask = np.zeros((8, 8), dtype=np.uint8)
            if scene % 2 == 0:
                mask[2:4, :] = 255
            Image.fromarray(mask).save(mask_dir / f"{stem}.png")


def _sample_root(tmp_path):
    root = tmp_path / "pilot"
    _make_city(root, "train", "AOI_2_Vegas")
    _make_city(root, "val", "AOI_4_Shanghai")
    _make_city(root, "test", "AOI_3_Paris")
    return root


def test_parent_scene_id_removes_only_chip_suffix():
    assert parent_scene_id("AOI_4_Shanghai_img1015_3") == "AOI_4_Shanghai_img1015"


def test_stratified_manifest_has_no_parent_scene_leakage(tmp_path):
    root = _sample_root(tmp_path)
    output = tmp_path / "manifest.json"
    manifest = build_split_manifest(root, output, mode="stratified", seed=17)

    scene_sets = {
        split: {sample["parent_scene"] for sample in samples}
        for split, samples in manifest["samples"].items()
    }
    assert scene_sets["train"].isdisjoint(scene_sets["val"])
    assert scene_sets["train"].isdisjoint(scene_sets["test"])
    assert scene_sets["val"].isdisjoint(scene_sets["test"])
    assert json.loads(output.read_text(encoding="utf-8")) == manifest


def test_stratified_manifest_represents_each_city_proportionally(tmp_path):
    manifest = build_split_manifest(_sample_root(tmp_path), tmp_path / "manifest.json", mode="stratified", seed=42)
    expected_scenes = {"train": 14, "val": 3, "test": 3}
    cities = {"AOI_2_Vegas", "AOI_4_Shanghai", "AOI_3_Paris"}

    for split, expected in expected_scenes.items():
        samples = manifest["samples"][split]
        assert {sample["city"] for sample in samples} == cities
        for city in cities:
            scenes = {sample["parent_scene"] for sample in samples if sample["city"] == city}
            assert len(scenes) == expected
            assert len([sample for sample in samples if sample["city"] == city]) == expected * 4


def test_city_holdout_manifest_preserves_original_city_assignment(tmp_path):
    manifest = build_split_manifest(_sample_root(tmp_path), tmp_path / "holdout.json", mode="city_holdout")
    expected = {"train": "AOI_2_Vegas", "val": "AOI_4_Shanghai", "test": "AOI_3_Paris"}
    for split, city in expected.items():
        assert {sample["city"] for sample in manifest["samples"][split]} == {city}
