"""Verify the gallery, independent import store and end-to-end room inference."""

import hashlib
import json
from io import BytesIO

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend import api
from backend.v001 import reconstruct
from backend.v001.layout import floor_shape


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "STORE", tmp_path / "original")
    monkeypatch.setattr(reconstruct, "STORE", tmp_path / "rebuilt")
    with TestClient(api.app) as client:
        yield client


def check_placement(plan):
    """The walking camera and the car must both fit at the starting position."""
    room = np.asarray(plan["boundary"], np.float32)
    spawn = tuple(plan["spawn"])
    assert cv2.pointPolygonTest(room, spawn, True) > 0.315
    occupied = []
    for item in plan["objects"]:
        if not item["solid"]:
            continue
        parts = floor_shape(item)
        for part in parts:
            assert (part >= room.min(axis=0) - 0.002).all()
            assert (part <= room.max(axis=0) + 0.002).all()
            assert cv2.pointPolygonTest(part, spawn, True) < -0.315
            for other in occupied:
                assert cv2.intersectConvexConvex(part, other)[0] < 0.001
        occupied.extend(parts)


def test_gallery_uses_original_captures_and_accessible_layouts():
    scenes = json.loads((reconstruct.ROOT / "public/scenes/index.json").read_text())
    plans = json.loads((reconstruct.GALLERY / "index.json").read_text())
    assert len(plans) == len(scenes) == 6
    for plan, scene in zip(plans, scenes, strict=True):
        key = scene["id"]
        capture = scene.get("capture", scene["room"])
        assert plan["id"] == key and plan["title"] == scene["title"]
        assert plan["previous"] == capture["boundary"]
        assert plan["panorama"] == capture["panorama"]
        assert plan["photo"] == f"/rebuilt/{key}.jpg"
        with Image.open(reconstruct.ROOT / f"samples/originals/{key}.jpg") as source:
            image = source.convert("RGB")
        image.thumbnail((2048, 1024))
        with Image.open(reconstruct.GALLERY / f"{key}.jpg") as preview:
            assert list(preview.size) == list(image.size) == plan["size"]
            assert np.abs(np.asarray(image, np.int16) - np.asarray(preview)).mean() < 5
        if key == "passage":
            assert plan["corridor"] and not plan["objects"]
        else:
            assert plan["objects"]
        for obj in plan["objects"]:
            assert 0 < obj["score"] <= 1
            assert obj["width"] > 0 and obj["height"] > 0 and obj["depth"] > 0
            assert obj["evidence"]
            for ring in obj["evidence"]:
                assert np.all((np.asarray(ring) >= 0) & (np.asarray(ring) <= 1))
        check_placement(plan)


@pytest.mark.parametrize(
    "scene,panorama,label",
    [
        ("studio", False, "desk"),  # The chairs are out on the balcony.
        ("daylight", True, "sofa"),
    ],
)
def test_import_real_room_and_reuse_cached_plan(client, monkeypatch, scene, panorama, label):
    source = reconstruct.ROOT / f"samples/originals/{scene}.jpg"
    data = source.read_bytes()
    assert client.get("/v001").json() == []
    response = client.post("/v001", files={"file": (source.name, data)})
    response.raise_for_status()
    plan = response.json()
    key = hashlib.sha256(data).hexdigest()[:24]
    assert plan["id"] == key and plan["title"] == scene
    assert plan["panorama"] == panorama
    assert len(plan["previous"]) == (80 if panorama else 32)
    assert any(o["label"] == label for o in plan["objects"])
    if scene == "studio":
        assert not any(o["label"] in ("table", "chair") for o in plan["objects"])
        assert any(o["style"] == "workstation" for o in plan["objects"])
        if plan["version"] == reconstruct.PLAN_VERSION:
            assert any(o["style"] == "softbox" for o in plan["objects"])
    check_placement(plan)
    assert plan["photo"] == f"/service/v001/{key}/photo.jpg"
    preview = client.get(plan["photo"].removeprefix("/service"))
    assert preview.headers["content-type"] == "image/jpeg"
    with Image.open(BytesIO(preview.content)) as photo:
        assert list(photo.size) == plan["size"]
        photo.verify()
    assert client.get(f"/v001/{key}/plan.json").status_code == 404
    assert client.get("/v001/invalid/photo.jpg").status_code == 404
    assert client.get("/scenes").json() == []
    monkeypatch.setattr(
        reconstruct, "build_plan", lambda *a, **kw: pytest.fail("Repeated inference")
    )
    assert client.post("/v001", files={"file": ("renamed.jpg", data)}).json() == plan
    assert client.get("/v001").json() == [plan]


def test_invalid_uploads_never_publish_a_partial_plan(client, monkeypatch):
    assert client.post("/v001", files={"file": ("bad.jpg", b"broken")}).status_code == 422
    data = BytesIO()
    Image.new("RGB", (640, 480)).save(data, "PNG")
    response = client.post("/v001", files={"file": ("invalid.png", data.getvalue())})
    assert response.status_code == 422 and "2:1" in response.json()["detail"]
    monkeypatch.setattr(api, "LIMIT", 3)
    assert client.post("/v001", files={"file": ("big.jpg", b"1234")}).status_code == 413
    assert client.get("/v001").json() == []
    assert not reconstruct.STORE.exists()


def test_interrupted_build_removes_staging_directory(client, monkeypatch):
    def fail(*args, preview, **kwargs):
        preview.write_bytes(b"partial")
        raise RuntimeError("interrupted")

    monkeypatch.setattr(reconstruct, "build_plan", fail)
    data = (reconstruct.ROOT / "samples/originals/studio.jpg").read_bytes()
    with pytest.raises(RuntimeError, match="interrupted"):
        client.post("/v001", files={"file": ("studio.jpg", data)})
    assert client.get("/v001").json() == []
    assert list(reconstruct.STORE.iterdir()) == []
