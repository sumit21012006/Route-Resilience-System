import json
import numpy as np
import pytest
import rasterio
from rasterio.transform import from_origin
from PIL import Image

from app.ml.native_data import prepare_native
from app.ml.scene_metrics import stitch_native
from app.ml.train import RoadDataset, build_parser, prepare_datasets


def test_native_pixels_labels_gsd_and_parent_split_are_preserved(tmp_path):
    raw = tmp_path / "raw"
    raw.mkdir()
    parents = {"train": "AOI_2_Vegas_img1", "val": "AOI_3_Paris_img2", "test": "AOI_4_Shanghai_img3"}
    manifest = {"schema_version": 1, "split_mode": "stratified", "seed": 42, "data_root": "unused", "samples": {}}
    rgb = np.random.default_rng(42).integers(0, 256, (300, 320, 3), dtype=np.uint8)
    for split, parent in parents.items():
        city = parent.rsplit("_", 1)[0]
        manifest["samples"][split] = [{"parent_scene": parent, "city": city}]
        with rasterio.open(raw / f"SN3_roads_train_{city}_PS-RGB_{parent.rsplit('_',1)[1]}.tif",
                           "w", driver="GTiff", height=300, width=320, count=3, dtype="uint8",
                           crs="EPSG:32643", transform=from_origin(500000, 2000000, .5, .5)) as dst:
            dst.write(rgb.transpose(2, 0, 1))
        (raw / f"{city}_road_labels.csv").write_text(f'ImageId,WKT_Pix\n{parent},"LINESTRING (0 150, 319 150)"\n')
    assignment = tmp_path / "parents.json"
    assignment.write_text(json.dumps(manifest))
    output = tmp_path / "native"
    result = prepare_native(raw, output, assignment)
    for split, records in result["samples"].items():
        assert len(records) == 4
        assert {r["parent_scene"] for r in records} == {parents[split]}
        assert records[0]["gsd_m"] == [.5, .5]
        assert records[0]["dataset_id"] == "spacenet3"
        assert records[0]["target_type"] == "buffered_centerline"
        def load_rgb(record):
            return np.asarray(Image.open(output / record["image"]))
        np.testing.assert_array_equal(stitch_native(records, load_rgb), rgb)
        mask = np.asarray(Image.open(output / records[0]["mask"]))
        assert mask[150, 40] == 255
        assert set(np.unique(mask)) == {0, 255}
    args = build_parser().parse_args(["--split-mode", "stratified", "--split-manifest", str(output / "manifest.json")])
    datasets, _ = prepare_datasets(args)
    assert datasets["train"][0][0].shape == (3, 256, 256)
    # Copying the native folder across OSes must not follow its original absolute root.
    saved_path = output / "manifest.json"
    portable = json.loads(saved_path.read_text())
    portable["data_root"] = "Z:/nonexistent/windows/source"
    saved_path.write_text(json.dumps(portable))
    args.seed = 7
    datasets, _ = prepare_datasets(args)
    assert datasets["train"][0][0].shape == (3, 256, 256)
    assert json.loads(saved_path.read_text())["seed"] == 42
    with pytest.raises(ValueError, match="overwritten"):
        prepare_native(raw, output, assignment)


def test_missing_originals_do_not_create_fake_native_dataset(tmp_path):
    with pytest.raises(ValueError, match="missing"):
        prepare_native(tmp_path / "absent", tmp_path / "output", "unused")
    assert not (tmp_path / "output").exists()


def test_mixed_label_semantics_are_rejected(tmp_path):
    records = [{"stem": str(i), "image": "unused.png", "mask": "unused.png", "target_type": kind}
               for i, kind in enumerate(["buffered_centerline", "road_surface"])]
    with pytest.raises(ValueError, match="harmonization"):
        RoadDataset(records=records, data_root=tmp_path)
