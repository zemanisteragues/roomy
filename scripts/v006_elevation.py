"""Bake the v006 Boston elevation grid from USGS 3DEP and the city shoreline."""

from __future__ import annotations

import gzip
import json
from urllib.parse import urlencode
from urllib.request import urlopen

import cv2
import numpy as np
from PIL import Image
from v005_campus import ORIGIN, ROOT, geographic

OUT = ROOT / "public/v006"
CACHE = ROOT / ".cache/v006"
SERVICE = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"


def heights(bounds):
    # Align raster cell centres with world vertices, including the four edges.
    x0, z0 = bounds["left"], bounds["top"]
    x1, z1 = bounds["right"], bounds["bottom"]
    w, h = (x1 - x0) // 4 + 1, (z1 - z0) // 4 + 1
    box = geographic(x0 - 2, z1 + 2) + geographic(x1 + 2, z0 - 2)
    params = {
        "bbox": ",".join(str(n) for n in box),
        "bboxSR": 4326,
        "imageSR": 4326,
        "size": f"{w},{h}",
        "format": "tiff",
        "pixelType": "F32",
        "interpolation": "RSP_BilinearInterpolation",
        "adjustAspectRatio": "false",
        "f": "image",
    }
    CACHE.mkdir(parents=True, exist_ok=True)
    source = CACHE / f"dem-{x0}-{z0}-{w}-{h}.tif"
    if not source.exists():
        with urlopen(SERVICE + "?" + urlencode(params), timeout=180) as response:
            pending = source.with_suffix(".tmp")
            pending.write_bytes(response.read())
        with Image.open(pending) as raster:
            raster.load()
        pending.replace(source)
    with Image.open(source) as raster:
        if (
            raster.mode != "F"
            or raster.size != (w, h)
            or not np.allclose(
                raster.tag_v2[33922][3:5], [box[0], box[3]], rtol=0, atol=1e-7
            )
        ):
            raise ValueError("Unexpected raster format or extent")
        dem = np.asarray(raster)
    if not np.isfinite(dem).all() or dem.min() < -50 or dem.max() > 150:
        raise ValueError("Check for no-data or invalid Boston heights")
    # Smooth small pits, underpasses and abrupt cuttings at a scale suitable for
    # a single driveable terrain surface. Keep the survey's metre scale.
    filtered = cv2.GaussianBlur(cv2.medianBlur(dem, 3), (0, 0), 1.6)
    # pyrUp preserves the location of every original sample on an even index.
    return cv2.pyrUp(filtered)[:-1, :-1]


def relief_map(data, terrain, mask, low):
    """A lightweight map overview. At street scale the client draws vector data."""
    slope_z, slope_x = np.gradient(terrain)
    shade = np.clip((slope_z + slope_x) * 54, -34, 18)
    tint = np.clip(terrain / 42, 0, 1)[:, :, None]
    rgb = (
        np.array([226, 230, 213]) * (1 - tint)
        + np.array([185, 205, 167]) * tint
        + shade[:, :, None]
    )
    atlas = np.clip(rgb, 0, 255).astype(np.uint8)
    atlas[mask == 0] = [144, 190, 209]

    def pixels(p):
        return np.rint((np.array(p) - low) / 2).astype(np.int32)

    for street in data["streets"]:
        cv2.polylines(
            atlas, [pixels(street["path"])], False, (250, 249, 242), 4, cv2.LINE_AA
        )
    for b in data["buildings"]:
        cv2.fillPoly(
            atlas,
            [pixels(b["path"])],
            (164, 178, 176) if b["height"] > 22 else (189, 198, 188),
        )
    Image.fromarray(atlas).resize((2040, 1980), Image.Resampling.LANCZOS).save(
        OUT / "atlas.webp", quality=89
    )


def bridge_decks(data, terrain, low):
    # Bare-earth elevation sees the water under a bridge. Blend in a raised
    # surface along crossing segments, keeping the banks at their higher grade.
    center = np.ones(terrain.shape, np.uint8)
    for s in data["streets"]:
        if s["id"] in data["bridges"]:
            pts = np.rint((np.asarray(s["path"]) - low) / 2).astype(np.int32)
            cv2.polylines(center, [pts], False, 0, 3)
    distance = cv2.distanceTransform(center, cv2.DIST_L2, 5)
    return np.maximum(terrain, 2.1 * np.clip(1 - (distance - 2) / 9, 0, 1)), distance


def bake():
    data = json.loads((OUT / "boston.json").read_text())
    assert data["origin"] == ORIGIN
    bounds = data["bounds"]
    terrain = heights(bounds)
    mask = np.zeros(terrain.shape, np.uint8)
    low = np.array([bounds["left"], bounds["top"]])
    rings = [
        np.rint((np.array(ring) - low) / 2).astype(np.int32) for ring in data["land"]
    ]
    cv2.fillPoly(mask, rings, 1)
    # Keep the waterfront and navigable terrain above the water plane.
    terrain, bridge_distance = bridge_decks(data, terrain, low)
    terrain = np.maximum(terrain, 0.55)
    shore = cv2.distanceTransform(mask, cv2.DIST_L2, 5)
    terrain = np.minimum(terrain, 0.42 + 0.78 * shore)
    # Sample the edge a little beyond the road so a coarse triangle spanning
    # a seawall cannot cut into the lane or the simulated bridge rail.
    deck = bridge_distance <= 2
    terrain[deck] = np.maximum(terrain[deck], 2.1)
    terrain[(mask == 0) & ~deck] = -1.5
    relief_map(data, terrain, mask, low)
    samples = np.rint(terrain * 100).astype("<i2")
    # Row deltas compress well across Boston's broad, flat lowlands.
    samples[:, 1:] = samples[:, 1:] - samples[:, :-1]
    output = OUT / "terrain.gz"
    encoded = gzip.compress(samples.tobytes(), compresslevel=6, mtime=0)
    pending = output.with_suffix(".tmp")
    pending.write_bytes(encoded)
    pending.replace(output)
    print(f"{terrain.shape} at 2 m, {terrain.max():.2f} m high, {len(encoded)} bytes")


if __name__ == "__main__":
    bake()
