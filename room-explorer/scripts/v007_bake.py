"""Bake with overlapping USGS subrequests so a timeout only retries one tile."""

import gzip
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from time import sleep
from urllib.error import URLError

import numpy as np
import v006_elevation as terrain
import v007_atlas

CACHE = terrain.ROOT / ".cache/v007"
OUT = terrain.ROOT / "public/v007"
original = terrain.heights


def mosaic(bounds):
    x0, z0, x1, z1 = [bounds[k] for k in ("left", "top", "right", "bottom")]
    result = np.zeros(((z1 - z0) // 2 + 1, (x1 - x0) // 2 + 1), np.float32)
    span, border = 3000, 64

    def fetch(pos):
        x, z, size, right, bottom = pos
        width, depth = min(right, x + size), min(bottom, z + size)
        limits = {
            "left": x - border,
            "top": z - border,
            "right": width + border,
            "bottom": depth + border,
        }
        # A partially cached subdivision can already have grandchildren.
        # Keep the original tile partition across offline rebuilds.
        names = list(CACHE.glob(f"dem-{x - border}-{z - border}-*-*.tif"))
        cols = (width - x + 2 * border) // 4 + 1
        rows = (depth - z + 2 * border) // 4 + 1
        subdivided = names and not any(
            t.name.endswith(f"-{cols}-{rows}.tif") for t in names
        )
        for attempt in range(2):
            try:
                if subdivided:
                    raise OSError("Cached subtiles")
                values = original(limits)
                break
            except (OSError, ValueError, URLError, TimeoutError):
                if subdivided or attempt == 1:
                    if size <= 376:
                        raise
                    half = round(size / 8) * 4
                    print("Subdivide", pos, flush=True)
                    for a in range(x, width, half):
                        for b in range(z, depth, half):
                            fetch((a, b, half, width, depth))
                    return
                sleep(2**attempt)
        i, k, m = (x - x0) // 2, (z - z0) // 2, border // 2
        # A shared vertex belongs to the tile on its east/south side.
        # No two workers write the same sample, even after subdivision.
        h = (depth - z) // 2 + int(depth == z1)
        w = (width - x) // 2 + int(width == x1)
        result[k : k + h, i : i + w] = values[m : m + h, m : m + w]
        print("USGS", x, z, flush=True)

    with ThreadPoolExecutor(max_workers=5) as pool:
        list(
            pool.map(
                fetch,
                [
                    (x, z, span, x1, z1)
                    for x in range(x0, x1, span)
                    for z in range(z0, z1, span)
                ],
            )
        )
    return result


def build():
    terrain.CACHE = terrain.OUT = CACHE
    terrain.heights = mosaic
    terrain.bake()
    OUT.mkdir(exist_ok=True)
    v007_atlas.build(CACHE / "boston.json")
    raw = (CACHE / "boston.json").read_bytes()
    files = {
        "city.gz": gzip.compress(raw, compresslevel=6, mtime=0),
        "terrain.gz": (CACHE / "terrain.gz").read_bytes(),
        "relief.webp": (CACHE / "atlas.webp").read_bytes(),
        "ponds.json": (CACHE / "ponds.json").read_bytes(),
    }
    version = hashlib.sha256((OUT / "atlas.webp").read_bytes())
    for name, data in files.items():
        version.update(data)
        (OUT / name).write_bytes(data)
    (OUT / "revision.json").write_text(json.dumps(version.hexdigest()[:16]) + "\n")


if __name__ == "__main__":
    build()
