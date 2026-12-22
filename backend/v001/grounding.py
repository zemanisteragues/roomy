"""One full-frame Grounding DINO pass for fixtures missing from the COCO vocabulary.

Only weights are downloaded. The fixed English queries use the accompanying
BERT vocabulary at the same pinned revision, so no tokenizer runtime is needed.
"""

from __future__ import annotations

import hashlib
import logging
import tempfile
from functools import lru_cache
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import onnxruntime as ort
from PIL import Image

MODEL = Path(__file__).resolve().parents[1] / "models/grounding-dino-tiny-int8.onnx"
REVISION = "ff690b0a8050566c290287545bd059350f3e9096"
URL = f"https://huggingface.co/onnx-community/grounding-dino-tiny-ONNX/resolve/{REVISION}/onnx/model_quantized.onnx"
SHA256 = "70bf2d3310d1ae73769c96a71e00cbf2861eb33a1f4d97d84a108a7bf02c03c9"
SIZE = 203_824_675
WORDS = {
    "lamp": [10437],
    "wall painting": [2813, 4169],
    "mirror": [5259],
    "counter": [4675],
    "console table": [10122, 2795],
    "chandelier": [9212, 9247, 3771],
}


def fetch_model():
    if MODEL.exists():
        with MODEL.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != SHA256:
                raise ValueError(f"Invalid checkpoint {MODEL}. Remove it and fetch it again.")
        return MODEL
    MODEL.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=MODEL.parent) as tmp:
        path = Path(tmp) / MODEL.name
        digest = hashlib.sha256()
        with urlopen(URL, timeout=90) as stream, path.open("wb") as f:
            while chunk := stream.read(1024 * 1024):
                if f.tell() + len(chunk) > SIZE:
                    raise ValueError("Oversized Grounding DINO checkpoint")
                digest.update(chunk)
                f.write(chunk)
        if digest.hexdigest() != SHA256:
            raise ValueError("Unexpected Grounding DINO checkpoint checksum")
        path.replace(MODEL)
    return MODEL


@lru_cache(maxsize=1)
def session():
    cfg = ort.SessionOptions()
    cfg.intra_op_num_threads = 4
    try:
        path = fetch_model()
    except OSError as exc:
        logging.getLogger(__name__).warning(
            "Grounding DINO unavailable, using YOLO and SegFormer only. %s", exc
        )
        return None
    return ort.InferenceSession(str(path), cfg, providers=["CPUExecutionProvider"])


def proposals(image: Image.Image):
    model = session()
    if model is None:
        return []
    tokens = [101]
    slices = {}
    for phrase, ids in WORDS.items():
        slices[phrase] = slice(len(tokens), len(tokens) + len(ids))
        tokens.extend([*ids, 1012])
    ids = np.array([[*tokens, 102]], np.int64)
    rgb = np.asarray(image.resize((800, 800), Image.Resampling.BILINEAR))
    x = (rgb / 255.0 - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    logits, boxes = model.run(
        None,
        {
            "pixel_values": np.ascontiguousarray(x.transpose(2, 0, 1)[None], dtype=np.float32),
            "pixel_mask": np.ones((1, 800, 800), np.int64),
            "input_ids": ids,
            "token_type_ids": np.zeros_like(ids),
            "attention_mask": np.ones_like(ids),
        },
    )
    scores = np.stack([logits[0, :, part].max(1) for part in slices.values()], axis=1)
    scores = 1 / (1 + np.exp(-scores.clip(-60, 60)))
    results = []
    for k in np.argsort(-scores.max(1)):
        score = float(scores[k].max())
        if score < 0.23:
            break
        name = list(slices)[scores[k].argmax()]
        x, y, w, h = boxes[0, k]
        box = np.clip([x - w / 2, y - h / 2, x + w / 2, y + h / 2], 0, 1)
        left, top, right, bottom = np.rint(box * [*image.size, *image.size]).astype(int)
        if (right - left) * (bottom - top) >= 0.001 * image.width * image.height:
            results.append((name, score, (left, top, right, bottom)))
    return results
