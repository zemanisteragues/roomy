"""Local, relative monocular depth. Metric scale is a floor-based estimate.

Depth Anything V2 Small (Apache-2.0), quantized by onnx-community.
Run `python -m backend.depth` once to populate the local model cache.
"""

from __future__ import annotations

import hashlib
import math
import tempfile
import threading
from functools import lru_cache
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import onnxruntime as ort
from PIL import Image

MODEL_PATH = Path(__file__).parent / "models" / "depth-anything-v2-small.onnx"
MODEL_URL = (
    "https://huggingface.co/onnx-community/depth-anything-v2-small/"
    "resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx"
)
MODEL_SHA256 = "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d"
EYE_HEIGHT = 1.5
PARTIAL_FOV = 100.0
WIDE_FOV = 155.0
_SIZE = 518
_HALF_FOV = math.radians(PARTIAL_FOV / 2)
_LIMIT = math.tan(_HALF_FOV)
_AXIS = np.linspace(-_LIMIT, _LIMIT, _SIZE, dtype=np.float32)
_LOCK = threading.Lock()


def fetch_model() -> Path:
    """Pin the revision and verify bytes before exposing the file to ONNX Runtime."""
    if MODEL_PATH.is_file():
        if hashlib.sha256(MODEL_PATH.read_bytes()).hexdigest() == MODEL_SHA256:
            return MODEL_PATH
        raise ValueError(f"Invalid checksum. Remove {MODEL_PATH} and run python -m backend.depth.")
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    with urlopen(MODEL_URL, timeout=60) as response:
        data = response.read(27_258_801 + 1)
    if hashlib.sha256(data).hexdigest() != MODEL_SHA256:
        raise ValueError("Unexpected Depth Anything checkpoint checksum.")
    with tempfile.NamedTemporaryFile(dir=MODEL_PATH.parent, delete=False) as tmp:
        tmp.write(data)
    Path(tmp.name).replace(MODEL_PATH)
    return MODEL_PATH


@lru_cache(maxsize=1)
def _session() -> ort.InferenceSession:
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    return ort.InferenceSession(str(fetch_model()), options, providers=["CPUExecutionProvider"])


def _infer(rgb: np.ndarray) -> np.ndarray:
    pixels = rgb / 255.0
    pixels -= np.array([0.485, 0.456, 0.406], dtype=np.float32)
    pixels /= np.array([0.229, 0.224, 0.225], dtype=np.float32)
    tensor = np.ascontiguousarray(pixels.transpose(2, 0, 1)[None], dtype=np.float32)
    # Keep concurrent requests from multiplying the inference memory footprint.
    with _LOCK:
        return _session().run(None, {"pixel_values": tensor})[0][0]


def _sample(data: np.ndarray, x: np.ndarray, y: np.ndarray, wrap: bool = False) -> np.ndarray:
    """Bilinear sampling in pixel coordinates. A panorama wraps in longitude only."""
    h, w = data.shape[:2]
    x = x.astype(np.float64) % w if wrap else x.clip(0, w - 1)
    y = y.clip(0, h - 1)
    i, j = x.astype(np.int32), y.astype(np.int32)
    ii = (i + 1) % w if wrap else np.minimum(i + 1, w - 1)
    jj = np.minimum(j + 1, h - 1)
    a, b = (x - i).astype(np.float32), (y - j).astype(np.float32)
    if data.ndim == 3:
        a, b = a[..., None], b[..., None]
    top = data[j, i] * (1 - a) + data[j, ii] * a
    bottom = data[jj, i] * (1 - a) + data[jj, ii] * a
    return top * (1 - b) + bottom * b


def _calibrate(prediction: np.ndarray, axis: np.ndarray = _AXIS) -> tuple[np.ndarray, float]:
    """A floor point on pinhole ray (x, y, 1) has inverse Z = y / eye height.

    The lower disparity quantile on each scanline rejects nearer furniture.
    A small far-plane prior stabilizes scenes with little visible floor.
    """
    band = (_AXIS > 0.58) & (_AXIS < 1.12)
    floor = np.quantile(prediction[band], 0.30, axis=1)
    bias = 0.05
    scale = np.median((axis[band] / EYE_HEIGHT - bias) / np.maximum(floor, 0.1))
    # A close wall can hide the floor completely. Limit the resulting near scale.
    scale = min(scale, 1.0 / max(np.quantile(prediction, 0.93), 0.1))
    inverse_z = prediction * float(scale) + bias
    top = np.quantile(inverse_z[band[::-1]], 0.30, axis=1)
    # A visible level ceiling should get appreciably closer toward the top
    # of the image. Avoid inventing a low ceiling over a tall outdoor opening.
    ceiling = np.median(-axis[band[::-1]] / top)
    if np.median(top[: len(top) // 3]) < 1.2 * np.median(top[-len(top) // 3 :]):
        ceiling = 7.0
    return inverse_z, float(np.clip(ceiling, 1.0, 7.0))


def field_of_view(aspect: float, panorama: bool) -> tuple[float, float]:
    """Horizontal and vertical coverage in radians. Wide crops do not wrap."""
    if panorama:
        return 2 * math.pi, math.pi
    if aspect > 2:
        return math.radians(WIDE_FOV), math.radians(WIDE_FOV / aspect)
    return 2 * _HALF_FOV, 2 * _HALF_FOV


def _depth_map(rgb: np.ndarray, panorama: bool, aspect: float) -> np.ndarray:
    h, w = rgb.shape[:2]
    angle_x, angle_y = field_of_view(aspect, panorama)
    half = min(_HALF_FOV, angle_y / 2)
    limit = math.tan(half)
    axis = np.linspace(-limit, limit, _SIZE, dtype=np.float32)
    if panorama:
        headings = [i * math.pi / 3 for i in range(6)]
    elif aspect > 2:
        # Fit tangent views within the source so neither edge wraps or repeats.
        offset = angle_x / 2 - half
        headings = np.linspace(-offset, offset, 4).tolist()
    else:
        headings = [0]
    longitude = ((np.arange(w, dtype=np.float32) + 0.5) / w - 0.5) * angle_x
    # Positive angles point down. Perspective crops share the same vertical axis.
    latitude = (((np.arange(h, dtype=np.float32) + 0.5) / h - 0.5) * angle_y)[:, None]
    u = np.arctan(axis)
    v = np.arctan(axis[:, None] / np.sqrt(1 + axis**2))
    total = np.zeros((h, w), dtype=np.float32)
    weights = np.zeros(w, dtype=np.float32)
    ceilings = []
    # Overlapping tangent views give the network straight lines even at the seam.
    for heading in headings:
        crop = _sample(
            rgb,
            ((u + heading) / angle_x + 0.5) * w - 0.5,
            (v / angle_y + 0.5) * h - 0.5,
            wrap=panorama,
        )
        inverse_z, ceiling = _calibrate(_infer(crop), axis)
        ceilings.append(ceiling)
        azimuth = (longitude - heading + math.pi) % (2 * math.pi) - math.pi
        columns = np.abs(azimuth) < half if len(headings) > 1 else slice(None)
        azimuth = azimuth[columns]
        cos_x = np.cos(azimuth)
        px = np.tan(azimuth) / limit
        py = np.tan(latitude) / (cos_x * limit)
        # Convert pinhole inverse Z to inverse *radial* distance before blending.
        inverse_r = _sample(inverse_z, (px + 1) * (_SIZE - 1) / 2, (py + 1) * (_SIZE - 1) / 2)
        inverse_r *= cos_x * np.cos(latitude)
        feather = np.cos(azimuth * math.pi / (2 * half)) ** 2 if len(headings) > 1 else 1.0
        total[:, columns] += inverse_r * feather
        weights[columns] += feather

    inverse_r = total / weights
    # Beyond the upright crops use a shared ceiling and floor, converging at the
    # poles. Above the floor horizon, foreground objects retain their parallax.
    sin_y = np.sin(latitude)
    planes = np.maximum(sin_y / EYE_HEIGHT, -sin_y / float(np.median(ceilings)))
    if panorama:
        fade = np.clip((np.abs(latitude) - _HALF_FOV) / math.radians(15), 0, 1)
        inverse_r = inverse_r * (1 - fade) + planes * fade
    inverse_r = np.maximum(inverse_r, planes)
    # Small separable tent filter suppresses high-frequency disparity ripple.
    padded = np.pad(inverse_r, ((0, 0), (1, 1)), mode="wrap" if panorama else "edge")
    smooth = (padded[:, :-2] + 2 * inverse_r + padded[:, 2:]) / 4
    padded = np.pad(smooth, ((1, 1), (0, 0)), mode="edge")
    smooth = (padded[:-2] + 2 * smooth + padded[2:]) / 4
    return np.reciprocal(np.clip(smooth, 1 / 14.0, 1 / 1.1)).astype(np.float32)


def estimate(image: Image.Image, panorama: bool) -> np.ndarray:
    """Return H×W float32 radial metres for a level panorama or a partial view."""
    source = image.convert("RGB")
    source.thumbnail((2048, 1024), Image.Resampling.LANCZOS)
    result = _depth_map(np.asarray(source), panorama, image.width / image.height)
    if source.size != image.size:
        result = np.array(Image.fromarray(result).resize(image.size, Image.Resampling.BILINEAR))
    return result


if __name__ == "__main__":
    print(fetch_model())
