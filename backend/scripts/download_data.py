#!/usr/bin/env python3
"""
Download and cache all required data for the Route Resilience demo.

Run this script BEFORE starting the backend server to pre-warm:
  1. OSM road graph for the Bengaluru AOI (via OSMnx)
  2. Hospital POIs (via Overpass API)

Usage:
    cd backend
    python scripts/download_data.py
"""
import asyncio
import logging
import os
from dotenv import load_dotenv
import sys
from pathlib import Path

logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s")
logger = logging.getLogger(__name__)

# Add parent to path so app imports work
sys.path.insert(0, str(Path(__file__).parent.parent))


load_dotenv(Path(__file__).resolve().parents[1] / ".env")


async def download_osm_graph():
    from app.graph_pipeline.graph_build import _load_osm_graph

    await _load_osm_graph()


async def download_hospitals():
    from app.integrations.overpass import fetch_facilities

    south = float(os.getenv("AOI_SOUTH", "12.92"))
    west  = float(os.getenv("AOI_WEST",  "77.57"))
    north = float(os.getenv("AOI_NORTH", "12.99"))
    east  = float(os.getenv("AOI_EAST",  "77.64"))

    logger.info("Fetching hospital POIs from Overpass …")
    for amenities in [["hospital", "clinic", "health_post"], ["fire_station", "police"]]:
        items = await fetch_facilities(south, west, north, east, amenities=amenities)
        logger.info("Cached %d facilities for %s", len(items), ", ".join(amenities))


async def main():
    os.makedirs("data/graphs",       exist_ok=True)
    os.makedirs("data/cache",        exist_ok=True)
    os.makedirs("data/checkpoints",  exist_ok=True)
    os.makedirs("data/rasters",      exist_ok=True)
    os.makedirs("data/masks",        exist_ok=True)

    await download_osm_graph()
    await download_hospitals()

    logger.info("\n✅ All data downloaded. You can now start the backend: uvicorn app.main:app --reload")


if __name__ == "__main__":
    asyncio.run(main())
