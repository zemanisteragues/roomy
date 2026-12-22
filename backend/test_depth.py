"""Geometric checks independent of the learned weights, plus a real inference."""

from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from backend import depth, model


def test_rejects_corrupt_model_before_inference(tmp_path, monkeypatch):
    model = tmp_path / "incomplete.onnx"
    model.write_bytes(b"not a checkpoint")
    monkeypatch.setattr(depth, "MODEL_PATH", model)
    with pytest.raises(ValueError, match="checksum"):
        depth.fetch_model()


def test_project_and_stitch_room_in_radial_metres(monkeypatch):
    """A cylindrical room has equal equatorial depths, including face overlaps."""
    # The pinhole ray has unit forward Z. Encode distances to a cylinder of
    # radius 3 and horizontal planes at ±1.5 as scaled relative disparity.
    ray = depth._AXIS
    wall = np.sqrt(1 + ray**2) / 3
    planes = np.abs(ray[:, None]) / 1.5
    prediction = (np.maximum(planes, wall) - 0.05) * 8
    monkeypatch.setattr(depth, "_infer", lambda _: prediction)
    result = depth.estimate(Image.new("RGB", (720, 360)), panorama=True)
    assert result.shape == (360, 720)
    assert result.dtype == np.float32
    assert np.isfinite(result).all()
    np.testing.assert_allclose(result[180], 3, atol=0.02)
    np.testing.assert_allclose(result[[0, -1]], 1.5, atol=0.02)
    np.testing.assert_allclose(result[:, 0], result[:, -1], atol=0.005)


def test_partial_view_real_inference():
    """The photographed corridor opening should be deeper than both side walls."""
    with Image.open(Path(__file__).resolve().parents[1] / "samples/originals/passage.jpg") as image:
        result = depth.estimate(image, panorama=False)
        assert result.shape == (image.height, image.width)
    assert result.dtype == np.float32
    assert np.isfinite(result).all()
    middle = result[280:340]
    opening = np.median(middle[:, 300:365])
    assert opening > 2 * np.median(middle[:, :75])
    assert opening > 2 * np.median(middle[:, -75:])
    # At the bottom of the crop a ray should intersect the physical floor.
    floor_height = np.median(result[-1]) * np.sin(np.deg2rad(depth.PARTIAL_FOV / 2))
    assert floor_height == pytest.approx(depth.EYE_HEIGHT, abs=0.05)


@pytest.mark.parametrize("width", [630, 900])
def test_wide_views_preserve_coverage_and_unwrapped_edges(width, monkeypatch):
    """Each tangent view should see a different part of a left-to-right ramp."""
    ramp = np.linspace(0, 255, width, dtype=np.uint8)
    photo = Image.fromarray(np.tile(ramp, (300, 1)))
    centers = []

    def infer(crop):
        centers.append(crop[crop.shape[0] // 2, crop.shape[1] // 2, 0])
        return np.full(crop.shape[:2], 2, dtype=np.float32)

    monkeypatch.setattr(depth, "_infer", infer)
    radial = depth.estimate(photo, panorama=False)
    assert len(centers) > 1 and np.all(np.diff(centers) > 0)
    assert centers[0] < 70 and centers[-1] > 185
    assert radial.shape == (300, width) and np.isfinite(radial).all()
    xyz, _, _, boundary = model.mesh(radial, panorama=False)
    assert (xyz[:, 2] < 0).all()
    yaw = np.arctan2(xyz[:, 0], -xyz[:, 2])
    elevation = np.arctan2(xyz[:, 1] - depth.EYE_HEIGHT, np.linalg.norm(xyz[:, [0, 2]], axis=1))
    assert np.degrees(np.ptp(yaw)) == pytest.approx(155)
    assert np.degrees(np.ptp(elevation)) == pytest.approx(155 * 300 / width)
    np.testing.assert_allclose(np.linalg.norm(boundary, axis=1), 0.70, atol=1e-4)
