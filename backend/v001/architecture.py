"""ADE20K SegFormer semantics on overlapping rectilinear views."""

from __future__ import annotations

import hashlib
import math
import tempfile
from functools import lru_cache
from pathlib import Path
from urllib.request import urlopen

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

from ..depth import field_of_view

WEIGHTS = Path(__file__).resolve().parents[1] / "models/rooms.onnx"
CHECKPOINT = (
    "https://huggingface.co/Xenova/segformer-b2-finetuned-ade-512-512/"
    "resolve/df795789e70f4089c8658907679c6fd2367c89a5/onnx/model.onnx"
)
DIGEST = "819c15e6af8c4de3359c1de7ab0a17d0dde495df1d16f8908a7163f8038e0fa0"


@lru_cache(maxsize=1)
def session():
    if not WEIGHTS.exists():
        WEIGHTS.parent.mkdir(exist_ok=True)
        with urlopen(CHECKPOINT, timeout=90) as stream:
            data = stream.read(110_445_328)
        if hashlib.sha256(data).hexdigest() != DIGEST:
            raise ValueError("SegFormer download did not match its checksum.")
        with tempfile.NamedTemporaryFile(dir=WEIGHTS.parent, delete=False) as f:
            f.write(data)
        Path(f.name).replace(WEIGHTS)
    if hashlib.sha256(WEIGHTS.read_bytes()).hexdigest() != DIGEST:
        raise ValueError(f"Corrupt model. Remove {WEIGHTS} and retry.")
    cfg = ort.SessionOptions()
    cfg.intra_op_num_threads = 4
    return ort.InferenceSession(str(WEIGHTS), cfg, providers=["CPUExecutionProvider"])


def segment(image: Image.Image, panorama: bool):
    """Warp semantic labels back into the camera image with no wrap on crops."""
    w, h = image.size
    rgb = np.asarray(image)
    fov, vertical = field_of_view(w / h, panorama)
    ang = min(math.radians(54), vertical / 2)
    scale = math.tan(ang)
    axis = np.linspace(-scale, scale, 512, dtype=np.float32)
    u = np.arctan(axis)
    v = np.arctan(axis[:, None] / np.sqrt(1 + axis**2))
    lon = ((np.arange(w, dtype=np.float32) + 0.5) / w - 0.5) * fov
    lat = ((np.arange(h, dtype=np.float32) + 0.5) / h - 0.5) * vertical
    angles = (
        np.arange(6) * np.pi / 3
        if panorama
        else (np.linspace(ang - fov / 2, fov / 2 - ang, 4) if w / h > 2 else [0])
    )
    labels = np.zeros((h, w), np.uint8)
    confidence = np.zeros((h, w), np.float32)
    best = np.zeros((h, w), np.float32)
    for yaw in angles:
        sx = (np.broadcast_to((u + yaw) / fov + 0.5, v.shape) * w - 0.5).astype(np.float32)
        sy = ((v / vertical + 0.5) * h - 0.5).astype(np.float32)
        crop = cv2.remap(
            rgb,
            sx,
            sy,
            cv2.INTER_LINEAR,
            borderMode=cv2.BORDER_WRAP if panorama else cv2.BORDER_REPLICATE,
        )
        x = (crop / 255.0 - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
        logits = session().run(
            None,
            {"pixel_values": np.ascontiguousarray(x.transpose(2, 0, 1)[None], dtype=np.float32)},
        )[0][0]
        prob = 1 / np.exp(logits - logits.max(0)).sum(0)
        pred = logits.argmax(0).astype(np.uint8)
        az = (lon - yaw + np.pi) % (2 * np.pi) - np.pi
        cols = np.abs(az) < ang
        a = az[cols]
        y = np.tan(lat[:, None]) / np.cos(a) / scale
        x = np.broadcast_to(np.tan(a) / scale, y.shape)
        ix = ((x + 1) * 0.5 * pred.shape[1]).astype(int).clip(0, pred.shape[1] - 1)
        iy = ((y + 1) * 0.5 * pred.shape[0]).astype(int).clip(0, pred.shape[0] - 1)
        score = prob[iy, ix]
        quality = score * np.cos(a) ** 3 * (abs(y) <= 1)
        win = quality > best[:, cols]
        labels[:, cols] = np.where(win, pred[iy, ix], labels[:, cols])
        confidence[:, cols] = np.where(win, score, confidence[:, cols])
        best[:, cols] = np.maximum(quality, best[:, cols])
    labels[best == 0] = 255
    return labels, confidence
