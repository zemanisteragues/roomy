"""Regenerate the small local Boston centerline map without live tile requests."""

import json
import math
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

SOURCE = "https://gisportal.boston.gov/arcgis/rest/services/Infrastructure/OpenData/MapServer/8"
NAMES = ("Newbury", "Exeter", "Boylston", "Dartmouth", "Fairfield", "Commonwealth")
DEST = Path(__file__).resolve().parents[1] / "lib/v002/back-bay.json"


def generate():
    query = urlencode(
        {
            "where": f"ST_NAME IN {NAMES}",
            "outFields": "OBJECTID,ST_NAME,ONEWAY,ST_TYPE",
            "outSR": "4326",
            "f": "geojson",
        }
    )
    with urlopen(f"{SOURCE}/query?{query}", timeout=30) as response:
        data = json.load(response)
    if data.get("exceededTransferLimit"):
        raise RuntimeError("Incomplete city response")
    segments = {s["properties"]["OBJECTID"]: s for s in data["features"]}
    # Newbury runs from Dartmouth to Exeter (westbound). Use the city's
    # shared junction as origin, with the 3D world aligned to these streets.
    edge = segments[8610]["geometry"]["coordinates"]
    lon, lat = edge[-1]
    scale = math.cos(math.radians(lat))
    tilt = math.atan2(edge[0][1] - lat, (edge[0][0] - lon) * scale)
    c, s = math.cos(tilt), math.sin(tilt)

    def local(point):
        east = (point[0] - lon) * 111320 * scale
        north = (point[1] - lat) * 111132
        return [round(c * east + s * north, 2), round(s * east - c * north, 2)]

    lines = []
    for key, seg in sorted(segments.items()):
        path = list(map(local, seg["geometry"]["coordinates"]))
        if not any(abs(x) < 235 and abs(z) < 146 for x, z in path):
            continue
        props = seg["properties"]
        if props["ST_TYPE"] not in ("ST", "AVE"):
            continue
        lines.append(
            {"id": key, "name": props["ST_NAME"], "direction": props["ONEWAY"], "path": path}
        )
    result = {
        "source": SOURCE,
        "lat": lat,
        "lon": lon,
        "tilt": round(math.degrees(tilt), 3),
        "lines": lines,
    }
    DEST.write_text(json.dumps(result, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    generate()
