import pytest

torch = pytest.importorskip("torch")
from app.ml.model import load_checkpoint, ModelUnavailable


def test_missing_checkpoint_never_returns_random_model(tmp_path):
    with pytest.raises(ModelUnavailable, match="missing"):
        load_checkpoint(torch.nn.Linear(2, 1), str(tmp_path / "absent.pth"))


def test_checkpoint_loads_matching_weights_and_rejects_incompatible(tmp_path):
    original = torch.nn.Linear(2, 1)
    path = tmp_path / "trained.pth"
    torch.save({"model_state_dict": original.state_dict()}, path)
    loaded = load_checkpoint(torch.nn.Linear(2, 1), str(path))
    assert torch.equal(loaded.weight, original.weight)
    with pytest.raises(ModelUnavailable, match="Cannot load"):
        load_checkpoint(torch.nn.Linear(3, 1), str(path))
