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
    
    # Map string IDs back to graph node keys
    node_map = {str(n): n for n in G.nodes()}
    
    for s in scenarios:
        target_nodes = {node_map[nid] for nid in s["ablated_node_ids"]}
        perturbed = ablate_nodes(G, target_nodes) if target_nodes else G
        metrics = compute_graph_metrics(perturbed)
        ri = compute_resilience_index(G, perturbed)["resilience_index"] if target_nodes else 1.0
        results.append({
            "name": s["name"], "description": s["description"], "ablated_count": len(target_nodes),
            "ri": ri, "lcc_fraction": metrics["largest_component_size"] / max(1, len(G)),
            "avg_path_length": metrics["avg_shortest_path_length"],
        })
    return results
