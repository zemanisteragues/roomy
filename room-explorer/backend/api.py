"""Loopback-only service for photos imported from the viewer."""

from __future__ import annotations

import hashlib
import json
import os
import re
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock

from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, ImageOps, UnidentifiedImageError

from .model import reconstruct
from .v001.reconstruct import routes as rebuilt_routes
from .v004 import routes as home_routes
from .v007 import routes as suite_routes
from .neighborhoods import router as neighborhood_routes

app = FastAPI(title="Roam reconstruction")
STORE = Path(os.environ.get("ROAM_UPLOAD_DIR", Path(__file__).parent / "uploads"))
LIMIT = 25 * 1024 * 1024
lock = Lock()


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/scenes")
def scenes():
    return [json.loads(file.read_text()) for file in sorted(STORE.glob("[0-9a-f]*/scene.json"))]


@app.get("/scenes/{key}/{asset}")
def asset(key: str, asset: str):
    path = STORE / key / asset
    if (
        not re.fullmatch(r"[a-f0-9]{24}", key)
        or asset not in ("room.glb", key + ".jpg")
        or not path.is_file()
    ):
        raise HTTPException(404, "Unknown scene asset.")
    return FileResponse(
        path, media_type="model/gltf-binary" if asset.endswith(".glb") else "image/jpeg"
    )


def decode(data):
    try:
        with Image.open(BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as source:
            w, h = source.size
            if w * h > 80_000_000 or min(w, h) < 256:
                raise HTTPException(422, "Use a picture of 256 px or more per side, up to 80 MP.")
            source.draft("RGB", (4096, 2048))
            image = ImageOps.exif_transpose(source).convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(422, "Choose a valid JPEG, PNG or WebP image.") from None
    ratio = image.width / image.height
    panorama = abs(ratio - 2) <= 0.03
    wide = 2.1 <= ratio <= 3
    if not panorama and not wide and abs(ratio - 1) > 0.02:
        raise HTTPException(
            422,
            "Use a stitched 2:1 panorama, a square view or a 2.1:1 to 3:1 wide crop.",
        )
    image.thumbnail((4096 if panorama or wide else 2048, 2048))
    return image, panorama


def read_upload(file: UploadFile) -> bytes:
    if file.size and file.size > LIMIT:
        raise HTTPException(413, "Choose an image smaller than 25 MB.")
    raw = file.file.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise HTTPException(413, "Choose an image smaller than 25 MB.")
    return raw


app.include_router(rebuilt_routes(read_upload, decode))
app.include_router(neighborhood_routes)
app.include_router(suite_routes(read_upload, decode))
app.include_router(home_routes(read_upload, decode))
app.include_router(home_routes(read_upload, decode, "v005"))
app.include_router(home_routes(read_upload, decode, "v006"))


@app.post("/scenes")
def create(file: UploadFile):
    raw = read_upload(file)
    key = hashlib.sha256(raw).hexdigest()[:24]
    target = STORE / key
    with lock:
        if target.exists():
            return json.loads((target / "scene.json").read_text())
        image, panorama = decode(raw)
        STORE.mkdir(exist_ok=True)
        with TemporaryDirectory(dir=STORE, prefix=".building-") as tmp:
            out = Path(tmp)
            model = reconstruct(image, out / "room.glb", panorama)
            name = Path(file.filename or "Untitled").stem.strip()[:48] or "Untitled"
            record = {
                "id": key,
                "title": name,
                "heading": 0,
                "room": model,
                "base": f"/service/scenes/{key}/",
            }
            image.thumbnail((400, 240))
            image.save(out / (key + ".jpg"), quality=90)
            (out / "scene.json").write_text(json.dumps(record))
            out.rename(target)
    return record
