"""Refresh v005's local Back Bay extract from two City of Boston GIS layers."""

from __future__ import annotations

import json
import math
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from time import sleep
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "lib/v005/map.json"
BOUNDS = {"left": -1100, "top": -440, "right": 910, "bottom": 430}
STREETS = "https://gisportal.boston.gov/arcgis/rest/services/Infrastructure/OpenData/MapServer/8"
BUILDINGS = "https://gisportal.boston.gov/arcgis/rest/services/Assessing/DOIT_buildings/MapServer/2"
# Same origin and orientation as scripts/back_bay.py. Distances are in metres.
OLD_MAP = json.loads((ROOT / "lib/v002/back-bay.json").read_text())
ORIGIN = {key: OLD_MAP[key] for key in ("lat", "lon", "tilt")}
S = math.sin(math.radians(ORIGIN["tilt"]))
C = math.cos(math.radians(ORIGIN["tilt"]))
EAST = 111320 * math.cos(math.radians(ORIGIN["lat"]))
NORTH = 111132


def geographic(x, z):
    return [ORIGIN["lon"] + (x * C + z * S) / EAST, ORIGIN["lat"] + (x * S - z * C) / NORTH]


def local(point):
    east = (point[0] - ORIGIN["lon"]) * EAST
    north = (point[1] - ORIGIN["lat"]) * NORTH
    return [round(C * east + S * north, 2), round(S * east - C * north, 2)]


def get(layer, **query):
    url = f"{layer}/query?{urlencode(query)}"
    for attempt in range(3):
        try:
            with urlopen(url, timeout=30) as response:
                result = json.load(response)
            break
        except (URLError, TimeoutError):
            if attempt == 2:
                raise
            sleep(2 ** attempt)
    if "error" in result or result.get("exceededTransferLimit"):
        raise RuntimeError(f"Incomplete city response for {layer}: {result.get('error', 'limit')}")
    return result


def features(layer, fields, *, bounds=BOUNDS, project=geographic):
    # A single spatial query can silently stop after the first few features.
    # Ask for IDs first and verify each compact batch of geometry against them.
    x0, x1 = bounds["left"], bounds["right"]
    z0, z1 = bounds["top"], bounds["bottom"]
    ring = [project(x, z) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))]
    ids = get(
        layer,
        where="1=1",
        inSR=4326,
        geometryType="esriGeometryPolygon",
        geometry=json.dumps({"rings": [ring + [ring[0]]]}, separators=(",", ":")),
        spatialRel="esriSpatialRelIntersects",
        f="json",
        returnIdsOnly="true",
    )["objectIds"]
    if not ids:
        raise RuntimeError(f"Missing objects for {layer}")
    ids.sort()

    def fetch(batch):
        rows = get(
            layer,
            objectIds=",".join(map(str, batch)),
            outFields=fields,
            outSR=4326,
            f="geojson",
        )["features"]
        if sorted(row["id"] for row in rows) != batch:
            raise RuntimeError(f"Incomplete geometry batch for {layer}")
        return sorted(rows, key=lambda row: row["id"])

    # Limit concurrent requests and consume in order for deterministic output.
    batches = (ids[start : start + 125] for start in range(0, len(ids), 125))
    with ThreadPoolExecutor(max_workers=3) as pool:
        for batch in pool.map(fetch, batches):
            yield from batch


def path(points, convert=local):
    result = []
    for point in points:
        p = convert(point)
        if not result or p != result[-1]:
            result.append(p)
    return result


def back_bay_address(raw):
    address = raw.title().removesuffix(" Av") + " Ave" if raw.endswith(" AV") else raw.title()
    return address if re.fullmatch(r"\d+[A-Za-z]? [A-Za-z ]+ (?:St|Ave)", address) else ""


def buildings(*, convert=local, label=back_bay_address, **region):
    for item in features(BUILDINGS, "objectid,part_address,iel_type,elevation_ground_level", **region):
        props = item["properties"]
        if props["iel_type"] != "BLDG":
            continue
        geom = item["geometry"]
        if geom["type"] != "Polygon":
            raise ValueError(f"Unexpected building geometry for {item['id']}")
        points = path(geom["coordinates"][0], convert)
        if len(points) < 4 or points[0] != points[-1]:
            raise ValueError(f"Invalid building boundary for {item['id']}")
        raw = (props["part_address"] or "").split(",")[0].strip()
        yield {
            "id": f"b{item['id']}",
            "address": label(raw),
            "height": round(max(0, props["elevation_ground_level"] or 0) * 0.3048, 2),
            "path": points[:-1],
        }


def streets(*, convert=local, **region):
    for item in features(STREETS, "OBJECTID,ST_NAME,ST_TYPE,SUF_DIR,ONEWAY", **region):
        props = item["properties"]
        name = props["ST_NAME"]
        if not name or props["ST_TYPE"] == "TPKE":
            continue
        geom = item["geometry"]
        if geom["type"] != "LineString":
            raise ValueError(f"Unexpected street geometry for {item['id']}")
        suffix = (props["ST_TYPE"] or "").title()
        cardinal = {"E": "East", "W": "West", "N": "North", "S": "South"}.get(props["SUF_DIR"])
        label = " ".join(token for token in (name, suffix, cardinal) if token)
        yield {
            "id": f"s{item['id']}",
            "name": label,
            "direction": props["ONEWAY"] or "",
            "path": path(geom["coordinates"], convert),
        }


def generate():
    result = {"origin": ORIGIN, "bounds": BOUNDS, "streets": list(streets()), "buildings": list(buildings())}
    DEST.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(result, separators=(",", ":"), allow_nan=False)
    pending = DEST.with_suffix(".tmp")
    pending.write_text(content + "\n")
    pending.replace(DEST)
    print(f"Wrote {len(result['buildings'])} footprints and {len(result['streets'])} street segments")


if __name__ == "__main__":
    generate()
