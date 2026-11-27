"""From backend: python -m scripts.prepare_road_pilot. SpaceNet 3, CC BY-SA 4.0."""
import argparse
import csv
import io
import random
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

from PIL import Image, ImageDraw
from shapely import wkt

from app.ml.imagery import decode_rgb


ROOT = Path("data/spacenet_roads/pilot")
BASE = "https://spacenet-dataset.s3.amazonaws.com/spacenet/SN3_roads/train"


def prepare(split, city, count, workers):
    prefix = f"SN3_roads_train_{city}"
    with urlopen(f"{BASE}/{city}/{prefix}_road_labels.csv", timeout=60) as stream:
        labels = defaultdict(list)
        for row in csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig")):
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
        with urlopen(url, timeout=120) as stream:
            image = Image.fromarray(decode_rgb(stream.read(), url))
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
    parser = argparse.ArgumentParser(description="Download a geographically separated SpaceNet road split")
    parser.add_argument("--root", default=str(ROOT))
    parser.add_argument("--train-tiles", type=int, default=16)
    parser.add_argument("--val-tiles", type=int, default=4)
    parser.add_argument("--test-tiles", type=int, default=4)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    ROOT = Path(args.root)
    for spec in [("train", "AOI_2_Vegas", args.train_tiles), ("val", "AOI_4_Shanghai", args.val_tiles), ("test", "AOI_3_Paris", args.test_tiles)]:
        prepare(*spec, args.workers)
