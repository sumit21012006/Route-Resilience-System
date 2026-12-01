import json

import pytest
import torch

from app.ml import train as trainer


def test_finetune_loads_weights_and_skips_test(tmp_path, monkeypatch):
    initial = torch.nn.Conv2d(3, 1, 1)
    checkpoint = tmp_path / "initial.pth"
    torch.save({"model_state_dict": initial.state_dict(), "variant": "unet",
                "encoder": "resnet34", "tile_size": 8, "epoch": 11}, checkpoint)
    model = torch.nn.Conv2d(3, 1, 1)
    monkeypatch.setattr(trainer, "build_model", lambda *a, **k: model)
    batch = (torch.zeros(1, 3, 8, 8), torch.ones(1, 1, 8, 8))
    monkeypatch.setattr(trainer, "prepare_datasets", lambda a: ({key: [batch] for key in ("train", "val", "test")}, "fixed.json"))
    monkeypatch.setattr(trainer, "_loader", lambda *a, **k: [batch])
    calls = []
    def evaluate(model, loader, args, threshold=None):
        calls.append(threshold)
        return {"road_present_mean_iou": .5, "road_present_micro_iou": .5,
                "global_dice": .6, "global_precision": .5, "global_recall": .8,
                "empty_tile_fpr": 0, "threshold": .5}, [], [], []
    monkeypatch.setattr(trainer, "evaluate", evaluate)
    args = trainer.build_parser().parse_args([
        "--cpu", "--epochs", "1", "--tile-size", "8", "--diagnostic-images", "0",
        "--init-checkpoint", str(checkpoint), "--checkpoint", str(tmp_path / "best.pth"), "--skip-test"])
    result = trainer.train(args)
    assert len(calls) == 1 and result["test"] is None
    assert result["initial_checkpoint"] == str(checkpoint)
    assert json.loads((tmp_path / "best.history.json").read_text())[0]["epoch"] == 1


def test_finetune_rejects_wrong_architecture(tmp_path, monkeypatch):
    checkpoint = tmp_path / "wrong.pth"
    torch.save({"model_state_dict": {}, "variant": "segformer"}, checkpoint)
    monkeypatch.setattr(trainer, "build_model", lambda *a, **k: torch.nn.Conv2d(3, 1, 1))
    monkeypatch.setattr(trainer, "prepare_datasets", lambda a: ({key: [1] for key in ("train", "val", "test")}, None))
    monkeypatch.setattr(trainer, "_loader", lambda *a, **k: [1])
    args = trainer.build_parser().parse_args(["--cpu", "--init-checkpoint", str(checkpoint)])
    with pytest.raises(ValueError, match="variant differs"):
        trainer.train(args)
