import asyncio
import json

import pytest
from fastapi import HTTPException

from app.api import accessibility, simulation
from app.graph_pipeline.graph_build import GraphStore


def test_closure_rejects_unknown_junctions(path_graph):
    GraphStore.set_healed(path_graph)
    with pytest.raises(HTTPException) as exc:
        simulation.ablate(simulation.AblateRequest(node_ids=["1", "missing"]))
    assert exc.value.status_code == 400
    assert "missing" in exc.value.detail


def test_routing_rejects_unknown_closures(path_graph):
    GraphStore.set_healed(path_graph)
    with pytest.raises(HTTPException) as exc:
        simulation.route(simulation.RouteRequest(
            source_node="0", target_node="5", ablated_node_ids=["missing"]))
    assert exc.value.status_code == 400


def test_hospital_closure_accepts_whitespace_and_removed_hospital(path_graph, monkeypatch):
    GraphStore.set_healed(path_graph)

    async def facilities(**kwargs):
        return [{"lat": path_graph.nodes[0]["y"], "lon": path_graph.nodes[0]["x"]}]

    monkeypatch.setattr(accessibility, "fetch_facilities", facilities)
    response = asyncio.run(accessibility.hospital_accessibility(
        south=12.92, west=77.57, north=12.99, east=77.64,
        ablated_node_ids=" 0, 1 ",
    ))
    result = json.loads(response.body)
    assert result["perturbed"] == {}
    assert len(result["unreachable_delta"]) == 6


def test_missing_equity_data_does_not_call_overpass(path_graph, monkeypatch):
    from app import provenance
    GraphStore.set_healed(path_graph)
    monkeypatch.setattr(provenance.os.path, "exists", lambda _: False)

    async def unexpected(**kwargs):
        pytest.fail("Missing population data should fail before the network request")

    monkeypatch.setattr(accessibility, "fetch_facilities", unexpected)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(accessibility.equity_analysis())
    assert exc.value.status_code == 503


def test_facility_outage_is_reported_without_demo_locations(monkeypatch):
    import httpx
    from app.integrations import overpass

    async def fail(*args, **kwargs):
        raise httpx.ConnectError("offline")

    monkeypatch.setattr(httpx.AsyncClient, "post", fail)
    with pytest.raises(HTTPException) as exc:
        asyncio.run(overpass.fetch_facilities(1, 2, 3, 4, use_cache=False))
    assert exc.value.status_code == 503
    assert exc.value.detail["error"] == "facility_service_unavailable"
