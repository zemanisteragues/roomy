import json
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from backend import api, neighborhoods, v007
from backend.v001 import reconstruct


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(v007, "STORE", tmp_path / "suite")
    monkeypatch.setattr(reconstruct, "STORE", tmp_path / "rooms")
    source = json.loads((reconstruct.ROOT / "public/rebuilt/index.json").read_text())
    for i, name in enumerate(["a", "b", "c"]):
        plan = source[i]
        plan["id"] = name * 24
        path = reconstruct.STORE / plan["id"]
        path.mkdir(parents=True)
        (path / "plan.json").write_text(json.dumps(plan))
    with TestClient(api.app) as c:
        yield c


def payload():
    return {
        "title": "The Flat",
        "kind": "apartment",
        "floor": 4,
        "buildingId": "b99154",
        "rooms": [
            {"name": "Kitchen", "capture": "a" * 24, "x": 0.25, "y": 0.5},
            {"name": "Bedroom", "capture": "b" * 24, "x": 0.75, "y": 0.3, "parent": 0},
        ],
    }


def test_suite(client):
    image = BytesIO()
    Image.new("RGB", (1000, 500), "white").save(image, format="PNG")
    d = client.post("/v007/drawings", files={"file": ("layout.png", image.getvalue())})
    d.raise_for_status()
    assert (
        client.get(d.json()["url"].removeprefix("/service")).headers["content-type"]
        == "image/png"
    )
    item = payload()
    item["drawing"] = d.json()["id"]
    item["width"] = 16
    item["rooms"][0]["bounds"] = [0, 0.1, 0.5, 0.9]
    h = client.post("/v007/homes", json=item)
    h.raise_for_status()
    saved = h.json()
    assert len(saved["layout"]["rooms"]) == 2
    assert saved["layout"]["width"] == 16
    a, _, b, _ = saved["plan"]["boundary"]
    assert b[0] - a[0] == pytest.approx(8)
    assert b[1] - a[1] == pytest.approx(6.4)
    assert client.post("/v007/homes", json=item).json() == saved
    assert client.get("/v007/homes").json() == [saved]
    item["rooms"][1]["name"] = "Office"
    edit = client.put("/v007/homes/" + saved["id"], json=item)
    edit.raise_for_status()
    assert edit.json()["id"] == saved["id"]
    assert client.get("/v007/homes").json()[0]["layout"]["rooms"][1]["name"] == "Office"
    item["buildingId"] = "unknown"
    assert client.put("/v007/homes/" + saved["id"], json=item).status_code == 422
    assert client.post("/v007/homes", json=item).status_code == 422


def test_detected_rooms_survive_save_and_reload(client):
    # Exercise the upload's white matte and 2400 px resize on a 2:1 drawing.
    image = Image.new("RGBA", (3000, 1500))
    draw = ImageDraw.Draw(image)
    draw.rectangle((150, 120, 2850, 1380), outline="black", width=30)
    draw.line((1650, 120, 1650, 680), fill="black", width=30)
    draw.line((1650, 860, 1650, 1380), fill="black", width=30)
    data = BytesIO()
    image.save(data, format="PNG")
    upload = client.post(
        "/v007/drawings", files={"file": ("plan.png", data.getvalue())}
    )
    upload.raise_for_status()
    drawing = upload.json()
    areas = drawing["areas"]
    assert len(areas) == 2
    assert areas[0]["bounds"] == pytest.approx([0.06, 0.1, 0.545, 0.9], abs=0.005)
    item = dict(payload(), drawing=drawing["id"], width=16)
    for room, area in zip(item["rooms"], areas):
        room.update({k: area[k] for k in ("x", "y", "bounds")})
    saved = client.post("/v007/homes", json=item)
    saved.raise_for_status()
    v007.analyze_drawing.cache_clear()
    assert client.get("/v007/homes").json() == [saved.json()]
    layout = saved.json()["layout"]
    assert layout["areas"] == areas
    for room, area in zip(layout["rooms"], areas, strict=True):
        assert all(room[k] == area[k] for k in ("x", "y", "bounds"))
        left, top, right, bottom = area["bounds"]
        (x, z), _, (u, v), _ = room["plan"]["boundary"]
        assert u - x == pytest.approx(16 * (right - left))
        assert v - z == pytest.approx(8 * (bottom - top))


def test_suite_validation(client):
    assert (
        client.post("/v007/drawings", files={"file": ("floor.png", b"bad")}).status_code
        == 422
    )
    assert client.get("/v007/drawings/wrong").status_code == 404
    for change in (
        {"parent": 1},
        {"parent": None},
        {"capture": "f" * 24},
        {"capture": "c" * 24},
        {"capture": "../../private"},
        {"x": 1.1},
        {"name": " "},
        {"bounds": [0, 0, 0.2, 0.2]},
    ):
        item = payload()
        item["rooms"][1].update(change)
        assert client.post("/v007/homes", json=item).status_code == 422
    assert client.get("/v007/homes").json() == []


def test_detail_tiles(client):
    assert client.get("/v007/tiles/999/1").status_code == 404
    tile = client.get("/v007/tiles/-18/-22")
    tile.raise_for_status()
    assert len(tile.json()) > 0
    assert tile.content == neighborhoods.build(-18, -22)
