"""Homes attached in either earlier district also appear on the continuous map."""

import json

from fastapi.testclient import TestClient

from backend import api, v004
from backend.v001 import reconstruct


def test_boston_listing_sharing(tmp_path, monkeypatch):
    monkeypatch.setattr(v004, "STORE", tmp_path / "homes")
    monkeypatch.setattr(reconstruct, "STORE", tmp_path / "plans")
    plan = json.loads((reconstruct.ROOT / "public/rebuilt/index.json").read_text())[0]
    monkeypatch.setattr(reconstruct, "store_plan", lambda *args, **kwargs: plan)
    with TestClient(api.app) as client:

        def upload(version, building):
            return client.post(
                f"/{version}/homes",
                files={"file": ("room.jpg", b"photo")},
                data={
                    "title": "Apt 2",
                    "floor": 2,
                    "kind": "apartment",
                    "buildingId": building,
                },
            )

        upload("v005", "b99154").raise_for_status()
        upload("v005", "b25431").raise_for_status()
        upload("v006", "b5130").raise_for_status()
        assert upload("v005", "b5130").status_code == 422
        assert upload("v006", "missing").status_code == 422
        assert {i["buildingId"] for i in client.get("/v006/homes").json()} == {
            "b99154",
            "b25431",
            "b5130",
        }
