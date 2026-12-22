"""Link locally reconstructed panoramas to buildings in the Boston map."""

from __future__ import annotations

import hashlib
import json
import os
from collections.abc import Callable
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

from fastapi import APIRouter, Form, HTTPException, UploadFile
from PIL import Image

from .v001 import reconstruct

MAP = reconstruct.ROOT / "lib/v004/map.json"
EXPANDED_MAP = reconstruct.ROOT / "lib/v005/map.json"
BOSTON_MAP = reconstruct.ROOT / "public/v006/boston.json"
CAMPUS_MAP = reconstruct.ROOT / "lib/v005/campus.json"
STORE = (
    Path(os.environ["ROAM_UPLOAD_DIR"]) / "v004"
    if "ROAM_UPLOAD_DIR" in os.environ
    else reconstruct.ROOT / "backend/v004_store"
)


def _buildings(version: str) -> set[str]:
    sources = {
        "v004": (MAP,),
        "v005": (EXPANDED_MAP, CAMPUS_MAP),
        "v006": (BOSTON_MAP,),
    }[version]
    try:
        return {
            item["id"]
            for source in sources
            for item in json.loads(source.read_text())["buildings"]
        }
    except (OSError, ValueError, KeyError, TypeError):
        raise HTTPException(503, "The local building map is unavailable.") from None


def routes(
    read_upload: Callable[[UploadFile], bytes],
    decode: Callable[[bytes], tuple[Image.Image, bool]],
    version: Literal["v004", "v005", "v006"] = "v004",
) -> APIRouter:
    router = APIRouter(prefix=f"/{version}")

    @router.get("/homes")
    def homes():
        buildings = _buildings(version)
        results = []
        for path in sorted(STORE.glob("*.json")):
            item = json.loads(path.read_text())
            # A refreshed map may exclude a previously selected building.
            if item["buildingId"] in buildings:
                # A later import can improve a room shared by several homes.
                plan_path = reconstruct.STORE / item["plan"]["id"] / "plan.json"
                if plan_path.is_file():
                    item["plan"] = json.loads(plan_path.read_text())
                results.append(item)
        return results

    @router.post("/homes")
    def add_home(
        file: UploadFile,
        building_id: str = Form(alias="buildingId"),
        title: str = Form(),
        kind: Literal["apartment", "house"] = Form(),
        floor: int = Form(ge=1, le=40),
    ):
        title = title.strip()
        if not title or len(title) > 64 or not title.isprintable():
            raise HTTPException(
                422, "Use a home name with 1 to 64 printable characters."
            )
        if kind == "house" and floor != 1:
            raise HTTPException(422, "A house has a street-level entrance on floor 1.")
        if building_id not in _buildings(version):
            raise HTTPException(422, "Select a building on the current map.")
        plan = reconstruct.store_plan(
            read_upload(file), file.filename, decode, require_panorama=True
        )
        # The same panorama can illustrate different homes. Retries of the
        # exact same listing must resolve to one pin, even if the file was renamed.
        identity = json.dumps([building_id, kind, floor, title, plan["id"]]).encode()
        key = hashlib.sha256(identity).hexdigest()[:24]
        item = {
            "id": key,
            "buildingId": building_id,
            "title": title,
            "kind": kind,
            "floor": floor,
            "plan": plan,
        }
        STORE.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=STORE, prefix=".adding-") as tmp:
            path = Path(tmp) / f"{key}.json"
            path.write_text(json.dumps(item, separators=(",", ":"), allow_nan=False))
            path.replace(STORE / path.name)
        return item

    return router
