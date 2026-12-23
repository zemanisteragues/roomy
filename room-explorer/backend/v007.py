"""Private floor drawings and linked, independently reconstructed panoramas."""

import hashlib
import json
import math
import os
import re
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field

from .floorplan import detect_rooms
from .neighborhoods import index
from .v001 import reconstruct

STORE = (
    Path(os.getenv("ROAM_UPLOAD_DIR", reconstruct.ROOT / "backend/uploads")) / "v007"
)
KEY = r"^[0-9a-f]{24}$"


class Room(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=36)
    capture: str = Field(pattern=KEY)
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    parent: int | None = Field(default=None, ge=0, le=11)
    bounds: tuple[float, float, float, float] | None = None
    north: Literal[0, 90, 180, 270] = 0


class Home(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=64)
    kind: Literal["apartment", "house"]
    floor: int = Field(ge=1, le=40)
    buildingId: str = Field(max_length=64)
    drawing: str | None = Field(default=None, pattern=KEY)
    width: float | None = Field(default=None, ge=1, le=300)
    rooms: list[Room] = Field(min_length=1, max_length=12)


def publish(path: Path, data: bytes):
    path.parent.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=path.parent) as tmp:
        temp = Path(tmp) / path.name
        temp.write_bytes(data)
        temp.replace(path)


def key(data: bytes):
    return hashlib.sha256(data).hexdigest()[:24]


def calibrate(room, plan, width, aspect):
    """Fit horizontal dimensions only. Keep photographic evidence in source pixels."""
    if not room["bounds"]:
        return
    left, top, right, bottom = room["bounds"]
    if not (
        0 <= left < right <= 1
        and 0 <= top < bottom <= 1
        and left <= room["x"] <= right
        and top <= room["y"] <= bottom
    ):
        raise HTTPException(422, "Draw each room around its camera pin.")
    if not width:
        return
    w, d = width * (right - left), width * (bottom - top) / aspect
    if room["north"] in (90, 270):
        w, d = d, w
    if min(w, d) < 2.0 or max(w, d) > 40:
        raise HTTPException(
            422, "Check the width and outline. Each room side must be 2–40 m."
        )
    (x, z), _, (u, v), _ = plan["boundary"]
    sx, sz = w / (u - x), d / (v - z)

    def scale(p):
        return [p[0] * sx, p[1] * sz]

    plan["boundary"] = list(map(scale, plan["boundary"]))
    plan["spawn"] = scale(plan["spawn"])
    for o in plan["objects"] + plan["windows"]:
        o["x"] *= sx
        o["z"] *= sz
        c, s = math.cos(o["yaw"]), math.sin(o["yaw"])
        o["width"] *= math.hypot(sx * c, sz * s)
        if "depth" in o:
            o["depth"] *= math.hypot(sz * c, sx * s)


@lru_cache(maxsize=48)
def analyze_drawing(path: Path):
    # The filename is content-addressed. Re-open the normalized PNG so edits
    # and new uploads use the same coordinates, orientation and alpha matte.
    with Image.open(path) as paper:
        return paper.width / paper.height, detect_rooms(paper)


def linked(home: Home, identity: str):
    layout = home.model_dump()
    rooms = layout.pop("rooms")
    drawing = layout.pop("drawing")
    width = layout.pop("width")
    aspect, areas = 1.55, []
    if drawing:
        path = STORE / "drawings" / (drawing + ".png")
        if not path.is_file():
            raise HTTPException(422, "Re-upload the missing floor plan.")
        aspect, areas = analyze_drawing(path)
    for i, room in enumerate(rooms):
        parent = room.pop("parent")
        if (i == 0 and parent is not None) or (
            i > 0 and (parent is None or parent >= i)
        ):
            raise HTTPException(422, "Connect each new room to an earlier room.")
        if not room["name"].isprintable():
            raise HTTPException(422, "Use a printable room name.")
        room["parent"] = parent
        source = reconstruct.STORE / room.pop("capture") / "plan.json"
        if not source.is_file():
            raise HTTPException(422, "Re-import the missing room photo.")
        plan = json.loads(source.read_text())
        if not plan["panorama"]:
            raise HTTPException(422, "Each room needs a stitched 2:1 panorama.")
        calibrate(room, plan, width, aspect)
        room["plan"] = plan
    return {
        **layout,
        "id": "suite-" + identity,
        "plan": rooms[0]["plan"],
        "layout": {
            "drawing": f"/service/v007/drawings/{drawing}" if drawing else None,
            "rooms": rooms,
            "areas": areas,
            "width": width,
        },
    }


def routes(read_upload, decode):
    router = APIRouter(prefix="/v007")

    @router.post("/drawings")
    def upload_drawing(file: UploadFile):
        raw = read_upload(file)
        try:
            with Image.open(BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as im:
                if im.width * im.height > 48_000_000 or min(im.size) < 100:
                    raise ValueError()
                im.thumbnail((2400, 2400))
                im = ImageOps.exif_transpose(im).convert("RGBA")
                paper = Image.new("RGB", im.size, "white")
                paper.paste(im, mask=im.getchannel("A"))
                out = BytesIO()
                paper.save(out, format="PNG")
        except (OSError, ValueError, Image.DecompressionBombError):
            raise HTTPException(
                422, "Choose a JPEG, PNG or WebP floor plan, 100 px per side to 48 MP."
            ) from None
        data = out.getvalue()
        digest = key(data)
        path = STORE / "drawings" / (digest + ".png")
        publish(path, data)
        _, areas = analyze_drawing(path)
        return {"id": digest, "url": f"/service/v007/drawings/{digest}", "areas": areas}

    @router.get("/drawings/{digest}")
    def drawing(digest: str):
        path = STORE / "drawings" / (digest + ".png")
        if not re.fullmatch(KEY, digest) or not path.is_file():
            raise HTTPException(404, "Unknown floor plan.")
        return FileResponse(path, media_type="image/png")

    @router.post("/captures")
    def capture(file: UploadFile):
        return reconstruct.store_plan(
            read_upload(file), file.filename, decode, require_panorama=True
        )

    @router.post("/homes")
    def save(home: Home):
        if home.buildingId not in index()[1]:
            raise HTTPException(422, "Choose an address on the Boston map.")
        if not home.title.isprintable() or (home.kind == "house" and home.floor != 1):
            raise HTTPException(422, "Check the title and use floor 1 for a house.")
        raw = home.model_dump_json().encode()
        digest = key(raw)
        result = linked(home, digest)
        path = STORE / "homes" / (digest + ".json")
        # A saved home may have been edited since this upload. Never roll
        # those edits back on a retry of the original request.
        if path.is_file():
            return linked(Home.model_validate_json(path.read_bytes()), digest)
        publish(path, raw)
        return result

    @router.put("/homes/{identity}")
    def replace(identity: str, home: Home):
        name = identity.removeprefix("suite-")
        path = STORE / "homes" / (name + ".json")
        if not re.fullmatch(KEY, name) or not path.is_file():
            raise HTTPException(404, "Select an existing local home.")
        old = Home.model_validate_json(path.read_bytes())
        if (
            home.buildingId != old.buildingId
            or not home.title.isprintable()
            or (home.kind == "house" and home.floor != 1)
        ):
            raise HTTPException(422, "Check the address, title and floor.")
        result = linked(home, name)
        publish(path, home.model_dump_json().encode())
        return result

    @router.get("/homes")
    def homes():
        buildings = index()[1]
        results = []
        for path in sorted((STORE / "homes").glob("*.json")):
            try:
                home = Home.model_validate_json(path.read_bytes())
                if home.buildingId in buildings:
                    results.append(linked(home, path.stem))
            except (HTTPException, ValueError, KeyError, OSError):
                # A removed file should not hide unrelated homes.
                continue
        return results

    return router
