"""Prepare native SpaceNet crops from licensed local imagery and pixel-WKT labels."""
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from shapely import wkt

from app.ml.imagery import decode_rgb
from app.ml.splits import load_split_manifest


def crop_starts(length, size, overlap):
    if length < size:
        raise ValueError("Source scene smaller than crop; padding/resizing is intentionally disabled")
    step = max(1, round(size * (1 - overlap)))
    return sorted(set(range(0, length - size + 1, step)) | {length - size})


def raster_metadata(path):
    import rasterio
    with rasterio.open(path) as src:
        gsd = None
        if src.crs and src.crs.is_projected:
            factor = src.crs.linear_units_factor[1]
            gsd = [float(value * factor) for value in src.res]
        return {"gsd_m": gsd, "source_crs": str(src.crs) if src.crs else None,
                "source_transform": list(src.transform)[:6]}


def prepare_native(source_root, output_root, parent_manifest, size=256, overlap=.5, road_width=16):
    """Use an existing split manifest as immutable parent-scene assignment.

    Source layout is official SN3 city/PS-RGB and city/road_labels.csv layout;
    recursive discovery also accepts extracted official tarballs. No network IO.
    """
    if size < 2 or not 0 <= overlap < 1 or road_width < 1:
        raise ValueError("Invalid crop size, overlap, or road width")
    source_root, output_root = Path(source_root).resolve(), Path(output_root).resolve()
    if not source_root.is_dir():
        raise ValueError(f"Local original imagery directory missing: {source_root}")
    if output_root.exists() and any(output_root.iterdir()):
        raise ValueError("Output must be empty; existing preparation will not be overwritten")
    source = load_split_manifest(parent_manifest)
    owners = {}
    for split, records in source["samples"].items():
        for record in records:
            scene = record["parent_scene"]
            if scene in owners and owners[scene][0] != split:
                raise ValueError("Parent-scene leakage in supplied split manifest")
            owners[scene] = (split, record["city"])
    labels = {}
    for path in source_root.rglob("*road_labels.csv"):
        with path.open(encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                labels.setdefault(row["ImageId"], []).append(row["WKT_Pix"])
    # Preflight all parent files before producing any outputs.
    jobs = []
    for scene, (split, city) in sorted(owners.items()):
        image_id = scene.rsplit("_", 1)[-1]
        matches = list(source_root.rglob(f"*{city}*PS-RGB_{image_id}.tif"))
        if len(matches) != 1 or scene not in labels:
            raise ValueError(f"Need exactly one original RGB GeoTIFF and pixel-WKT labels for {scene}")
        jobs.append((scene, split, city, matches[0]))
    manifest = {"schema_version": 1, "split_mode": source["split_mode"],
                "seed": source["seed"], "data_root": str(output_root),
                "parent_manifest_sha256": hashlib.sha256(Path(parent_manifest).read_bytes()).hexdigest(),
                "preparation": {"mode": "native", "crop_size": size, "overlap": overlap,
                                "road_width_native_px": road_width},
                "samples": {split: [] for split in ("train", "val", "test")}}
    for scene, split, city, path in jobs:
        rgb = decode_rgb(path.read_bytes(), path.name)
        height, width = rgb.shape[:2]
        mask = Image.new("L", (width, height))
        draw = ImageDraw.Draw(mask)
        for value in labels[scene]:
            geometry = wkt.loads(value)
            if geometry.is_empty:
                continue
            lines = geometry.geoms if geometry.geom_type == "MultiLineString" else [geometry]
            for line in lines:
                draw.line(list(line.coords), fill=255, width=road_width)
        mask = np.asarray(mask)
        metadata = raster_metadata(path)
        source_sha = hashlib.sha256(path.read_bytes()).hexdigest()
        chip = 0
        for y in crop_starts(height, size, overlap):
            for x in crop_starts(width, size, overlap):
                stem = f"{scene}_{chip}"
                image_rel, mask_rel = f"{split}/images/{stem}.png", f"{split}/masks/{stem}.png"
                for relative, array in ((image_rel, rgb), (mask_rel, mask)):
                    dest = output_root / relative
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    Image.fromarray(array[y:y+size, x:x+size]).save(dest)
                manifest["samples"][split].append({
                    "stem": stem, "parent_scene": scene, "city": city, "chip": chip,
                    "image": image_rel, "mask": mask_rel, "has_roads": bool(mask[y:y+size, x:x+size].any()),
                    "dataset_id": "spacenet3", "target_type": "buffered_centerline",
                    "crop_x": x, "crop_y": y, "crop_width": size, "crop_height": size,
                    "scene_width": width, "scene_height": height,
                    "source_sha256": source_sha, "source_image": str(path),
                    "road_width_native_px": road_width, "input_scale": 1.0, **metadata})
                chip += 1
    output_root.mkdir(parents=True, exist_ok=True)
    (output_root / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest
