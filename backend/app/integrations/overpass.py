"""
Overpass API integration: fetch hospital and emergency service POIs
within a bounding box.
"""
import json
import logging
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from app.provenance import data_path
from typing import List, Dict

import httpx
from fastapi import HTTPException

logger = logging.getLogger(__name__)

OVERPASS_URL = os.getenv("OVERPASS_URL", "https://overpass-api.de/api/interpreter")
CACHE_DIR = Path(data_path("cache"))


async def fetch_facilities(
    south: float, west: float, north: float, east: float,
    use_cache: bool = True,
    amenities: List[str] = ["hospital", "clinic", "health_post", "pharmacy", "ambulance_station"]
) -> List[Dict]:
    """
    Fetch facility POIs from Overpass API for the given bounding box.
    Results are cached to disk to avoid repeated API calls during demo.

    Returns:
        List of dicts: { "name": str, "lat": float, "lon": float, "osm_id": str, "amenity": str }
    """
    amenity_hash = "_".join(sorted(amenities))
    cache_key = f"facilities_{south:.4f}_{west:.4f}_{north:.4f}_{east:.4f}_{amenity_hash}.json"
    cache_path = CACHE_DIR / cache_key

    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    if use_cache and cache_path.exists():
        logger.info(f"Loading hospitals from cache: {cache_path}")
        try:
            return json.loads(cache_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            logger.warning("Facility cache unreadable, fetching a fresh copy")

    query_nodes = "".join([f'node["amenity"="{am}"]({south},{west},{north},{east});\n      ' for am in amenities])
    query_ways = "".join([f'way["amenity"="{am}"]({south},{west},{north},{east});\n      ' for am in amenities])
    
    query = f"""
    [out:json][timeout:30];
    (
      {query_nodes}
      {query_ways}
    );
    out center;
    """

    logger.info(f"Fetching {len(amenities)} amenities from Overpass API for bbox ({south},{west},{north},{east})")

    headers = {
        "User-Agent": "RouteResilience/1.0 (course project)"
    }

    try:
        async with httpx.AsyncClient(timeout=35) as client:
            response = await client.post(OVERPASS_URL, data={"data": query}, headers=headers)
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.error(f"Overpass API error: {exc}")
        raise HTTPException(
            status_code=503,
            detail={"error": "facility_service_unavailable",
                    "message": "Hospital and emergency-service data could not be downloaded from OpenStreetMap. Try this layer again later; road-network analysis is still available."},
        ) from exc

    hospitals = []
    for element in data.get("elements", []):
        if element["type"] == "node":
            lat, lon = element["lat"], element["lon"]
        elif "center" in element:
            lat, lon = element["center"]["lat"], element["center"]["lon"]
        else:
            continue

        hospitals.append({
            "name": element.get("tags", {}).get("name", "Unnamed facility"),
            "lat": lat,
            "lon": lon,
            "osm_id": str(element.get("id", "")),
            "amenity": element.get("tags", {}).get("amenity", "hospital"),
        })

    logger.info(f"Found {len(hospitals)} facilities via Overpass")

    # Cache the result
    with NamedTemporaryFile(mode="w", dir=CACHE_DIR, encoding="utf-8", delete=False) as tmp:
        json.dump(hospitals, tmp)
    os.replace(tmp.name, cache_path)
    return hospitals

async def fetch_hospitals(south: float, west: float, north: float, east: float, use_cache: bool = True) -> List[Dict]:
    """Legacy wrapper for backward compatibility."""
    return await fetch_facilities(south, west, north, east, use_cache, ["hospital", "clinic", "health_post"])
