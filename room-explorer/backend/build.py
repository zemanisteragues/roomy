"""Build original and extended sample models. Run from the project root."""

import json
from pathlib import Path

import numpy as np
from PIL import Image

from .depth import estimate
from .model import reconstruct

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/scenes"

DIRECT = [
    ("villa", "Garden Villa", 6, "shot-panoramic-composition-living-room (1).jpg", True),
    ("daylight", "Daylight Suite", -21, "shot-panoramic-composition-living-room.jpg", True),
    ("loft", "Azure Loft", 0, "logo_make_11_06_2023_308.jpg", False),
]

# Reference landmarks in the square captures and corresponding coordinates
# in the generated 1774x887 surroundings. The two are not calibrated stereo.
SAMPLES = [
    (
        "lounge",
        "Gallery Lounge",
        -119,
        "01-cover.jpg",
        ([27, 265, 408, 553, 640], [465, 756, 930, 1094, 1190]),
        ([0, 134, 345, 456, 640], [65, 205, 451, 580, 790]),
    ),
    (
        "studio",
        "Skyline Studio",
        -42,
        "01-cover (1).jpg",
        ([45, 177, 390, 552, 640], [617, 746, 945, 1095, 1186]),
        ([0, 74, 320, 568, 640], [141, 205, 444, 646, 733]),
    ),
    (
        "passage",
        "Brick Passage",
        0,
        "something.jpg",
        ([0, 282, 352, 426, 640], [592, 827, 890, 970, 1163]),
        ([0, 112, 320, 398, 640], [115, 214, 443, 510, 705]),
    ),
]


# (x,y) pixel samples of the wall/floor junction on the generated panorama.
# Annotating these helps keep the windows planar in the low chase camera.
FLOOR = {
    "lounge": [
        (0, 530),
        (105, 530),
        (280, 494),
        (382, 478),
        (435, 500),
        (462, 529),
        (487, 530),
        (515, 488),
        (655, 522),
        (796, 571),
        (913, 581),
        (1120, 561),
        (1281, 511),
        (1348, 516),
        (1530, 537),
        (1660, 538),
        (1774, 530),
    ],
    "studio": [
        (0, 650),
        (225, 616),
        (386, 586),
        (578, 593),
        (628, 630),
        (760, 658),
        (873, 666),
        (960, 662),
        (1098, 637),
        (1182, 611),
        (1310, 583),
        (1446, 560),
        (1630, 600),
        (1774, 650),
    ],
    "passage": [
        (0, 500),
        (128, 500),
        (258, 567),
        (443, 640),
        (618, 590),
        (802, 520),
        (887, 504),
        (970, 520),
        (1150, 592),
        (1330, 644),
        (1510, 592),
        (1645, 502),
        (1774, 500),
    ],
}


def combine_depth(crop, surround, xs, ys):
    """Use original depths where the two surfaces agree, fading at crop edges."""
    h, w = surround.shape
    u = np.interp(np.arange(w), xs[1], xs[0], left=0, right=639).clip(0, 639)
    v = np.interp(np.arange(h), ys[1], ys[0], left=0, right=639).clip(0, 639)
    original = crop[v.astype(int)[:, None], u.astype(int)]
    weight = np.minimum(np.minimum(u, 639 - u), np.minimum(v, 639 - v)[:, None])
    overlap = np.clip(weight / 65, 0, 1)
    # Reject conflicting occlusions instead of projecting a second silhouette.
    confidence = np.clip(1 - np.abs(np.log(original / surround)) / 0.65, 0, 1)
    mix = overlap * confidence * 0.85
    return (1 / (mix / original + (1 - mix) / surround)).astype("float32")


def build():
    OUT.mkdir(exist_ok=True, parents=True)
    scenes = []
    for key, title, heading, filename, panorama in DIRECT:
        original = Image.open(ROOT / f"samples/originals/{key}.jpg").convert("RGB")
        original.thumbnail((4096, 2048))
        room = reconstruct(original, OUT / f"{key}.glb", panorama)
        w, h = original.size
        center = round(w * (0.5 + heading / 360))
        half = w // (8 if panorama else 4)
        thumb = original.crop((center - half, round(0.34 * h), center + half, round(0.72 * h)))
        thumb.thumbnail((300, 210))
        thumb.save(OUT / f"{key}.jpg", quality=94)
        scenes.append(
            {
                "id": key,
                "title": title,
                "heading": heading,
                "original": filename,
                "room": room,
                "base": "/scenes/",
            }
        )
        print(title, room["triangles"], "triangles")
    for key, title, heading, filename, xs, ys in SAMPLES:
        crop = Image.open(ROOT / f"samples/originals/{key}.jpg").convert("RGB")
        surround = Image.open(ROOT / f"samples/surrounds/{key}.png").convert("RGB")
        crop_depth = estimate(crop, False)
        extended = combine_depth(crop_depth, estimate(surround, True), xs, ys)
        photo = reconstruct(crop, OUT / f"{key}-capture.glb", False, crop_depth)
        room = reconstruct(surround, OUT / f"{key}.glb", True, extended, FLOOR[key])
        thumb = surround.crop(
            (
                887 + round(heading / 360 * 1774) - 222,
                280,
                887 + round(heading / 360 * 1774) + 222,
                620,
            )
        )
        thumb.thumbnail((300, 210))
        thumb.save(OUT / f"{key}.jpg", quality=94)
        scenes.append(
            {
                "id": key,
                "title": title,
                "heading": heading,
                "original": filename,
                "capture": photo,
                "room": room,
                "base": "/scenes/",
            }
        )
        print(title, room["triangles"], "triangles")
    (OUT / "index.json").write_text(json.dumps(scenes, indent=2) + "\n")


if __name__ == "__main__":
    build()
