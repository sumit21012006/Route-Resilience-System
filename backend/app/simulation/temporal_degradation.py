"""
Temporal Degradation Forecaster
Runs Monte Carlo simulations to project network health decay over 10 years
based on road age, maintenance budgets, and traffic load from road_conditions.csv.
"""
import csv
import logging
import math
import os
import random
from typing import Dict, List, Any

import networkx as nx

logger = logging.getLogger(__name__)
DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data")

_BUDGET_SCENARIOS = {
    "optimistic":  1.30,   # 30% budget increase YoY
    "baseline":    1.00,   # static budget
    "austerity":   0.70,   # 30% budget cut
}


def _load_road_conditions() -> List[Dict]:
    path = os.path.join(DATA_DIR, "infrastructure", "road_conditions.csv")
    if not os.path.exists(path):
        return []
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def _simulate_segment(row: Dict, years: int, budget_multiplier: float, rng: random.Random) -> List[float]:
    """Simulate health trajectory for a single road segment over `years`."""
    health = float(row["structural_health_index"])
    degrad = float(row["degradation_rate_per_year"])
    budget = float(row["annual_maintenance_budget_inr"]) * budget_multiplier
    if not (0 <= health <= 1 and math.isfinite(degrad) and degrad >= 0 and math.isfinite(budget) and budget >= 0):
        raise ValueError("Invalid road health, degradation rate or maintenance budget")

    trajectory = []
    for _ in range(years):
        # Maintenance effectiveness based on budget (log scale)
        maint_effect = min(0.06, math.log1p(budget / 2_000_000) * 0.008)
        # Stochastic shock (flood, heavy traffic surge, earthquake)
        shock = rng.gauss(0, 0.015)
        health = max(0.0, min(1.0, health - degrad * rng.uniform(0.8, 1.2) + maint_effect + shock))
        trajectory.append(round(health, 4))
    return trajectory


def run_degradation_forecast(
    G: nx.Graph,
    years: int = 10,
    monte_carlo_runs: int = 50,
    budget_scenario: str = "baseline",
) -> Dict[str, Any]:
    """
    Projects network health and expected node failure rates over `years` years.
    
    Returns:
        forecast_years: list of year labels
        network_health_trajectory: mean network health per year (0-1)
        confidence_band_low / high: 10th/90th percentile across MC runs
        annual_failure_probability: fraction of segments expected to hit critical threshold
        budget_scenario: which scenario was run
        zone_forecasts: per-zone degradation summary
        total_reinvestment_needed_inr: unavailable without rehabilitation cost evidence
    """
    roads = _load_road_conditions()
    budget_mult = _BUDGET_SCENARIOS.get(budget_scenario, 1.0)

    if not roads:
        raise ValueError("Supply at least one road-condition record")

    import numpy as np

    runs = []
    failures = np.zeros(years)
    final_health = np.zeros(len(roads))
    for run_idx in range(monte_carlo_runs):
        rng = random.Random(run_idx * 7 + 13)
        paths = np.array([_simulate_segment(row, years, budget_mult, rng) for row in roads])
        runs.append(paths.mean(axis=0))
        failures += (paths < 0.3).mean(axis=0)
        final_health += paths[:, -1]
    final_health /= monte_carlo_runs
    zones = {}
    for row, final in zip(roads, final_health):
        zones.setdefault(row["zone"], []).append((float(row["structural_health_index"]), final))
    summaries = []
    for name, values in zones.items():
        start, end = np.mean(values, axis=0)
        summaries.append({"zone": name, "avg_health_y0": round(start, 4),
                          "avg_health_final": round(end, 4), "final_year": years})
    return {
        "forecast_years": list(range(1, years + 1)),
        "network_health_trajectory": np.mean(runs, axis=0).round(4).tolist(),
        "confidence_band_low": np.percentile(runs, 10, axis=0).round(4).tolist(),
        "confidence_band_high": np.percentile(runs, 90, axis=0).round(4).tolist(),
        "annual_failure_probability": (failures / monte_carlo_runs).round(4).tolist(),
        "budget_scenario": budget_scenario, "zone_forecasts": summaries,
        "critical_segments_count": int((final_health < 0.4).sum()),
        "total_reinvestment_needed_inr": None, "monte_carlo_runs": monte_carlo_runs,
    }
