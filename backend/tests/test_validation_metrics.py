import pytest
import torch

from app.ml.validation import compute_segmentation_metrics, predict_probability


def test_metrics_cover_road_and_empty_tile_edge_cases():
    probabilities = [
        torch.tensor([[[0.9, 0.8], [0.1, 0.1]]]),
        torch.tensor([[[0.9, 0.1], [0.1, 0.1]]]),
        torch.zeros((1, 2, 2)),
    ]
    masks = [
        torch.tensor([[[1, 1], [0, 0]]]),
        torch.zeros((1, 2, 2)),
        torch.zeros((1, 2, 2)),
    ]
    metrics = compute_segmentation_metrics(probabilities, masks, threshold=0.5)

    assert metrics["road_present_mean_iou"] == 1.0
    assert metrics["road_present_micro_iou"] == 1.0
    assert metrics["empty_tile_fpr"] == 0.5
    assert metrics["mean_false_positive_pixels_empty"] == 0.5
    assert metrics["global_precision"] == pytest.approx(2 / 3)
    assert metrics["global_recall"] == 1.0
    assert metrics["global_dice"] == pytest.approx(0.8)
    assert metrics["road_present_mean_precision"] == 1.0
    assert metrics["road_present_mean_recall"] == 1.0
    assert metrics["road_present_mean_dice"] == 1.0


def test_metrics_define_all_empty_and_all_positive_cases():
    empty = compute_segmentation_metrics([torch.zeros((1, 2, 2))], [torch.zeros((1, 2, 2))], 0.5)
    assert empty["empty_tile_fpr"] == 0.0
    assert empty["global_precision"] == 1.0
    assert empty["global_recall"] == 1.0
    assert empty["global_dice"] == 1.0
    assert empty["road_present_tiles"] == 0

    positive = compute_segmentation_metrics([torch.ones((1, 2, 2))], [torch.ones((1, 2, 2))], 0.5)
    assert positive["road_present_mean_iou"] == 1.0
    assert positive["global_precision"] == 1.0
    assert positive["global_recall"] == 1.0
    assert positive["global_dice"] == 1.0


class _IdentityLogitModel(torch.nn.Module):
    def forward(self, value):
        return value[:, :1]


def test_tta_inverts_each_geometric_transform_before_averaging():
    image = torch.tensor([[[1.0, -1.0], [0.0, 2.0]]] * 3)
    model = _IdentityLogitModel()
    plain = predict_probability(model, image, patch_size=2, overlap=0.5, tta=False)
    augmented = predict_probability(model, image, patch_size=2, overlap=0.5, tta=True)
    assert torch.allclose(plain, augmented)
