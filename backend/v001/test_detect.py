"""Instance mask alignment, suppression and integration with the original captures."""

import math
from collections import Counter
from io import BytesIO
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from backend.v001 import detect


def test_invalid_checkpoint_is_rejected(tmp_path, monkeypatch):
    path = tmp_path / "corrupt.onnx"
    path.write_bytes(b"truncated")
    monkeypatch.setattr(detect, "MODEL_PATH", path)
    with pytest.raises(ValueError, match="checksum"):
        detect.fetch_model()


def test_bad_download_never_reaches_model_cache(tmp_path, monkeypatch):
    path = tmp_path / "detector.onnx"
    monkeypatch.setattr(detect, "MODEL_PATH", path)
    monkeypatch.setattr(detect, "urlopen", lambda url, timeout: BytesIO(b"truncated"))
    with pytest.raises(ValueError, match="checksum"):
        detect.fetch_model()
    assert not path.exists()


def test_prototypes_are_cropped_to_the_best_box(monkeypatch):
    # Two boxes for the same chair, and one very confident unsupported class.
    anchors = np.zeros((3, 116), dtype=np.float32)
    anchors[:, :4] = [[311, 300, 100, 80], [310, 300, 100, 80], [90, 80, 100, 60]]
    anchors[:2, 4 + 56] = [0.61, 0.91]
    anchors[2, 4] = 0.99
    anchors[:, 84] = 1
    prototypes = np.zeros((32, 160, 160), dtype=np.float32)
    prototypes[0, :75] = 1
    prototypes[0, 75:] = -1
    monkeypatch.setattr(detect, "_infer", lambda _: (anchors, prototypes))
    ((label, score, mask),) = detect._segment(np.zeros((640, 640, 3), dtype=np.uint8))
    assert label == "chair" and score == pytest.approx(0.91)
    expected = np.zeros_like(mask)
    expected[260:300, 260:360] = True
    np.testing.assert_array_equal(mask, expected)


def test_tilted_perspective_crosses_panorama_seam_as_one_object(monkeypatch):
    # Segment a bright patch directly in the perspective crop, then compare
    # the projected mask with the original on both sides of the image seam.
    rgb = np.zeros((360, 720, 3), dtype=np.uint8)
    rgb[190:250, :35] = rgb[190:250, -35:] = 255
    expected = rgb[..., 0] == 255
    monkeypatch.setattr(detect, "_segment", lambda view: [("sofa", 0.9, view[..., 0] > 127)])
    proposals = (
        p
        for yaw in (155, 180, 205)
        for p in detect._perspective(
            rgb, True, math.radians(yaw), math.radians(21), math.radians(49)
        )
    )
    (result,) = detect._merge(proposals)
    mask = result["mask"]
    assert mask[220, 0] and mask[220, -1] and not mask[:, 360].any()
    assert (mask & expected).sum() / (mask | expected).sum() > 0.97


def test_wide_view_silhouette_stays_on_its_own_edge(monkeypatch):
    rgb = np.zeros((300, 820, 3), dtype=np.uint8)
    rgb[90:200, :80] = 255

    def segment(view):
        mask = view[..., 0] > 160
        if mask.any():
            yield "plant", 0.8, mask

    monkeypatch.setattr(detect, "_segment", segment)
    detections = detect.detect(Image.fromarray(rgb), panorama=False)
    assert len(detections) == 1
    mask = detections[0]["mask"]
    assert mask[100:190, :75].all()
    assert not mask[:, 82:].any()


def test_merge_partial_seats_without_hiding_adjacent_objects():
    grid = np.zeros((100, 100), dtype=bool)
    left, right, fragment, table = [grid.copy() for _ in range(4)]
    left[20:80, 10:45] = True
    right[20:80, 40:75] = True
    fragment[40:65, 20:40] = True
    table[55:90, 5:75] = True
    result = detect._merge(
        [
            ("chair", 0.99, fragment),
            ("sofa", 0.80, left),
            ("sofa", 0.82, right),
            ("table", 0.74, table),
        ]
    )
    assert [item["label"] for item in result] == ["sofa", "sofa", "table"]
    np.testing.assert_array_equal(result[1]["mask"], left)


def test_returns_mask_at_original_resolution(monkeypatch):
    im = Image.new("L", (2400, 1200))

    def fake_views(image, panorama):
        assert image.mode == "RGB" and image.size == (2048, 1024) and panorama
        mask = np.zeros((1024, 2048), dtype=bool)
        mask[:, :1024] = True
        yield "plant", 0.8, mask

    monkeypatch.setattr(detect, "_views", fake_views)
    (result,) = detect.detect(im, panorama=True)
    mask = result["mask"]
    assert mask.shape == (1200, 2400) and mask.dtype == bool
    assert mask[:, :1200].all() and not mask[:, 1200:].any()


@pytest.mark.parametrize(
    "scene,panorama,minimum",
    [
        ("daylight", True, {"sofa": 2, "table": 1, "plant": 2, "tv": 1}),
        ("villa", True, {"sofa": 1, "plant": 2}),
        ("loft", False, {"sofa": 2, "chair": 4, "table": 2, "plant": 2, "tv": 1}),
        ("studio", False, {"chair": 2, "plant": 2, "table": 1, "laptop": 1}),
        ("lounge", False, {"chair": 2, "bench": 1}),
        ("passage", False, {}),
    ],
)
def test_furniture_in_original_captures(scene, panorama, minimum):
    path = Path(__file__).resolve().parents[2] / "samples" / "originals" / f"{scene}.jpg"
    with Image.open(path) as source:
        image = source.convert("RGB")
    image.thumbnail((2048, 1024))
    instances = detect.detect(image, panorama)
    labels = Counter(item["label"] for item in instances)
    if not minimum:
        assert not instances, "The corridor must remain clear"
    for label, n in minimum.items():
        assert labels[label] >= n
    for item in instances:
        mask = item["mask"]
        assert mask.dtype == bool and mask.shape == (image.height, image.width)
        assert mask.any() and 0 < item["score"] <= 1
    if scene == "daylight":
        # One central sofa and another to the right, each visible in multiple views.
        sofas = [item["mask"] for item in instances if item["label"] == "sofa"]
        assert len(sofas) == 2
        assert any(m[610:650, 980:1100].mean() > 0.65 for m in sofas)
        assert any(m[710:780, 1280:1520].mean() > 0.65 for m in sofas)
