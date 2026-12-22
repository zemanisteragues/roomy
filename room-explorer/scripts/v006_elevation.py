"""Bake the v006 Boston elevation grid from USGS 3DEP and the city shoreline."""

from __future__ import annotations

import gzip
import hashlib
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
    return cv2.pyrUp(limit_grades(np.maximum(filtered, 0.65)))[:-1, :-1]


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


def limit_grades(terrain):
    """Fit the 4 m survey to a single surface without deep cuts or tall spikes."""
    # Propagate the steepest permitted rise from each high and low sample.
    # Midway between the two envelopes, isolated pits are filled and ridges
    # rounded. Existing moderate grades keep their original heights.
    rise = 4 * 0.17
    lo, hi = terrain.copy(), terrain.copy()
    for _ in range(int(np.ceil(np.ptp(terrain) / rise))):
        cv2.erode(lo, None, lo)
        cv2.dilate(hi, None, hi)
        np.minimum(lo + rise, terrain, out=lo)
        np.maximum(hi - rise, terrain, out=hi)
    return (lo + hi) * 0.5


def blur(field, metres):
    return cv2.GaussianBlur(field, (0, 0), metres / 2)


def distance(mask):
    return cv2.distanceTransform(mask, cv2.DIST_L2, 5) * 2


def fade(values, start, end):
    t = np.clip((values - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def profile(lines, heights, radius):
    # Normalized convolution extends a smooth centreline grade across both
    # lanes. Junctions and parallel spans share a surface, independent of
    # which road was imported first. Samples outside the corridor are unused.
    weights = lines.astype(np.float32) / 255
    return blur(weights * heights, radius) / np.maximum(blur(weights, radius), 1e-5)


def road_grades(data, terrain, low, coast):
    roads = np.zeros(terrain.shape, np.uint8)
    spans = np.zeros_like(roads)
    bridges = set(data["bridges"])
    for s in data["streets"]:
        # Retain subpixel coordinates to avoid snapping diagonal streets
        # alternately to the left and right of a 2 m terrain sample.
        pts = np.rint((np.array(s["path"]) - low) * 128).astype(np.int32)
        cv2.polylines(roads, [pts], False, 255, 1, cv2.LINE_AA, 8)
        if s["id"] in bridges:
            cv2.polylines(spans, [pts], False, 255, 1, cv2.LINE_AA, 8)

    # The survey measures water beneath bridges. Infer the ramp heights
    # from inland samples, falling back to a 2.1 m deck over open water.
    weight = fade(coast, 1, 17) * fade(terrain, 0.6, 2)
    banks = (blur(terrain * weight, 20) + 0.08 * 2.1) / (blur(weight, 20) + 0.08)
    deck = profile(spans, np.maximum(banks, 2.1), 13)
    span_distance = blur(distance((spans < 75).astype(np.uint8)), 1)

    # Ease the connecting streets onto the deck, then blend the shoulders
    # back into the hills. Heights are shared by rendering and collisions.
    grade = np.maximum(blur(terrain, 7), 0.78)
    grade += fade(span_distance, 37, 8) * (deck - grade)
    road = profile(roads, grade, 10)
    lateral = blur(distance((roads < 75).astype(np.uint8)), 2)
    surface = blur(road + fade(lateral, 6, 28) * (terrain - road), 3.7)
    surface += fade(span_distance, 26, 9) * (deck - surface)

    # Taper the bank continuously through water level. Keep enough width for
    # the whole road, railings and their supporting terrain triangles. The
    # outer shoulder is short over water and gentler where it meets land.
    bed = np.maximum(-1.5, 0.22 + 0.275 * coast)
    shoulder = fade(lateral, 7.5, 11.5 + np.clip(coast, 0, 14))
    return surface + shoulder * np.minimum(0, bed - surface)


def grade_city(data, terrain, low, mask, rings):
    # The land extract uses clockwise outer rings and counterclockwise holes.
    # Keep elevated inland ponds at their local water level. Treating them as
    # ocean carves a crater up to 39 m deep in otherwise gentle hills.
    sea_mask = mask.copy()
    ponds = []
    for index, ring in enumerate(rings):
        if cv2.contourArea(ring, oriented=True) <= 0:
            continue
        rim = float(terrain[ring[:, 1], ring[:, 0]].min())
        if rim > 5:
            cv2.fillPoly(sea_mask, [ring], 1)
            ponds.append({"ring": index, "level": round(rim - 0.2, 2)})
    coast = blur(distance(sea_mask) - distance(1 - sea_mask), 2.4)
    surface = road_grades(data, terrain, low, coast)
    for pond in ponds:
        x, z, w, h = cv2.boundingRect(rings[pond["ring"]])
        area = surface[z : z + h, x : x + w]
        water = 1 - mask[z : z + h, x : x + w]
        area += (pond["level"] - 0.4 - area) * blur(water.astype(np.float32), 1.65)
    (OUT / "ponds.json").write_text(json.dumps(ponds) + "\n")
    return surface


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
    terrain = grade_city(data, terrain, low, mask, rings)
    relief_map(data, terrain, mask, low)
    samples = np.rint(terrain * 100).astype("<i2")
    # Row deltas compress well across Boston's broad, flat lowlands.
    samples[:, 1:] = samples[:, 1:] - samples[:, :-1]
    output = OUT / "terrain.gz"
    encoded = gzip.compress(samples.tobytes(), compresslevel=6, mtime=0)
    pending = output.with_suffix(".tmp")
    pending.write_bytes(encoded)
    pending.replace(output)
    # Keep street geometry, deck heights and the overview on one revision.
    version = hashlib.sha256()
    for asset in ("boston.json", "terrain.gz", "atlas.webp", "ponds.json"):
        version.update((OUT / asset).read_bytes())
    (OUT / "revision.json").write_text(json.dumps(version.hexdigest()[:16]) + "\n")
    print(f"{terrain.shape} at 2 m, {terrain.max():.2f} m high, {len(encoded)} bytes")


if __name__ == "__main__":
    bake()
