import networkx as nx
import numpy as np
import pytest
import json

from app.simulation.evacuation import plan_evacuation
from app.simulation.traffic_impact import (
    compute_traffic_impact,
    install_od_matrix,
    parse_od_matrix,
    traffic_data_status,
)
from app.simulation import topography


def test_raster_coverage_keeps_negative_elevations_and_excludes_unknowns(tmp_path, monkeypatch):
    rasterio = pytest.importorskip("rasterio")
    from rasterio.transform import from_origin
    from rasterio.warp import transform

    path = tmp_path / "terrain.tif"
    with rasterio.open(path, "w", driver="GTiff", width=2, height=1, count=1,
                       dtype="int16", crs="EPSG:3857", transform=from_origin(0, 100, 100, 100), nodata=-999) as src:
        src.write(np.array([[-3, -999]], dtype=np.int16), 1)
    xs, ys = transform("EPSG:3857", "EPSG:4326", [50, 150, 250], [50] * 3)
    graph = nx.Graph()
    for i, (x, y) in enumerate(zip(xs, ys)):
        graph.add_node(i, x=x, y=y)
    monkeypatch.setattr(topography, "DEM_PATH", str(path))
    assert topography.get_elevation_bounds(graph) == (-3, -3)
    assert topography.flood_ablate(graph, 2000) == [0]
    graph = graph.subgraph([2]).copy()
    with pytest.raises(topography.DEMUnavailable, match="no valid"):
        topography.get_elevation_bounds(graph)


def test_demand_counts_and_capacity_survive_disconnection(tmp_path):
    graph = nx.path_graph(3)
    for n in graph:
        graph.nodes[n].update(x=float(n), y=0.0)
    nx.set_edge_attributes(graph, 60, "time_s")
    od = tmp_path / "trips.csv"
    od.write_text("origin_lat,origin_lon,dest_lat,dest_lon,daily_trips\n0,0,0,2,17\n0,0,0,4,3\n")
    assert compute_traffic_impact(graph, [1], od)["severed_daily_trips"] == 17
    graph.add_edge(0, 2, time_s=480)
    res = compute_traffic_impact(graph, [1], od)
    assert (res["delayed_daily_trips"], res["outside_daily_trips"], res["total_commuter_hours_lost"]) == (17, 3, 1.7)
    assigned = plan_evacuation(graph, {0: 17}, {2: 6}, 200)
    assert (assigned["assigned_people"], assigned["unassigned_people"]) == (6, 11)
    assert plan_evacuation(graph, {0: 17}, {2: 6}, 30)["assigned_people"] == 0


def test_od_matrix_parser_returns_auditable_summary(tmp_path):
    od = tmp_path / "trips.csv"
    od.write_text(
        "origin_lat,origin_lon,dest_lat,dest_lon,daily_trips,origin_zone,dest_zone\n"
        "12.95,77.60,12.96,77.61,120,A,B\n"
        "12.95,77.60,12.97,77.62,0,A,C\n",
        encoding="utf-8",
    )

    records, summary = parse_od_matrix(od)

    assert len(records) == 2
    assert summary == {"row_count": 2, "positive_od_pairs": 1, "total_daily_trips": 120}
    assert records[0]["origin_zone"] == "A"


@pytest.mark.parametrize(
    "body, message",
    [
        ("origin_lat,origin_lon,dest_lat,dest_lon\n12,77,13,78\n", "needs"),
        ("origin_lat,origin_lon,dest_lat,dest_lon,daily_trips\n91,77,13,78,2\n", "latitude"),
        ("origin_lat,origin_lon,dest_lat,dest_lon,daily_trips\n12,77,13,78,2.5\n", "whole number"),
        ("origin_lat,origin_lon,dest_lat,dest_lon,daily_trips\n12,77,13,78,-2\n", "non-negative"),
        ("origin_lat,origin_lon,dest_lat,dest_lon,daily_trips\n12,77,13,78,0\n", "positive"),
    ],
)
def test_od_matrix_parser_rejects_invalid_survey_rows(tmp_path, body, message):
    od = tmp_path / "trips.csv"
    od.write_text(body, encoding="utf-8")
    with pytest.raises(ValueError, match=message):
        parse_od_matrix(od)


def test_od_matrix_install_writes_validated_data_and_provenance(tmp_path):
    target = tmp_path / "od_matrix.csv"
    metadata = tmp_path / "od_matrix.metadata.json"
    payload = (
        b"origin_lat,origin_lon,dest_lat,dest_lon,daily_trips\n"
        b"12.95,77.60,12.96,77.61,120\n"
    )

    result = install_od_matrix(
        payload,
        target=target,
        metadata_path=metadata,
        source="Household travel survey",
        survey_year=2025,
        license_name="Research use",
        original_filename="survey.csv",
    )

    assert result["total_daily_trips"] == 120
    assert result["source"] == "Household travel survey"
    assert len(result["sha256"]) == 64
    status = traffic_data_status(target, metadata)
    assert status["available"] is True
    assert status["checksum_matches_metadata"] is True
    assert status["survey_year"] == 2025


def test_invalid_od_upload_does_not_replace_existing_data(tmp_path):
    target = tmp_path / "od_matrix.csv"
    metadata = tmp_path / "od_matrix.metadata.json"
    target.write_text("existing", encoding="utf-8")

    with pytest.raises(ValueError, match="needs"):
        install_od_matrix(
            b"wrong,columns\n1,2\n",
            target=target,
            metadata_path=metadata,
            source="Survey",
            survey_year=2025,
            original_filename="bad.csv",
        )

    assert target.read_text(encoding="utf-8") == "existing"


def test_detect_changes_uses_road_predictions(monkeypatch):
    pytest.importorskip("torch")
    from app.ml import change_detection

    monkeypatch.setattr(change_detection, "run_inference", lambda image: (image[:, :, 0] > 0, None))
    before = np.array([[[1, 1, 1], [0, 0, 0]]], dtype="uint8")
    after = before[:, ::-1, :].copy()
    result = change_detection.detect_road_damage(before, after)
    assert result["lost_road_pixels"] == result["gained_road_pixels"] == 1
    assert result["lost_fraction"] == 1.0
    with pytest.raises(ValueError, match="co-registered"):
        change_detection.detect_road_damage(before, after[:, :1])


def test_pair_metric_distinguishes_a_gap_from_an_intact_road():
    pytest.importorskip("torch")
    from scripts.evaluate_road_pilot import connectivity_check

    truth = np.zeros((4, 65), dtype=bool)
    truth[2] = True
    pairs, snapped, connected = connectivity_check(truth, truth, 42)
    assert pairs == snapped == connected == 100
    broken = truth.copy()
    broken[:, 32] = False
    assert connectivity_check(truth, broken, 42)[2] < connected
    assert connectivity_check(truth, np.zeros_like(truth), 42) == (100, 0, 0)


def test_condition_forecast_uses_inventory_and_rejects_empty(monkeypatch):
    from app.simulation import temporal_degradation as model

    monkeypatch.setattr(model, "_load_road_conditions", lambda: [])
    with pytest.raises(ValueError, match="record"):
        model.run_degradation_forecast(nx.Graph())
    row = {"zone": "A", "structural_health_index": 0.8, "degradation_rate_per_year": 0.02,
           "annual_maintenance_budget_inr": 10}
    monkeypatch.setattr(model, "_load_road_conditions", lambda: [row])
    result = model.run_degradation_forecast(nx.Graph(), years=3, monte_carlo_runs=4)
    assert result["zone_forecasts"][0]["avg_health_y0"] == 0.8
    assert result["zone_forecasts"][0]["avg_health_final"] == result["network_health_trajectory"][-1]


def test_flood_depth_is_relative_to_the_lowest_sampled_terrain(monkeypatch):
    from app.api import simulation

    graph = nx.path_graph(2)
    captured = {}

    class Provenance:
        inputs = []
        def require_available(self, _): pass
        def assume(self, _): pass
        def to_dict(self): return {}

    monkeypatch.setattr(simulation.GraphStore, "get_healed", lambda: graph)
    monkeypatch.setattr(simulation.GraphStore, "get_osm_fallback", lambda: None)
    monkeypatch.setattr(simulation, "measured", lambda _: Provenance())
    monkeypatch.setattr(simulation, "graph_input", lambda _: {})
    monkeypatch.setattr(simulation, "get_elevation_bounds", lambda _: (100.0, 130.0))
    monkeypatch.setattr(simulation, "initialize_elevations", lambda _: {0: 100.0, 1: 120.0})
    monkeypatch.setattr(simulation, "flood_ablate", lambda _, level: captured.setdefault("nodes", [0] if level == 105 else []))
    body = json.loads(simulation.simulate_flood(simulation.FloodRequest(water_depth_m=5)).body)
    assert body["water_depth_m"] == 5
    assert body["relative_depth_bounds"] == {"min": 0, "max": 30}
    assert captured["nodes"] == [0]


def test_segmentation_threshold_is_selected_on_validation_predictions():
    torch = pytest.importorskip("torch")
    from app.ml.train import best_threshold

    probabilities = torch.tensor([[[[0.1, 0.45, 0.75, 0.9]]]])
    masks = torch.tensor([[[[0.0, 0.0, 1.0, 1.0]]]])
    iou, threshold = best_threshold(probabilities, masks)
    assert iou == 1.0
    assert 0.4 <= threshold < 0.75


def test_road_pilot_download_retries_transient_disconnects(monkeypatch):
    import io
    from scripts import prepare_road_pilot

    calls = iter([OSError("connection dropped"), io.BytesIO(b"tile")])
    def open_once_then_succeed(*_args, **_kwargs):
        value = next(calls)
        if isinstance(value, Exception):
            raise value
        return value
    monkeypatch.setattr(prepare_road_pilot, "urlopen", open_once_then_succeed)
    monkeypatch.setattr(prepare_road_pilot.time, "sleep", lambda _: None)
    assert prepare_road_pilot.download("https://example.invalid/tile", 1) == b"tile"
