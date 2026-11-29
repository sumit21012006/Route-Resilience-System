import sys
import types

import pytest
import torch

from app.ml.model import build_model


class _FakeSegFormer(torch.nn.Module):
    called_with = None

    def __init__(self):
        super().__init__()
        self.encoder_weight = torch.nn.Parameter(torch.full((2, 2), 0.375))

    @classmethod
    def from_pretrained(cls, source, **kwargs):
        cls.called_with = (source, kwargs)
        return cls()

    def forward(self, pixel_values):
        output = types.SimpleNamespace()
        output.logits = pixel_values[:, :1, ::4, ::4]
        return output


def test_segformer_uses_pretrained_loader_and_preserves_loaded_backbone(monkeypatch):
    fake_module = types.SimpleNamespace(SegformerForSemanticSegmentation=_FakeSegFormer)
    monkeypatch.setitem(sys.modules, "transformers", fake_module)
    model = build_model("segformer", encoder="mit-b2", weights="imagenet", num_classes=1)

    source, kwargs = _FakeSegFormer.called_with
    assert source == "nvidia/mit-b2"
    assert kwargs["num_labels"] == 1
    assert torch.all(model.model.encoder_weight == 0.375)
    assert model.pretrained_source == "nvidia/mit-b2"


def test_segformer_fails_loudly_when_pretrained_loading_fails(monkeypatch):
    class Broken:
        @classmethod
        def from_pretrained(cls, *_args, **_kwargs):
            raise OSError("offline")

    monkeypatch.setitem(sys.modules, "transformers", types.SimpleNamespace(SegformerForSemanticSegmentation=Broken))
    with pytest.raises(RuntimeError, match="pretrained SegFormer weights"):
        build_model("segformer", encoder="mit-b2", weights="imagenet")
