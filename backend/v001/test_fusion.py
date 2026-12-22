"""Compare instance locations with annotated regions in the six supplied captures."""

import json
from io import BytesIO

import numpy as np
import pytest

from backend.v001 import grounding, reconstruct
from backend.v001.fusion import Match, combine, fixture, link_decor


@pytest.fixture(scope="module")
def rooms():
    return {p["id"]: p for p in json.loads((reconstruct.GALLERY / "index.json").read_text())}


def agreement(o, rect):
    l, t, r, b = rect
    points = np.concatenate(o["evidence"])
    x, y = points.min(axis=0)
    u, v = points.max(axis=0)
    i = max(0, min(u, r) - max(l, x)) * max(0, min(b, v) - max(t, y))
    return i / ((r - l) * (b - t) + (u - x) * (v - y) - i)


def test_rebuilt_room_evidence_and_support(rooms):
    # Each annotation is an approximate visible extent in the source photo,
    # independent of the estimated floor position and the order of detections.
    cases = [
        ("daylight", "lamp", "pendant", (0.30, 0.25, 0.35, 0.48), False),
        ("daylight", "cabinet", "console", (0.25, 0.63, 0.42, 0.76), True),
        ("daylight", "plant", "arrangement", (0.49, 0.64, 0.52, 0.73), False),
        ("daylight", "mirror", "", (0.33, 0.44, 0.39, 0.59), False),
        ("loft", "art", "", (0.19, 0.38, 0.29, 0.53), False),
        ("loft", "tv", "mounted", (0.81, 0.40, 0.84, 0.49), False),
        ("loft", "lamp", "tabletop", (0.07, 0.46, 0.11, 0.65), False),
        ("loft", "counter", "island", (0.36, 0.49, 0.44, 0.59), True),
        ("loft", "vase", "arrangement", (0, 0.31, 0.09, 0.8), True),
        ("loft", "plant", "arrangement", (0.37, 0.63, 0.44, 0.75), False),
        ("lounge", "counter", "bare", (0.46, 0.55, 1, 0.72), True),
        ("studio", "lamp", "softbox", (0.65, 0.29, 0.96, 1), True),
        ("studio", "desk", "workstation", (0.81, 0.74, 1, 0.94), True),
        ("villa", "table", "side", (0.95, 0.51, 1, 0.62), True),
    ]
    for key, label, style, rect, solid in cases:
        matches = [
            o
            for o in rooms[key]["objects"]
            if o["label"] == label and o["style"] == style and o["solid"] == solid
        ]
        assert max((agreement(o, rect) for o in matches), default=0) > 0.53, (
            key,
            label,
            style,
            rect,
        )
    assert not rooms["passage"]["objects"]
    assert not any(o["label"] in ("chair", "table") for o in rooms["studio"]["objects"])
    assert not any(o["style"] == "wardrobe" for o in rooms["villa"]["objects"])
    for plan in rooms.values():
        for item in plan["objects"]:
            if "support" not in item:
                continue
            base = next(o for o in plan["objects"] if o["id"] == item["support"])
            assert not item["solid"] and base["solid"]
            assert item["base"] == base["height"]
            assert np.hypot(item["x"] - base["x"], item["z"] - base["z"]) <= base["width"] / 2


def test_false_fixture_boxes_cannot_block_a_corridor():
    shape = (100, 200)
    rgb = np.zeros((*shape, 3), np.uint8)
    depth = np.ones(shape, np.float32)
    labels = np.full(shape, 11, np.uint8)
    assert fixture((0, 52, 199, 99), 0.6, "console table", rgb, depth, labels) is None
    assert fixture((10, 40, 180, 90), 0.7, "counter", rgb, depth, labels) is None


def test_linking_checks_depth_not_just_two_dimensional_overlap():
    t = np.zeros((120, 120), bool)
    t[70:100, 12:105] = True
    a = np.zeros_like(t)
    a[46:76, 30:40] = True
    b = np.roll(a, 50, axis=1)
    depth = np.ones(t.shape)
    depth[b] = 4
    table = Match("table", t, 0.8, "detector")
    pot = Match("plant", a, 0.9, "detector")
    tree = Match("plant", b, 0.9, "detector")
    link_decor([table, pot, tree], depth)
    assert pot.support is table and tree.support is None


def test_an_ordinary_sofa_crossing_the_seam_is_not_a_wraparound_seat():
    c = np.zeros((100, 200), np.uint8)
    c[44:80, :20] = c[44:80, -20:] = 23
    c[44:54, :20] = c[44:54, -20:] = 39
    seat = {"mask": c > 0, "label": "sofa", "score": 0.97}
    parts, wrap = combine(
        [seat], c, np.ones_like(c), np.zeros((*c.shape, 3)), np.ones_like(c), [], True
    )
    assert not wrap
    assert len(parts) == 1 and parts[0].label == "sofa"


def test_invalid_fixture_checkpoint_is_not_published(tmp_path, monkeypatch):
    monkeypatch.setattr(grounding, "MODEL", tmp_path / "check.onnx")
    monkeypatch.setattr(grounding, "urlopen", lambda url, timeout: BytesIO(b"broken"))
    with pytest.raises(ValueError, match="checksum"):
        grounding.fetch_model()
    assert not grounding.MODEL.exists()
