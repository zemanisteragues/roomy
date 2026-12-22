"""Instance segmentation of room furnishings in the source photo's pixel space.

Model: Ultralytics YOLO11m-seg trained on COCO, AGPL-3.0, exported to ONNX
by Mobilint. Model card: https://huggingface.co/mobilint/YOLO11m-seg
Only the checkpoint is downloaded. All input photos stay local to the backend.
"""

from __future__ import annotations

import hashlib
import math
import tempfile
import threading
from collections.abc import Iterable, Iterator
from functools import lru_cache
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

from ..depth import _sample, field_of_view

MODEL_PATH = Path(__file__).resolve().parents[1] / "models/yolo11m-seg.onnx"
MODEL_URL = (
    "https://huggingface.co/mobilint/YOLO11m-seg/"
    "resolve/957a808ae1b98229ea90a2bdc8c3eefa4a057062/yolo11m-seg.onnx"
)
MODEL_SHA256 = "4de4022753f22266a80d361ae0a777a82be4d16286b68b1d9e1ba92b030d3c96"
_LOCK = threading.Lock()
SIZE = 640
Proposal = tuple[str, float, np.ndarray]
LABELS = {
    13: "bench",
    56: "chair",
    57: "sofa",
    58: "plant",
    59: "bed",
    60: "table",
    62: "tv",
    63: "laptop",
    68: "microwave",
    69: "oven",
    72: "fridge",
    75: "vase",
}
# Transparent tabletops have weaker outlines than upholstered furniture.
# Require strong evidence for beds, often confused with sofa cushions.
THRESHOLDS = {"chair": 0.27, "sofa": 0.30, "table": 0.20, "plant": 0.25, "bed": 0.65, "vase": 0.32}


def fetch_model() -> Path:
    """Validate a pinned checkpoint on every process's first use."""
    if MODEL_PATH.is_file():
        if hashlib.sha256(MODEL_PATH.read_bytes()).hexdigest() != MODEL_SHA256:
            raise ValueError(f"Invalid checksum. Remove {MODEL_PATH} and fetch it again.")
        return MODEL_PATH
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    with urlopen(MODEL_URL, timeout=90) as source:
        data = source.read(89_840_028 + 1)
    if hashlib.sha256(data).hexdigest() != MODEL_SHA256:
        raise ValueError("Unexpected YOLO11m checkpoint checksum.")
    with tempfile.NamedTemporaryFile(dir=MODEL_PATH.parent, delete=False) as tmp:
        tmp.write(data)
    Path(tmp.name).replace(MODEL_PATH)
    return MODEL_PATH


@lru_cache(maxsize=1)
def _session() -> ort.InferenceSession:
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    return ort.InferenceSession(str(fetch_model()), opts, providers=["CPUExecutionProvider"])


def _infer(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    tensor = np.ascontiguousarray(rgb.transpose(2, 0, 1)[None], dtype=np.float32) / 255.0
    with _LOCK:
        anchors, prototypes = _session().run(None, {"input": tensor})
    return anchors[0].T, prototypes[0]


def _segment(rgb: np.ndarray) -> Iterator[Proposal]:
    """Suppress duplicate COCO boxes before decoding their prototype masks."""
    anchors, prototypes = _infer(rgb)
    scores = anchors[:, 4:84]
    labels = np.argmax(scores, axis=1)
    conf = scores.max(axis=1)
    seen = {}
    minimum = min(THRESHOLDS.values())
    for i in np.argsort(-conf):
        if conf[i] < minimum:
            break
        label = LABELS.get(labels[i])
        if label is None or conf[i] < THRESHOLDS.get(label, 0.4):
            continue
        cx, cy, w, h = anchors[i, :4]
        x1, y1, x2, y2 = (
            np.clip([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], 0, SIZE).round().astype(int)
        )
        area = (x2 - x1) * (y2 - y1)
        if area < 100:
            continue
        for a, b, c, d in seen.setdefault(label, []):
            overlap = max(0, min(x2, c) - max(x1, a)) * max(0, min(y2, d) - max(y1, b))
            if overlap > 0.45 * (area + (c - a) * (d - b) - overlap):
                break
        else:
            seen[label].append((x1, y1, x2, y2))
            logits = anchors[i, 84:] @ prototypes.reshape((32, -1))
            logits = Image.fromarray(logits.reshape(160, 160))
            full = np.asarray(logits.resize((SIZE, SIZE), Image.Resampling.BILINEAR))
            mask = np.zeros((SIZE, SIZE), dtype=bool)
            mask[y1:y2, x1:x2] = full[y1:y2, x1:x2] > 0
            if mask.sum() >= area * 0.10:
                yield label, float(conf[i]), mask


def _letterbox(image: Image.Image) -> Iterator[Proposal]:
    """A full-frame pass preserves the outline of objects wider than one view."""
    padded = ImageOps.pad(image, (SIZE, SIZE), color=(114, 114, 114))
    w, h = image.size
    frame_h, frame_w = round(SIZE * h / max(w, h)), round(SIZE * w / max(w, h))
    left = round((SIZE - frame_w) / 2)
    top = round((SIZE - frame_h) / 2)
    for label, score, mask in _segment(np.asarray(padded)):
        raw = Image.fromarray(mask[top : top + frame_h, left : left + frame_w])
        yield label, score, np.asarray(raw.resize(image.size, Image.Resampling.NEAREST))


def _perspective(
    rgb: np.ndarray, panorama: bool, heading: float, pitch: float, half: float
) -> Iterator[Proposal]:
    """Project a tangent view and map detections back via the inverse rotation."""
    h, w = rgb.shape[:2]
    angle_x, angle_y = field_of_view(w / h, panorama)
    axis = ((np.arange(SIZE, dtype=np.float32) + 0.5) * 2 / SIZE - 1) * math.tan(half)
    cp, sp = math.cos(pitch), math.sin(pitch)
    x, y, z = axis, axis[:, None] * cp + sp, cp - axis[:, None] * sp
    lon = np.arctan2(x, z) + heading
    lat = np.arctan2(y, np.hypot(z, x))
    view = _sample(
        rgb, (lon / angle_x + 0.5) * w - 0.5, (lat / angle_y + 0.5) * h - 0.5, wrap=panorama
    )

    # The inverse map wraps in longitude only. A seam-straddling object
    # remains one instance even when its pixels occupy both image edges.
    longitude = ((np.arange(w, dtype=np.float32) + 0.5) / w - 0.5) * angle_x - heading
    latitude = (((np.arange(h, dtype=np.float32) + 0.5) / h - 0.5) * angle_y)[:, None]
    x = np.cos(latitude) * np.sin(longitude)
    y = np.sin(latitude)
    z = np.cos(latitude) * np.cos(longitude)
    forward = cp * z + sp * y
    factor = SIZE / 2 / math.tan(half) / np.maximum(forward, 1e-6)
    u, v = x * factor + SIZE / 2, (cp * y - sp * z) * factor + SIZE / 2
    inside = (forward > 0) & (u >= 0) & (u < SIZE) & (v >= 0) & (v < SIZE)
    index = v[inside].astype(int) * SIZE + u[inside].astype(int)
    for label, score, mask in _segment(view):
        projected = np.zeros((h, w), dtype=bool)
        projected[inside] = mask.ravel()[index]
        yield label, score, projected


def _views(image: Image.Image, panorama: bool) -> Iterator[Proposal]:
    yield from _letterbox(image)
    aspect = image.width / image.height
    angle_x, angle_y = field_of_view(aspect, panorama)
    rgb = np.asarray(image)
    if panorama:
        # Tilt the cameras toward the floor to include nearby furniture.
        for i in range(8):
            yield from _perspective(rgb, True, i * math.pi / 4, math.radians(21), math.radians(49))
    elif aspect > 2:
        limit = (angle_x - angle_y) / 2
        for heading in np.linspace(-limit, limit, 4):
            yield from _perspective(rgb, False, float(heading), 0.0, angle_y / 2)
    else:
        yield from _perspective(rgb, False, 0.0, 0.0, angle_x / 2)


def _merge(proposals: Iterable[Proposal]) -> list[dict]:
    """Mask-level suppression on the shared photo grid, including cropped duplicates.

    NMS over boxes alone would collapse chairs at a table overlapping in depth
    and cannot compare two detections split by the panorama seam.
    """
    # The seating class is ambiguous in partial views of an upholstered sofa.
    family = {
        "bed": "seat",
        "sofa": "seat",
        "chair": "seat",
        "bench": "seat",
        "tv": "screen",
        "laptop": "screen",
    }
    rows = []
    for label, score, mask in proposals:
        area = int(np.count_nonzero(mask))
        if area < max(30, mask.size * 0.00048):
            continue
        rows.append((label, score, area, mask))

    # Prefer large, complete silhouettes over tighter crops whose confidence
    # scores can be higher even when just one end of an object was visible.
    def key(row):
        name, score, area, _ = row
        return score * (area**0.3) * (0.72 if name == "bed" else 1.0)

    keep = []
    for label, score, area, mask in sorted(rows, key=key, reverse=True):
        for candidate in keep:
            name = candidate["label"]
            if family.get(name, name) != family.get(label, label):
                continue
            joint = np.count_nonzero(mask & candidate["mask"])
            other = candidate["area"]
            if joint > 0.55 * min(area, other):
                if name == label and joint > 0.4 * max(area, other):
                    candidate["mask"] = mask | candidate["mask"]
                    candidate["area"] = area + other - joint
                    candidate["score"] = max(score, candidate["score"])
                break
        else:
            keep.append({"label": label, "score": score, "mask": mask, "area": area})
    for item in keep:
        del item["area"]
    return sorted(keep, key=lambda item: item["score"], reverse=True)


def detect(image: Image.Image, panorama: bool) -> list[dict]:
    """Return furniture class, confidence and full input-resolution boolean mask."""
    source = image.convert("RGB")
    source.thumbnail((2048, 1024))
    detections = _merge(_views(source, panorama))
    if source.size != image.size:
        for detection in detections:
            mask = Image.fromarray(detection["mask"])
            detection["mask"] = np.asarray(mask.resize(image.size, Image.Resampling.NEAREST))
    return detections


if __name__ == "__main__":
    print(fetch_model())
