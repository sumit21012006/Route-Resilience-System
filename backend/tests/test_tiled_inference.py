import numpy as np
import pytest
import torch

from app.ml.tiling import tiled_probability
from app.ml import inference
from app.ml.explain import tiled_gradcam


class Pointwise(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.largest_batch = 0

    def forward(self, batch):
        self.largest_batch = max(self.largest_batch, len(batch))
        return batch[:, :1] * 8 - 4


@pytest.mark.parametrize("shape", [(37, 59), (7, 9), (1, 1), (16, 16)])
def test_shape_small_images_determinism_and_bounded_batches(shape):
    image = torch.rand(3, *shape)
    model = Pointwise().eval()
    first = tiled_probability(model, image, 16, batch_size=3)
    second = tiled_probability(model, image, 16, batch_size=3)
    assert first.shape == (1, *shape)
    assert torch.equal(first, second)
    assert model.largest_batch <= 3
    assert torch.allclose(first, (image[:1] * 8 - 4).sigmoid(), atol=2e-7)


def test_road_crossing_seams_is_preserved_with_flip_tta():
    image = torch.zeros(3, 47, 71)
    image[:, 22:25, :] = 1
    probability = tiled_probability(Pointwise(), image, 16, flip_tta=True)
    assert torch.equal(probability > .5, image[:1].bool())


def test_web_path_keeps_resolution_and_checkpoint_threshold(monkeypatch):
    model = Pointwise().eval()
    model.tile_size, model.threshold = 16, .99
    monkeypatch.setattr(inference, "_get_model", lambda: model)
    mask, probability = inference.run_inference(np.full((23, 41, 3), 128, dtype=np.uint8))
    assert mask.shape == probability.shape == (23, 41)
    assert mask.dtype == np.uint8
    np.testing.assert_array_equal(mask, probability > model.threshold)


def test_tiled_gradcam_keeps_full_resolution_and_is_deterministic():
    class Explainable(torch.nn.Module):
        def __init__(self):
            super().__init__()
            self.head = torch.nn.Conv2d(3, 1, 1, bias=False)
            torch.nn.init.constant_(self.head.weight, 1.0)
            self.tile_size, self.threshold = 16, 0.5

        def forward(self, batch):
            return self.head(batch)

    image = np.full((23, 41, 3), 220, dtype=np.uint8)
    model = Explainable().eval()
    first = tiled_gradcam(model, image, overlap=.5)
    second = tiled_gradcam(model, image, overlap=.5)
    assert first.shape == image.shape[:2]
    np.testing.assert_allclose(first, second)
