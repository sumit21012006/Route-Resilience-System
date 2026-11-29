"""From backend: python -m scripts.prepare_road_pilot. SpaceNet 3, CC BY-SA 4.0."""
import argparse
import csv
import io
import random
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

from PIL import Image, ImageDraw
from shapely import wkt

from app.ml.imagery import decode_rgb


ROOT = Path("data/spacenet_roads/pilot")
BASE = "https://spacenet-dataset.s3.amazonaws.com/spacenet/SN3_roads/train"


def download(url, timeout, attempts=5):
    """Retry transient CDN disconnects; completed chips make reruns resumable."""
    for attempt in range(attempts):
        try:
            with urlopen(url, timeout=timeout) as stream:
                return stream.read()
        except OSError:
            if attempt == attempts - 1:
                raise
            time.sleep(2 ** attempt)


def prepare(split, city, count, workers):
    prefix = f"SN3_roads_train_{city}"
    labels = defaultdict(list)
    label_text = download(f"{BASE}/{city}/{prefix}_road_labels.csv", 60).decode("utf-8-sig")
    for row in csv.DictReader(io.StringIO(label_text)):
        labels[row["ImageId"]].append(row["WKT_Pix"])
    paths = [ROOT / split / name for name in ("images", "masks")]
    for path in paths:
        path.mkdir(parents=True, exist_ok=True)

    def chip(tile):
        stem = tile.rsplit("_", 1)[-1]
        url = f"{BASE}/{city}/PS-RGB/{prefix}_PS-RGB_{stem}.tif"
        outputs = [path / f"{tile}_{i}.png" for path in paths for i in range(4)]
        if all(path.is_file() for path in outputs):
            return
        image = Image.fromarray(decode_rgb(download(url, 120), url))
        mask = Image.new("L", image.size)
        draw = ImageDraw.Draw(mask)
        for line in labels[tile]:
            geometry = wkt.loads(line)
            if not geometry.is_empty:
                draw.line(list(geometry.coords), fill=255, width=16)
        w, h = image.size
        for i in range(4):
            x, y = i % 2 * (w // 2), i // 2 * (h // 2)
            box = (x, y, x + w // 2, y + h // 2)
            for path, source, method in zip(paths, (image, mask), (Image.Resampling.BILINEAR, Image.Resampling.NEAREST)):
                source.crop(box).resize((256, 256), method).save(path / f"{tile}_{i}.png")

    ids = random.Random(42).sample(sorted(labels), count)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        list(pool.map(chip, ids))
    print(f"{split}: {city}, {count} parent tiles, {4 * count} chips", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Prepare native crops from local SpaceNet originals; explicit legacy download mode available")
    parser.add_argument("--mode", choices=["native", "legacy-download"], default="native")
    parser.add_argument("--source-root", help="Local original SpaceNet RGB GeoTIFFs and road_labels.csv")
    parser.add_argument("--parent-manifest", default="data/spacenet_roads/pilot/split_manifest_stratified_seed42.json")
    parser.add_argument("--crop-size", type=int, default=256)
    parser.add_argument("--overlap", type=float, default=.5)
    parser.add_argument("--road-width", type=int, default=16)
    parser.add_argument("--root", default=str(ROOT))
    parser.add_argument("--train-tiles", type=int, default=16)
    parser.add_argument("--val-tiles", type=int, default=4)
    parser.add_argument("--test-tiles", type=int, default=4)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    if args.mode == "native":
        if not args.source_root:
            parser.error("Native preparation requires --source-root with original local GeoTIFFs; no automatic download")
        from app.ml.native_data import prepare_native
        output = args.root if args.root != str(ROOT) else "data/spacenet_roads/native"
        manifest = prepare_native(args.source_root, output, args.parent_manifest,
                                  args.crop_size, args.overlap, args.road_width)
        print({split: len(records) for split, records in manifest["samples"].items()})
    else:
        ROOT = Path(args.root)
        for spec in [("train", "AOI_2_Vegas", args.train_tiles), ("val", "AOI_4_Shanghai", args.val_tiles), ("test", "AOI_3_Paris", args.test_tiles)]:
            prepare(*spec, args.workers)
