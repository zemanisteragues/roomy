"""Map listings share camera processing with the independent room gallery."""

import json
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend import api, v004
from backend.v001 import reconstruct

HOME = {"buildingId": "b42", "title": "  Bay View  ", "kind": "apartment", "floor": "7"}
HOMES = "/v004/homes"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "STORE", tmp_path / "scenes")
    monkeypatch.setattr(reconstruct, "STORE", tmp_path / "v001")
    monkeypatch.setattr(v004, "STORE", tmp_path / "v004")
    monkeypatch.setattr(v004, "MAP", tmp_path / "map.json")
    v004.MAP.write_text(json.dumps({"buildings": [{"id": "b42"}, {"id": "b16"}]}))
    with TestClient(api.app) as client:
        yield client


def test_add_home_reconstruct_and_revisit(client, monkeypatch):
    data = (reconstruct.ROOT / "samples/originals/daylight.jpg").read_bytes()
    payload = {"file": ("daylight.jpg", data)}
    assert client.get(HOMES).json() == []
    response = client.post(HOMES, files=payload, data=HOME)
    response.raise_for_status()
    unit = response.json()
    assert unit["title"] == "Bay View" and unit["floor"] == 7
    assert unit["buildingId"] == "b42" and unit["kind"] == "apartment"
    plan = unit["plan"]
    assert plan["panorama"] and plan["boundary"]
    assert any(item["label"] == "sofa" for item in plan["objects"])
    preview = client.get(plan["photo"].removeprefix("/service"))
    preview.raise_for_status()
    with Image.open(BytesIO(preview.content)) as photo:
        assert list(photo.size) == plan["size"]
        photo.verify()
    monkeypatch.setattr(
        reconstruct, "build_plan", lambda *a, **kw: pytest.fail("Repeated inference")
    )
    assert client.post("/v001", files=payload).json() == plan
    retry = client.post(HOMES, files={"file": ("new-name.jpg", data)}, data=HOME)
    assert retry.json() == unit
    assert client.get(HOMES).json() == [unit]

    upstairs = client.post(HOMES, files=payload, data={**HOME, "floor": "8"}).json()
    house = client.post(
        HOMES,
        files=payload,
        data={**HOME, "buildingId": "b16", "kind": "house", "floor": "1"},
    ).json()
    assert house["kind"] == "house" and house["floor"] == 1
    assert len({unit["id"], upstairs["id"], house["id"]}) == 3
    assert client.get("/v001").json() == [plan]
    assert client.get("/scenes").json() == []
    with TestClient(api.app) as reopened:
        assert reopened.get(HOMES).json() == sorted(
            [unit, upstairs, house], key=lambda home: home["id"]
        )
        v004.MAP.write_text(json.dumps({"buildings": [{"id": "b16"}]}))
        assert reopened.get(HOMES).json() == [house]


@pytest.mark.parametrize(
    "invalid",
    [
        {"title": "  "},
        {"title": "x" * 65},
        {"kind": "office"},
        {"kind": "house", "floor": "2"},
        {"floor": "0"},
        {"floor": "41"},
        {"floor": "1.5"},
        {"buildingId": "b404"},
    ],
)
def test_bad_listing_rejected_before_processing(client, monkeypatch, invalid):
    monkeypatch.setattr(
        reconstruct,
        "store_plan",
        lambda *a, **kw: pytest.fail("Unnecessary processing"),
    )
    response = client.post(HOMES, data={**HOME, **invalid}, files={"file": ("x.jpg", b"jpg")})
    assert response.status_code == 422
    assert client.get(HOMES).json() == []


def test_only_stitched_panoramas_are_publishable_even_with_cached_photo(client, monkeypatch):
    square = (reconstruct.ROOT / "samples/originals/studio.jpg").read_bytes()
    payload = {"file": ("studio.jpg", square)}
    response = client.post(HOMES, data=HOME, files=payload)
    assert response.status_code == 422 and "stitched 2:1" in response.json()["detail"]
    assert client.get("/v001").json() == []
    assert client.post("/v001", files=payload).json()["panorama"] is False
    assert client.post(HOMES, data=HOME, files=payload).status_code == 422
    monkeypatch.setattr(api, "LIMIT", 10)
    assert client.post(HOMES, data=HOME, files=payload).status_code == 413
    assert client.get(HOMES).json() == []


def test_interrupted_inference_cannot_publish_a_home(client, monkeypatch):
    def fail(*args, preview, **kwargs):
        preview.write_bytes(b"partial")
        raise RuntimeError("interrupted")

    monkeypatch.setattr(reconstruct, "build_plan", fail)
    source = (reconstruct.ROOT / "samples/originals/villa.jpg").read_bytes()
    with pytest.raises(RuntimeError, match="interrupted"):
        client.post(HOMES, files={"file": ("villa.jpg", source)}, data=HOME)
    assert client.get(HOMES).json() == []
    assert not v004.STORE.exists()
    assert list(reconstruct.STORE.iterdir()) == []


def test_reimport_upgrades_shared_offline_plan_without_moving_pins(client, monkeypatch):
    data = (reconstruct.ROOT / "samples/originals/daylight.jpg").read_bytes()
    payload = {"file": ("daylight.jpg", data)}
    available = False
    calls = []

    def build(image, panorama, *, key, photo, preview, **kwargs):
        calls.append(key)
        preview.write_bytes(b"preview")
        plan = {"id": key, "photo": photo, "panorama": panorama, "version": 1}
        if available:
            return {**plan, "version": reconstruct.PLAN_VERSION}
        return {**plan, "fallbackFor": reconstruct.PLAN_VERSION}

    monkeypatch.setattr(reconstruct, "build_plan", build)
    monkeypatch.setattr(reconstruct, "grounding_session", lambda: object() if available else None)
    a = client.post(HOMES, files=payload, data=HOME).json()
    b = client.post(HOMES, files=payload, data={**HOME, "floor": 8}).json()
    assert len(calls) == 1
    available = True
    upgraded = client.post("/v001", files=payload).json()
    assert upgraded["version"] == reconstruct.PLAN_VERSION
    assert upgraded["photo"] == a["plan"]["photo"]
    assert client.post(HOMES, files=payload, data=HOME).json()["id"] == a["id"]
    assert calls == [upgraded["id"]] * 2
    pins = client.get(HOMES).json()
    assert sorted(item["id"] for item in pins) == sorted([a["id"], b["id"]])
    assert all(item["plan"] == upgraded for item in pins)
