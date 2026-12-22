"""Build the furnished room plans for the sample gallery and local imports.

Run `python -m backend.v001.reconstruct` from the project root to rebuild the gallery.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from collections.abc import Callable
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock

import numpy as np
from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.responses import FileResponse
from PIL import Image

from ..depth import estimate
from ..model import mesh
from .architecture import segment
from .detect import detect
from .grounding import proposals
from .grounding import session as grounding_session
from .layout import build_layout

ROOT = Path(__file__).resolve().parents[2]
GALLERY = ROOT / "public/rebuilt"
PLAN_VERSION = 2
# Keep both generations of imports isolated, including in browser test runs.
STORE = (
    Path(os.environ["ROAM_UPLOAD_DIR"]) / "v001"
    if "ROAM_UPLOAD_DIR" in os.environ
    else ROOT / "backend/v001_store"
)
_lock = Lock()


def _scalar(value):
    if isinstance(value, np.generic):
        return value.item()
    raise TypeError(f"Unexpected plan value: {type(value).__name__}")


def _json(data):
    return json.dumps(data, allow_nan=False, default=_scalar, separators=(",", ":"))


def build_plan(
    image: Image.Image,
    panorama: bool,
    *,
    key: str,
    title: str,
    photo: str,
    preview: Path,
    previous: list | None = None,
) -> dict:
    """Analyze one RGB capture and save the exact view used for mask alignment."""
    image.thumbnail((2048, 1024))
    instances = detect(image, panorama)
    classes, probabilities = segment(image, panorama)
    depth = estimate(image, panorama)
    fixtures = proposals(image)
    layout = build_layout(image, panorama, depth, classes, probabilities, instances, fixtures)
    if previous is None:
        previous = mesh(depth, panorama)[3]
    image.save(preview, "JPEG", quality=94)
    revision = (
        {"version": PLAN_VERSION}
        if grounding_session() is not None
        else {"version": 1, "fallbackFor": PLAN_VERSION}
    )
    return {
        "id": key,
        **revision,
        "title": title,
        "photo": photo,
        "size": list(image.size),
        "panorama": panorama,
        "previous": previous,
        **layout,
    }


def build():
    scenes = json.loads((ROOT / "public/scenes/index.json").read_text())
    GALLERY.mkdir(parents=True, exist_ok=True)
    plans = []
    with TemporaryDirectory(dir=GALLERY, prefix=".building-") as tmp:
        out = Path(tmp)
        for scene in scenes:
            key = scene["id"]
            # A square photo also has an extended panorama in the original
            # gallery. Compare against the boundary from the real crop.
            capture = scene.get("capture", scene["room"])
            with Image.open(ROOT / f"samples/originals/{key}.jpg") as source:
                image = source.convert("RGB")
            plan = build_plan(
                image,
                capture["panorama"],
                key=key,
                title=scene["title"],
                photo=f"/rebuilt/{key}.jpg",
                preview=out / f"{key}.jpg",
                previous=capture["boundary"],
            )
            plans.append(plan)
            print(plan["title"], len(plan["objects"]), "objects", flush=True)
        index = out / "index.json"
        index.write_text(_json(plans) + "\n")
        for photo in out.glob("*.jpg"):
            photo.replace(GALLERY / photo.name)
        index.replace(GALLERY / index.name)


def store_plan(
    raw: bytes,
    filename: str | None,
    decode: Callable[[bytes], tuple[Image.Image, bool]],
    *,
    require_panorama: bool = False,
) -> dict:
    """Use one content-addressed room and one inference lock across the viewers."""
    key = hashlib.sha256(raw).hexdigest()[:24]
    target = STORE / key
    with _lock:
        if target.exists():
            cached = json.loads((target / "plan.json").read_text())
            if require_panorama and not cached["panorama"]:
                raise HTTPException(422, "Use a stitched 2:1 panorama for this home.")
            # Reuse a reduced plan while offline, but upgrade it on the next
            # submission once the optional model becomes available.
            if cached.get("version") == PLAN_VERSION or (
                cached.get("fallbackFor") == PLAN_VERSION and grounding_session() is None
            ):
                return cached
        image, panorama = decode(raw)
        if require_panorama and not panorama:
            raise HTTPException(422, "Use a stitched 2:1 panorama for this home.")
        STORE.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=STORE, prefix=".building-") as tmp:
            out = Path(tmp)
            plan = build_plan(
                image,
                panorama,
                key=key,
                title=Path(filename or "Untitled").stem.strip()[:48] or "Untitled",
                photo=f"/service/v001/{key}/photo.jpg",
                preview=out / "photo.jpg",
            )
            data = _json(plan)
            (out / "plan.json").write_text(data)
            if target.exists():
                # Reimporting pre-upgrade content refreshes its layout without
                # exposing a partially written file or changing any photo URLs.
                (out / "plan.json").replace(target / "plan.json")
            else:
                out.rename(target)
        return json.loads(data)


def routes(
    read_upload: Callable[[UploadFile], bytes],
    decode: Callable[[bytes], tuple[Image.Image, bool]],
) -> APIRouter:
    """Share the original upload limits, file formats and camera validation."""
    router = APIRouter(prefix="/v001")

    @router.get("")
    def imports():
        return [json.loads(file.read_text()) for file in sorted(STORE.glob("[0-9a-f]*/plan.json"))]

    @router.get("/{key}/photo.jpg")
    def photo(key: str):
        path = STORE / key / "photo.jpg"
        if not re.fullmatch(r"[0-9a-f]{24}", key) or not path.is_file():
            raise HTTPException(404, "Unknown room photo.")
        return FileResponse(path, media_type="image/jpeg")

    @router.post("")
    def import_room(file: UploadFile):
        return store_plan(read_upload(file), file.filename, decode)

    return router


if __name__ == "__main__":
    build()
