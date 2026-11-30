"""
Multi-Scenario Simulation
Evaluates multiple disaster scenarios and compares their impacts.
"""
import logging
from typing import List, Dict, Any

import networkx as nx
from app.simulation.ablation import ablate_nodes
from app.simulation.resilience import compute_resilience_index
from app.graph_pipeline.metrics import compute_graph_metrics

logger = logging.getLogger(__name__)

def run_multi_scenario(G: nx.Graph, scenarios: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Run multiple ablation scenarios and return a list of comparative metrics.
    """
    results = []
    node_map = {str(n): n for n in G.nodes()}
    baseline_avg_path = None
    evaluated = []

    for s in scenarios:
        target_nodes = {node_map[nid] for nid in s["ablated_node_ids"]}
        perturbed = ablate_nodes(G, target_nodes) if target_nodes else G
        # Topological size/components only (mean travel time comes from resilience_index).
        metrics = compute_graph_metrics(perturbed, fast=True)
        ri_res = compute_resilience_index(G, perturbed) if target_nodes else None
        if ri_res is not None and baseline_avg_path is None:
            baseline_avg_path = ri_res.get("baseline_avg_path")
        evaluated.append((s, target_nodes, metrics, ri_res))

    if baseline_avg_path is None and any(not target for _, target, _, _ in evaluated):
        baseline_avg_path = compute_resilience_index(G, G).get("baseline_avg_path")

    for s, target_nodes, metrics, ri_res in evaluated:
        results.append({
            "name": s["name"],
            "description": s["description"],
            "ablated_count": len(target_nodes),
            "ri": ri_res["resilience_index"] if ri_res else 1.0,
            "lcc_fraction": metrics["largest_component_size"] / max(1, len(G)),
            "components": metrics["num_components"],
            "avg_path_length": ri_res["perturbed_avg_path"] if ri_res else baseline_avg_path,
            "unreachable_fraction": ri_res["unreachable_fraction"] if ri_res else 0.0,
            "reachable_path_inflation": ri_res["reachable_path_inflation"] if ri_res else 1.0,
        })
    return results
