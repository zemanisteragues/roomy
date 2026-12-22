"""The expanded owner map reuses uploaded rooms from the earlier district."""

import json

from fastapi.testclient import TestClient

from backend import api, v004
from backend.v001 import reconstruct


def test_larger_map_shares_photos_and_checks_its_own_buildings(tmp_path, monkeypatch):
    old = {b["id"] for b in json.loads(v004.MAP.read_text())["buildings"]}
    new = {b["id"] for b in json.loads(v004.EXPANDED_MAP.read_text())["buildings"]}
    assert old < new
    monkeypatch.setattr(v004, "STORE", tmp_path / "homes")
    monkeypatch.setattr(reconstruct, "STORE", tmp_path / "plans")
    demo = json.loads((reconstruct.ROOT / "public/rebuilt/index.json").read_text())[0]
    monkeypatch.setattr(reconstruct, "store_plan", lambda *args, **kwargs: demo)
    with TestClient(api.app) as client:

        def post(version, building):
            return client.post(
                f"/{version}/homes",
                files={"file": ("tour.jpg", b"photo")},
                data={
                    "title": "Window seat",
                    "kind": "apartment",
                    "floor": 4,
                    "buildingId": building,
                },
            )

        previous = post("v004", "b99154")
        previous.raise_for_status()
        assert client.get("/v005/homes").json() == [previous.json()]
        outside = sorted(new - old)[0]
        assert post("v004", outside).status_code == 422
        assert post("v005", "missing").status_code == 422
        response = post("v005", outside)
        response.raise_for_status()
        assert response.json()["buildingId"] == outside
        campus = post("v005", "b25431")
        campus.raise_for_status()
        assert post("v004", "b25431").status_code == 422
        assert client.get("/v004/homes").json() == [previous.json()]
        assert {h["buildingId"] for h in client.get("/v005/homes").json()} == {
            "b99154",
            outside,
            "b25431",
        }
