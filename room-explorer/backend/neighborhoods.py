"""Index the Boston snapshot once and generate optional detail around the camera."""

import gzip
import itertools
import json
import math
import zlib
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
from threading import Lock

from fastapi import APIRouter, HTTPException, Response

ROOT = Path(__file__).resolve().parents[1] / "public"
SPAN = 192
lock = Lock()
router = APIRouter(prefix="/v007")


def tile(x, z):
    return math.floor(x / SPAN), math.floor(z / SPAN)


@lru_cache(maxsize=1)
def _load():
    archive = ROOT / "v007/city.gz"
    data = json.loads(
        gzip.decompress(archive.read_bytes())
        if archive.exists()
        else (ROOT / "v006/boston.json").read_bytes()
    )
    tiles = defaultdict(list)
    ids = set()
    # Keep only the small amount of geometry needed by the detail pass.
    for b in data["buildings"]:
        ids.add(b["id"])
        path = b["path"]
        x = round(sum(p[0] for p in path) / len(path), 2)
        z = round(sum(p[1] for p in path) / len(path), 2)
        radius = max(math.dist((x, z), p) for p in path)
        if radius < 4:
            continue
        tiles[tile(x, z)].append((b["id"], x, z, round(radius, 1), b["height"]))
    for s in data["streets"]:
        if any(
            word in s["name"].lower()
            for word in ("ramp", "interstate", "alley", "tunnel")
        ):
            continue
        path = s["path"]
        for (x, z), (u, v) in itertools.pairwise(path):
            size = math.hypot(u - x, v - z)
            if size < 21:
                continue
            yaw = round(math.atan2(z - v, u - x), 4)
            for i in range(11, int(size) - 6, 42):
                a = round(x + (u - x) * i / size, 2)
                c = round(z + (v - z) * i / size, 2)
                tiles[tile(a, c)].append((None, a, c, yaw, 0))
    return data["bounds"], ids, tiles


def index():
    with lock:
        return _load()


@lru_cache(maxsize=160)
def build(i, k):
    bounds, _, cells = index()
    if (
        i * SPAN > bounds["right"]
        or k * SPAN > bounds["bottom"]
        or (i + 1) * SPAN < bounds["left"]
        or (k + 1) * SPAN < bounds["top"]
    ):
        raise HTTPException(404, "Outside the Boston survey.")
    details = []
    for name, x, z, r, h in cells.get((i, k), ()):
        seed = zlib.crc32(f"{x}/{z}".encode())
        if name:
            # Belt courses on taller blocks, ironwork on older brick streets.
            style = "fire" if x < -2250 and z < -3050 else "rail"
            if h >= 11 and r >= 6 and seed % 3:
                details.append([style, name, 2 + seed % 3])
            if h >= 8 and r >= 8 and seed % 2:
                details.append(["roof", x, z, h, name])
            if seed % 5 == 0 and r > 7:
                details.append(["canopy", name, seed % 4])
        else:
            details.append(["drain" if seed % 3 else "cover", x, z, r])
    return json.dumps(details, separators=(",", ":")).encode()


@router.get("/tiles/{i}/{k}")
def details(i: int, k: int):
    return Response(
        build(i, k),
        media_type="application/json",
        headers={"Cache-Control": "private, max-age=604800"},
    )
