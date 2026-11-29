import numpy as np
import torch

from app.ml.train import DiceBCELoss, foreground_crop, best_threshold
from app.ml.augmentations import get_val_transforms


def test_native_validation_preserves_dimensions():
    image = np.zeros((73, 91, 3), dtype=np.uint8)
    mask = np.zeros((73, 91), dtype=np.uint8)
    result = get_val_transforms(64, resize=False)(image=image, mask=mask)
    assert tuple(result['image'].shape) == (3, 73, 91)
    assert tuple(result['mask'].shape) == (73, 91)


def test_positive_crops_preserve_alignment_and_foreground():
    mask = np.zeros((300, 400), dtype=np.uint8)
    mask[149, 201] = 1
    image = np.repeat(mask[..., None], 3, axis=2)
    for _ in range(50):
        cropped, target = foreground_crop(image, mask, 64, probability=1)
        assert target.sum() == 1
        np.testing.assert_array_equal(cropped[..., 0], target)


def test_validation_resize_preserves_binary_labels():
    mask = np.zeros((31, 47), dtype=np.uint8)
    mask[:, 20:23] = 1
    result = get_val_transforms(64)(image=np.zeros((31, 47, 3), dtype=np.uint8), mask=mask)
    assert set(result['mask'].unique().tolist()) <= {0, 1}


def test_loss_is_finite_and_differentiable_for_empty_and_sparse_masks():
    logits = torch.zeros((2, 1, 16, 16), requires_grad=True)
    target = torch.zeros_like(logits)
    target[0, 0, 4, 4] = 1
    loss = DiceBCELoss()(logits, target)
    loss.backward()
    assert torch.isfinite(loss)
    assert torch.isfinite(logits.grad).all()
    assert torch.isfinite(DiceBCELoss()(logits.detach(), torch.zeros_like(target)))


def test_validation_probabilities_produce_correct_iou():
    logits = torch.tensor([[[[-8., 8.]]]])
    truth = torch.tensor([[[[0., 1.]]]])
    assert best_threshold(torch.sigmoid(logits), truth)[0] == 1.0
