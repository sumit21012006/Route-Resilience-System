"""Reference-mask metrics on stitched scenes; path score is NOT official APLS."""
import numpy as np
import networkx as nx
from scipy.spatial import cKDTree
from skimage.morphology import skeletonize


def cldice(prediction, truth):
    prediction, truth = np.asarray(prediction, bool), np.asarray(truth, bool)
    if not prediction.any() or not truth.any():
        return float(not prediction.any() and not truth.any())
    sp, st = skeletonize(prediction), skeletonize(truth)
    precision = float(truth[sp].mean())
    recall = float(prediction[st].mean())
    return 2 * precision * recall / (precision + recall) if precision + recall else 0.0


def skeleton_graph(mask):
    """Eight-neighbour pixel graph, Euclidean pixel lengths, including cycles."""
    points = [tuple(point) for point in np.argwhere(skeletonize(np.asarray(mask, bool)))]
    graph = nx.Graph()
    graph.add_nodes_from(points)
    for y, x in points:
        for dy, dx in ((0, 1), (1, -1), (1, 0), (1, 1)):
            neighbor = (y + dy, x + dx)
            if neighbor in graph:
                graph.add_edge((y, x), neighbor, weight=float(np.hypot(dy, dx)))
    return graph


def _direction(reference, proposal, rng, max_paths, snap_radius, min_length):
    nodes = list(reference)
    target = list(proposal)
    if len(nodes) < 2:
        return [], 0
    tree = cKDTree(target) if target else None
    errors, seen, missing = [], set(), 0
    for _ in range(max_paths * 40):
        a, b = rng.choice(len(nodes), 2, replace=False)
        pair = tuple(sorted((int(a), int(b))))
        if pair in seen:
            continue
        seen.add(pair)
        source, destination = nodes[a], nodes[b]
        try:
            distance = nx.shortest_path_length(reference, source, destination, weight="weight")
        except nx.NetworkXNoPath:
            continue
        if distance < min_length:
            continue
        error = 1.0
        if tree is not None:
            distances, indices = tree.query([source, destination])
            if np.max(distances) <= snap_radius:
                try:
                    predicted = nx.shortest_path_length(proposal, target[indices[0]], target[indices[1]], weight="weight")
                    error = min(1.0, abs(predicted - distance) / distance)
                except nx.NetworkXNoPath:
                    missing += 1
            else:
                missing += 1
        else:
            missing += 1
        errors.append(error)
        if len(errors) >= max_paths:
            break
    return errors, missing


def path_similarity(prediction, truth, seed=42, max_paths=100, snap_radius=3, min_length=32):
    """Approximation: symmetric sampled shortest-path error, nearest-node snapping.

    Unlike reference APLS, no edge control-point insertion, simplification or
    geospatial units are used. Sample counts include failed/disconnected matches.
    """
    if max_paths < 1 or snap_radius < 0 or min_length <= 0:
        raise ValueError("Invalid path-sampling settings")
    predicted, reference = skeleton_graph(prediction), skeleton_graph(truth)
    rng = np.random.default_rng(seed)
    forward, forward_missing = _direction(reference, predicted, rng, max_paths, snap_radius, min_length)
    reverse, reverse_missing = _direction(predicted, reference, rng, max_paths, snap_radius, min_length)
    scores = [1 - float(np.mean(errors)) for errors in (forward, reverse) if errors]
    score = None
    if len(scores) == 2:
        score = 2 * scores[0] * scores[1] / sum(scores) if sum(scores) else 0.0
    elif scores:
        score = 0.0
    return {"metric": "skeleton_shortest_path_similarity_approximation", "score": score,
            "reference_paths": len(forward), "proposal_paths": len(reverse),
            "unmatched_paths": forward_missing + reverse_missing,
            "seed": seed, "snap_radius_px": snap_radius, "min_length_px": min_length}


def water_metrics(probability, water_mask=None, threshold=.5):
    if water_mask is None:
        return {"water_mean_road_probability": None, "water_false_positive_rate": None,
                "water_pixels": 0, "status": "water labels unavailable"}
    valid_water = np.asarray(water_mask) == 1
    count = int(valid_water.sum())
    return {"water_mean_road_probability": float(probability[valid_water].mean()) if count else None,
            "water_false_positive_rate": float((probability[valid_water] > threshold).mean()) if count else None,
            "water_pixels": count, "status": "measured" if count else "no labelled water pixels"}


def stitch_quadrants(records, load):
    """Reassemble the existing four-quadrant pilot; reject incomplete parents.

    This restores adjacency at the prepared scale, NOT the native scene detail
    discarded during preparation. Never stitch unrelated image IDs together.
    """
    by_chip = {int(record["chip"]): record for record in records}
    if len(records) != 4 or set(by_chip) != {0, 1, 2, 3}:
        raise ValueError("A complete parent scene requires exactly chips 0,1,2,3")
    if len({record["parent_scene"] for record in records}) != 1:
        raise ValueError("Cannot stitch unrelated parent scenes")
    tiles = [load(by_chip[index]) for index in range(4)]
    if any(tile.shape != tiles[0].shape for tile in tiles):
        raise ValueError("Quadrant sizes differ")
    return np.concatenate([np.concatenate(tiles[:2], axis=1), np.concatenate(tiles[2:], axis=1)], axis=0)


def stitch_native(records, load):
    """Reassemble coordinate-labelled overlapping native crops without resizing."""
    if not records or len({record["parent_scene"] for record in records}) != 1:
        raise ValueError("Expected crops from one parent scene")
    height, width = records[0]["scene_height"], records[0]["scene_width"]
    first = load(records[0])
    scene = np.zeros((height, width, *first.shape[2:]), dtype=first.dtype)
    covered = np.zeros((height, width), bool)
    for record in records:
        if (record["scene_height"], record["scene_width"]) != (height, width):
            raise ValueError("Inconsistent source scene dimensions")
        tile = load(record)
        x, y, w, h = (record[key] for key in ("crop_x", "crop_y", "crop_width", "crop_height"))
        if x < 0 or y < 0 or x+w > width or y+h > height or tile.shape[:2] != (h, w):
            raise ValueError("Invalid native crop coordinates")
        region, seen = scene[y:y+h, x:x+w], covered[y:y+h, x:x+w]
        if seen.any() and not np.array_equal(region[seen], tile[seen]):
            raise ValueError("Overlapping crops disagree; check source provenance")
        region[:] = tile
        seen[:] = True
    if not covered.all():
        raise ValueError("Native crops do not cover the entire scene")
    return scene
