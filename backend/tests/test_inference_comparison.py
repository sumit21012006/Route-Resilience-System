from argparse import Namespace
import json

import numpy as np
from PIL import Image

from scripts import compare_road_inference as comparison
from test_tiled_inference import Pointwise


def test_comparison_writes_four_scale_runs_and_preserves_existing_report(tmp_path, monkeypatch):
    model = Pointwise().eval()
    model.tile_size, model.threshold = 16, .5
    monkeypatch.setattr(comparison.inference, "_get_model", lambda: model)
    monkeypatch.setattr(comparison.inference, "DEVICE", "cpu")
    image = tmp_path / "input.png"
    Image.fromarray(np.zeros((23, 31, 3), dtype=np.uint8)).save(image)
    checkpoint = tmp_path / "checkpoint"
    checkpoint.write_bytes(b"synthetic test fixture")
    monkeypatch.setattr(comparison.inference, "CHECKPOINT", str(checkpoint))
    args = Namespace(image=str(image), output=str(tmp_path / "result"), overlap=.5,
                     batch_size=2, flip_tta=False, repeats=1)
    comparison.compare(args)
    result = json.loads((tmp_path / "result" / "summary.json").read_text())
    assert len(result["runs"]) == 4
    assert result["accuracy_metrics"] is None
    assert Image.open(tmp_path / "result" / "comparison.png").size == (62, 126)
    assert np.load(tmp_path / "result" / "tiled_2x_probability.npy").shape == (23, 31)
