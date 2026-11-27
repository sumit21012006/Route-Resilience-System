"""Transport assignment on a scenario network using supplied demand and capacity."""
import math
import networkx as nx


def plan_evacuation(graph, origins, shelters, horizon_s):
    flow_graph = nx.DiGraph()
    source, sink = "source", "sink"
    flow_graph.add_nodes_from([source, sink])
    for shelter, capacity in shelters.items():
        flow_graph.add_edge(("shelter", shelter), sink, capacity=capacity, weight=0)
    travel = {}
    for origin, count in origins.items():
        flow_graph.add_edge(source, ("origin", origin), capacity=count, weight=0)
        if origin not in graph:
            continue
        distances = nx.single_source_dijkstra_path_length(graph, origin, weight="time_s", cutoff=horizon_s)
        for shelter in shelters.keys() & distances.keys():
            seconds = distances[shelter]
            travel[origin, shelter] = seconds
            flow_graph.add_edge(("origin", origin), ("shelter", shelter), capacity=count, weight=math.ceil(seconds))
    flows = nx.max_flow_min_cost(flow_graph, source, sink)
    assignments = []
    for (origin, shelter), seconds in sorted(travel.items()):
        count = flows["origin", origin]["shelter", shelter]
        if count:
            assignments.append({"origin": str(origin), "shelter": str(shelter), "people": count, "travel_time_s": seconds})
    assigned = sum(a["people"] for a in assignments)
    return {"assignments": assignments, "assigned_people": assigned, "unassigned_people": sum(origins.values()) - assigned}
