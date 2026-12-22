"""Refresh Columbia Point from City of Boston GIS, preserving the actual curved roads."""

from __future__ import annotations

import json
import math

from v005_campus_updates import UPDATES
from v005_map import NORTH, ROOT, buildings, features, path, streets

DEST = ROOT / "lib/v005/campus.json"
LAND = "https://gisportal.boston.gov/arcgis/rest/services/Basemaps/basemap_IPS/MapServer/22"
ORIGIN = {"lat": 42.314, "lon": -71.0385, "tilt": 0}
BOUNDS = {"left": -1700, "right": 1000, "top": -900, "bottom": 950}
EAST = 111320 * math.cos(math.radians(ORIGIN["lat"]))

# The survey predates the campus quad. Exclude the old podium, Science
# Center, the court, two service structures at the new Columbia Point
# junction, and two tiny parts entirely outside the mapped land.
EXCLUDED = {129267, 129208, 125718, 129207, 103494, 103491, 90651, 90694, *range(126985, 126997)}

# Approximate local access geometry from the same schematic as UPDATES.
# These lanes are missing from the municipal street centerlines.
ACCESS = [
    {
        "id": "umb-columbia-point",
        "name": "Columbia Point",
        "direction": "",
        "path": [
            [263, -124.17],
            [294, -156],
            [321, -181],
            [344, -200],
            [352, -204],
            [371, -196],
            [392, -170],
            [406, -143],
            [419, -106],
            [424, -67],
            [422, -30],
            [412.89, 2.98],
        ],
    },
    {
        "id": "umb-campus-center",
        "name": "Campus Center Drive",
        "direction": "",
        "path": [
            [263, -124.17],
            [165, -42],
            [107, 28],
            [105, 34],
            [106, 40],
            [110, 43],
            [116, 43],
            [121, 39],
            [130, 28],
            [136, 26],
            [143, 27],
            [184, 61],
            [196, 71],
            [202, 86],
            [212, 104],
            [216.2, 126.31],
        ],
    },
]


def geographic(x, z):
    return [ORIGIN["lon"] + x / EAST, ORIGIN["lat"] - z / NORTH]


def local(point):
    return [
        round((point[0] - ORIGIN["lon"]) * EAST, 2),
        round((ORIGIN["lat"] - point[1]) * NORTH, 2),
    ]


def address(raw):
    if not raw or not raw[0].isdigit():
        return ""
    words = raw.title().replace("Wm T Morrissey", "William T Morrissey").split()
    suffixes = {"Av": "Ave", "Wy": "Way", "Bl": "Blvd", "Te": "Ter", "La": "Ln"}
    words[-1] = suffixes.get(words[-1], words[-1])
    return " ".join(words)


def clip(points, axis, boundary, sign):
    """Clip the city outline to one edge of the district rectangle."""
    result = []
    for a, b in zip(points[-1:] + points[:-1], points):
        inside_a = sign * (a[axis] - boundary) >= 0
        inside_b = sign * (b[axis] - boundary) >= 0
        if inside_a != inside_b:
            t = (boundary - a[axis]) / (b[axis] - a[axis])
            cross = [round(u + t * (v - u), 2) for u, v in zip(a, b)]
            if not result or result[-1] != cross:
                result.append(cross)
        if inside_b and (not result or result[-1] != b):
            result.append(b)
    if len(result) > 1 and result[0] == result[-1]:
        result.pop()
    return result


def shoreline():
    for item in features(LAND, "objectid", bounds=BOUNDS, project=geographic):
        shape = item["geometry"]
        polygons = shape["coordinates"]
        if shape["type"] == "Polygon":
            polygons = [polygons]
        for rings in polygons:
            points = path(rings[0], local)[:-1]
            for axis, side, sign in ((0, "left", 1), (0, "right", -1), (1, "top", 1), (1, "bottom", -1)):
                points = clip(points, axis, BOUNDS[side], sign)
            if len(points) >= 3:
                yield points


def generate():
    region = {"bounds": BOUNDS, "project": geographic, "convert": local}
    land = list(shoreline())
    roads = list(streets(**region))
    lots = [lot for lot in buildings(**region, label=address) if int(lot["id"][1:]) not in EXCLUDED]
    if not land or not lots or not any(r["name"] == "University Dr East" for r in roads):
        raise RuntimeError("Incomplete Columbia Point extract")
    result = {
        "origin": ORIGIN,
        "bounds": BOUNDS,
        "land": land,
        "streets": roads + ACCESS,
        "buildings": lots + UPDATES,
    }
    pending = DEST.with_suffix(".tmp")
    pending.write_text(json.dumps(result, separators=(",", ":"), allow_nan=False) + "\n")
    pending.replace(DEST)
    print(f"Wrote {len(result['buildings'])} footprints and {len(result['streets'])} street segments")


if __name__ == "__main__":
    generate()
