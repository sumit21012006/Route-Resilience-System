import numpy as np
import pytest
from app.ml.scene_metrics import cldice, path_similarity, stitch_quadrants, water_metrics


def test_cldice_empty_perfect_and_missed_roads():
    empty = np.zeros((64, 64), bool)
    road = empty.copy()
    road[30, 2:62] = True
    assert cldice(empty, empty) == 1
    assert cldice(road, road) == 1
    assert cldice(empty, road) == 0


def test_path_similarity_detects_broken_connection_and_counts_paths():
    road = np.zeros((64, 128), bool)
    road[32, 2:126] = True
    perfect = path_similarity(road, road, max_paths=30)
    assert perfect["score"] == 1
    assert perfect["reference_paths"] == 30
    broken = road.copy()
    broken[:, 63:66] = False
    result = path_similarity(broken, road, max_paths=30)
    assert result["score"] < 1
    assert result["unmatched_paths"] > 0
    assert result == path_similarity(broken, road, max_paths=30)
    assert path_similarity(road * 0, road * 0)["score"] is None


def test_stitch_placement_and_missing_quadrants():
    records = [{"chip": i, "parent_scene": "scene"} for i in range(4)]
    result = stitch_quadrants(records, lambda record: np.full((2, 2), record["chip"]))
    np.testing.assert_array_equal(result, [[0,0,1,1],[0,0,1,1],[2,2,3,3],[2,2,3,3]])
    with pytest.raises(ValueError):
        stitch_quadrants(records[:3], lambda record: None)


def test_water_unknown_is_not_zero_and_ignore_pixels_are_excluded():
    assert water_metrics(np.ones((2, 2)))["water_false_positive_rate"] is None
    result = water_metrics(np.array([[.9, .1], [.9, .9]]), np.array([[1, 1], [255, 0]]))
    assert result["water_false_positive_rate"] == .5
    assert result["water_mean_road_probability"] == .5
