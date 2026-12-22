"""Refresh v004's local Back Bay extract from two City of Boston GIS layers."""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "lib/v004/map.json"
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
    with urlopen(f"{layer}/query?{urlencode(query)}", timeout=30) as response:
        result = json.load(response)
    if "error" in result or result.get("exceededTransferLimit"):
        raise RuntimeError(f"Incomplete city response for {layer}: {result.get('error', 'limit')}")
    return result


def features(layer, fields):
    # A single spatial query can silently stop after the first few features.
    # Ask for IDs first and verify each compact batch of geometry against them.
    ring = [geographic(x, z) for x, z in ((-410, -260), (410, -260), (410, 210), (-410, 210))]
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
    for start in range(0, len(ids), 125):
        batch = ids[start : start + 125]
        rows = get(
            layer,
            objectIds=",".join(map(str, batch)),
            outFields=fields,
            outSR=4326,
            f="geojson",
        )["features"]
        if sorted(row["id"] for row in rows) != batch:
            raise RuntimeError(f"Incomplete geometry batch for {layer}")
        yield from sorted(rows, key=lambda row: row["id"])


def path(points):
    result = []
    for point in points:
        p = local(point)
        if not result or p != result[-1]:
            result.append(p)
    return result


def buildings():
    for item in features(BUILDINGS, "objectid,part_address,iel_type,elevation_ground_level"):
        props = item["properties"]
        if props["iel_type"] != "BLDG":
            continue
        geom = item["geometry"]
        if geom["type"] != "Polygon":
            raise ValueError(f"Unexpected building geometry for {item['id']}")
        points = path(geom["coordinates"][0])
        if len(points) < 4 or points[0] != points[-1]:
            raise ValueError(f"Invalid building boundary for {item['id']}")
        raw = (props["part_address"] or "").split(",")[0].strip()
        address = raw.title().removesuffix(" Av") + " Ave" if raw.endswith(" AV") else raw.title()
        if not re.fullmatch(r"\d+[A-Za-z]? [A-Za-z ]+ (?:St|Ave)", address):
            address = ""
        yield {
            "id": f"b{item['id']}",
            "address": address,
            "height": round(max(0, props["elevation_ground_level"] or 0) * 0.3048, 2),
            "path": points[:-1],
        }


def streets():
    for item in features(STREETS, "OBJECTID,ST_NAME,ST_TYPE,ONEWAY"):
        props = item["properties"]
        name = props["ST_NAME"]
        if not name or props["ST_TYPE"] == "TPKE":
            continue
        geom = item["geometry"]
        if geom["type"] != "LineString":
            raise ValueError(f"Unexpected street geometry for {item['id']}")
        suffix = (props["ST_TYPE"] or "").title()
        yield {
            "id": f"s{item['id']}",
            "name": f"{name} {suffix}".strip(),
            "direction": props["ONEWAY"] or "",
            "path": path(geom["coordinates"]),
        }


def generate():
    result = {"origin": ORIGIN, "streets": list(streets()), "buildings": list(buildings())}
    DEST.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(result, separators=(",", ":"), allow_nan=False)
    DEST.write_text(content + "\n")
    print(f"Wrote {len(result['buildings'])} footprints and {len(result['streets'])} street segments")


if __name__ == "__main__":
    generate()
