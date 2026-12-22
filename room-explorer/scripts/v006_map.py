# /// script
# requires-python = ">=3.11"
# dependencies = ["shapely==2.2.0"]
# ///
"""Build a contiguous Boston vector map for v006 in local Columbia Point metres."""

from __future__ import annotations

import argparse
import json
import math
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

import shapely as geo
from v005_campus import ACCESS, EXCLUDED, LAND, ORIGIN, address, geographic, local
from v005_campus_updates import UPDATES
from v005_map import BUILDINGS, ROOT, STREETS, get, path

BOUNDS = {"left": -5600, "right": 1200, "top": -5600, "bottom": 1000}
EXTENT = geo.box(BOUNDS["left"], BOUNDS["top"], BOUNDS["right"], BOUNDS["bottom"])
DEMO_IDS = {"b99154", "b12250", "b98544", "b98435", "b25431"}
CAMPUS = geo.box(-650, -650, 530, 275)
DEST = ROOT / "public/v006/boston.json"
CACHE = ROOT / ".cache/v006/gis"
LAYERS = {
    "land": (LAND, "objectid"),
    "streets": (STREETS, "OBJECTID,ST_NAME,ST_TYPE,SUF_DIR,ONEWAY"),
    "buildings": (BUILDINGS, "objectid,part_address,iel_type,elevation_ground_level"),
}


def save(filename, data):
    filename.parent.mkdir(parents=True, exist_ok=True)
    pending = filename.with_suffix(".tmp")
    pending.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n")
    pending.replace(filename)


def features(name, refresh=False):
    """Validate every batch against the requested IDs before caching its geometry."""
    layer, fields = LAYERS[name]
    # A larger extract needs a fresh index, even if some old batches overlap.
    bounds = "_".join(map(str, BOUNDS.values()))
    file = CACHE / f"{name}.{bounds}.ids.json"
    if not refresh and file.is_file():
        ids = json.loads(file.read_text())
    else:
        west, north = geographic(BOUNDS["left"], BOUNDS["top"])
        east, south = geographic(BOUNDS["right"], BOUNDS["bottom"])
        ids = sorted(
            get(
                layer,
                where="1=1",
                inSR=4326,
                geometryType="esriGeometryEnvelope",
                geometry=",".join(map(str, (west, south, east, north))),
                spatialRel="esriSpatialRelIntersects",
                f="json",
                returnIdsOnly="true",
            )["objectIds"]
        )
        if not ids:
            raise RuntimeError(f"Empty {name} query")
        save(file, ids)

    def fetch(batch):
        cache = CACHE / f"{name}.{batch[0]}.json"
        if not refresh and cache.is_file():
            rows = json.loads(cache.read_text())
            if [row["id"] for row in rows] == batch:
                return rows
        rows = get(
            layer,
            **({"geometryPrecision": 7} if name == "land" else {}),
            objectIds=",".join(map(str, batch)),
            outFields=fields,
            outSR=4326,
            f="geojson",
        )["features"]
        rows.sort(key=lambda item: item["id"])
        if [row["id"] for row in rows] != batch:
            raise RuntimeError(f"Incomplete {name} batch starting at {batch[0]}")
        save(cache, rows)
        return rows

    size = 190
    batches = [ids[i : i + size] for i in range(0, len(ids), size)]
    with ThreadPoolExecutor(max_workers=5) as pool:
        for n, rows in enumerate(pool.map(fetch, batches), 1):
            if n == len(batches) or n % 20 == 0:
                print(f"{name} {n}/{len(batches)}", flush=True)
            yield from rows


def coordinates(line):
    """Use at most two decimals, retaining exact endpoints at road junctions."""
    return [[round(x, 2), round(y, 2)] for x, y in line.coords]


def coast(refresh):
    # The survey includes ponds inside mainland polygons and islands inside
    # ponds. Retain both kinds of rings for even-odd fill and shore collisions.
    shapes = []
    for row in features("land", refresh):
        for polygon in geo.get_parts(geo.geometry.shape(row["geometry"])):
            mainland = geo.Polygon(
                path(polygon.exterior.coords, local),
                [path(hole.coords, local) for hole in polygon.interiors],
            )
            clipped = geo.make_valid(mainland).intersection(EXTENT)
            shapes.extend(p for p in geo.get_parts(clipped) if p.area > 0)
    land = geo.MultiPolygon(shapes)
    if not land.is_valid:
        raise ValueError(geo.is_valid_reason(land))
    return geo.set_precision(land.simplify(0.06), 0.01)


def shoreline(land):
    return [
        coordinates(ring)[:-1]
        for polygon in sorted(land.geoms, key=lambda p: -p.area)
        for ring in [polygon.exterior, *polygon.interiors]
    ]


def streets(refresh):
    cardinal = {"E": "East", "W": "West", "N": "North", "S": "South"}
    for row in features("streets", refresh):
        props = row["properties"]
        if not props["ST_NAME"] or props["ST_TYPE"] == "TPKE":
            continue
        label = " ".join(
            word
            for word in (
                props["ST_NAME"],
                (props["ST_TYPE"] or "").title(),
                cardinal.get(props["SUF_DIR"]),
            )
            if word
        )
        geometry = geo.geometry.shape(row["geometry"])
        n = 0
        for line in geo.get_parts(geometry):
            road = geo.LineString(path(line.coords, local))
            clipped = road if EXTENT.covers(road) else road.intersection(EXTENT)
            for piece in geo.get_parts(clipped):
                if piece.length < 0.1:
                    continue
                n += 1
                yield {
                    "id": f"s{row['id']}" + (f"-{n}" if n > 1 else ""),
                    "name": label,
                    "direction": props["ONEWAY"] or "",
                    "path": coordinates(piece),
                }
    yield from ACCESS


def separate_frontage(roads):
    """Make a parallel pair of roads playable on a single elevation layer."""
    # The I-93 North and Frontage Rd centrelines cross twice by Broadway.
    # Preserve the frontage junctions. Ease the highway inland far enough for
    # both 8.8 m carriageways and a paved median, then return to the survey.
    by_id = {s["id"]: s for s in roads}
    parts = [by_id.get(key) for key in ("s1555", "s19266", "s19360")]
    highway = by_id.get("s18529")
    if not highway or highway["name"] != "Interstate 93 North" or not all(
        s and s["name"] == "Frontage Rd" for s in parts
    ):
        return
    service = geo.line_merge(geo.MultiLineString([s["path"] for s in parts]))
    line = geo.LineString(highway["path"])
    if service.geom_type != "LineString" or not line.crosses(service):
        return

    count = math.ceil(line.length / 3)
    step = line.length / count
    samples = []
    for i in range(count + 1):
        d = i * step
        p = line.interpolate(d)
        a, b = line.interpolate(max(0, d - 18)), line.interpolate(d + 18)
        length = a.distance(b)
        nx, nz = (a.y - b.y) / length, (b.x - a.x) / length
        # Signed separation along the highway's right normal. A negative
        # distance means the two paths have swapped sides.
        across = geo.LineString([(p.x + nx * t, p.y + nz * t) for t in (-30, 30)])
        hit = across.intersection(service)
        shift = 0
        if hit.geom_type == "Point" and not hit.is_empty:
            shift = max(0, 13.6 - (hit.x - p.x) * nx - (hit.y - p.y) * nz)
        samples.append((p.x, p.y, nx, nz, shift))

    # Smooth the displacement over 17 m to avoid steering kinks where the
    # service road changes heading. Preserve the exact network endpoints.
    path = []
    for i, (x, z, nx, nz, _) in enumerate(samples):
        weights = [
            math.exp(-0.5 * ((k - i) * step / 17) ** 2) for k in range(count + 1)
        ]
        shift = sum(w * sample[-1] for w, sample in zip(weights, samples)) / sum(weights)
        path.append((x - nx * shift, z - nz * shift))
    path[0], path[-1] = highway["path"][0], highway["path"][-1]
    route = geo.LineString(path).simplify(0.035)
    if route.distance(service) < 10.4 or not route.is_simple:
        raise ValueError("Check the I-93 and Frontage Rd alignment near Broadway")
    highway["path"] = coordinates(route)


def bridge_decks(land, roads):
    # Match lib/v005/campus.ts roadWidth and allow a 2 m sidewalk per side.
    # Union adjacent spans before checking connectivity. The middle section
    # of a long bridge may have neither endpoint on land.
    spans = {}
    geo.prepare(land)
    for road in roads:
        line = geo.LineString(road["path"])
        if land.covers(line):
            continue
        wide = road["name"].startswith(
            ("William T Morrissey", "Columbia Rd", "Columbia Road")
        )
        spans[road["id"]] = line.buffer(8 if wide else 6.4, quad_segs=3)
    decks = geo.union_all(
        [
            part
            for part in geo.get_parts(geo.union_all(list(spans.values())))
            if land.intersects(part)
        ]
    )
    bridges = [key for key, span in spans.items() if span.intersects(decks)]
    streets_on_land = [r for r in roads if r["id"] not in spans or r["id"] in bridges]
    joined = geo.union(land, decks, grid_size=0.01).intersection(EXTENT)
    return joined, streets_on_land, bridges


def buildings(land, refresh):
    geo.prepare(land)
    geo.prepare(EXTENT)
    for row in features("buildings", refresh):
        props = row["properties"]
        if props["iel_type"] != "BLDG" or row["id"] in EXCLUDED:
            continue
        key = f"b{row['id']}"
        shape = row["geometry"]
        if shape["type"] != "Polygon":
            raise ValueError(f"Unsupported footprint geometry for {key}")
        outline = path(shape["coordinates"][0], local)
        if len(outline) < 4 or outline[0] != outline[-1]:
            raise ValueError(f"Invalid footprint for {key}")
        polygon = geo.Polygon(outline)
        # Preserve detailed landmark and demo entrance edges. For other
        # buildings remove redundant vertices and round to the nearest 10 cm.
        if not polygon.is_valid:
            polygon = geo.make_valid(polygon)
        if not EXTENT.covers(polygon):
            polygon = polygon.intersection(EXTENT)
        if not land.intersects(polygon) or polygon.area < 1:
            continue
        if key not in DEMO_IDS and not CAMPUS.intersects(polygon):
            polygon = geo.set_precision(polygon.simplify(0.08), 0.1)
        # One exterior ring per city ID. Ignore small slivers left by clipping.
        if polygon.geom_type != "Polygon":
            polygon = max(geo.get_parts(polygon), key=lambda p: p.area, default=None)
        if polygon is None or polygon.area < 1:
            continue
        raw = (props["part_address"] or "").split(",")[0].strip()
        yield {
            "id": key,
            "address": address(raw),
            "height": round(max(0, props["elevation_ground_level"] or 0) * 0.3048, 2),
            "path": coordinates(polygon.exterior)[:-1],
        }
    yield from UPDATES


def validate(land, roads, lots):
    ids = {b["id"] for b in lots}
    if not land.is_valid or not DEMO_IDS.issubset(ids):
        raise RuntimeError(f"Invalid land or missing home sites: {DEMO_IDS - ids}")
    if len(ids) != len(lots) or len({r["id"] for r in roads}) != len(roads):
        raise RuntimeError("Duplicate geometry IDs")
    geo.prepare(land)
    for lot in lots:
        poly = geo.Polygon(lot["path"])
        if not poly.is_valid or not EXTENT.covers(poly) or not land.intersects(poly):
            raise RuntimeError(f"Invalid or out-of-bounds building {lot['id']}")

    # Test physical continuity across the two former maps, ignoring one-way
    # rules as the manual driving mode does. Junctions share exact endpoints.
    links = defaultdict(set)
    campus, back_bay = set(), set()
    for road in roads:
        line = geo.LineString(road["path"])
        if not line.is_valid or not land.covers(line):
            raise RuntimeError(f"Road outside the playable land: {road['id']}")
        a, b = tuple(road["path"][0]), tuple(road["path"][-1])
        links[a].add(b)
        links[b].add(a)
        if road["id"] == "umb-campus-center":
            campus.update((a, b))
        if road["name"] == "Newbury St":
            back_bay.update((a, b))
    visited = set()
    while campus:
        node = campus.pop()
        if node in back_bay:
            return
        visited.add(node)
        campus.update(links[node] - visited)
    raise RuntimeError("Campus Center Drive is disconnected from Newbury Street")


def generate(refresh=False):
    roads = list(streets(refresh))
    separate_frontage(roads)
    land, roads, bridges = bridge_decks(coast(refresh), roads)
    lots = list(buildings(land, refresh))
    validate(land, roads, lots)
    result = {
        "origin": ORIGIN,
        "bounds": BOUNDS,
        "land": shoreline(land),
        "bridges": bridges,
        "streets": roads,
        "buildings": lots,
    }
    save(DEST, result)
    print(
        f"Wrote {len(lots)} footprints and {len(roads)} streets, including {len(bridges)} water crossings"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--refresh", action="store_true", help="Re-download the city's GIS data"
    )
    generate(parser.parse_args().refresh)
