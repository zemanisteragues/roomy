"""Create a textured metric approximation and a safe, single-view travel area."""

from __future__ import annotations

import json
import struct
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

from .depth import EYE_HEIGHT, estimate, field_of_view


def stabilize(inv, lat, lon, anchors):
    """Regularize vertical lines over windows, where the network sees outdoors.

    Fit a vertical envelope from horizontal depth in the middle of each column.
    For the demo panoramas use a few hand-marked wall/floor junctions instead.
    Limit the residual disparity gradients that would stretch a texture across
    disocclusions as the observer moves away from the capture centre.
    """
    cosine = np.cos(lat)
    if anchors:
        x, y = np.asarray(anchors).T
        floor_angle = np.pi * (np.interp(lon[0] / (2 * np.pi) + 0.5, x / 1774, y) / 887 - 0.5)
        walls = np.tan(floor_angle) / EYE_HEIGHT
    else:
        central = (lat[:, 0] < 0.20) & (lat[:, 0] > -0.27)
        walls = np.quantile(inv[central] / cosine[central], 0.67, axis=0)
    for _ in range(6):
        a = walls[:-1]
        walls[:-1] = (np.roll(a, 1) + 2 * a + np.roll(a, -1)) / 4
        walls[-1] = walls[0]
    ceiling = np.sin(lat) * inv[0].mean()
    room = np.maximum(walls * cosine, ceiling)
    floor = -np.sin(lat) / EYE_HEIGHT
    base = np.maximum(room, floor)
    residual = (inv - base).clip(-0.12, 0.18)
    # Low-frequency relief preserves some parallax on furniture, but does
    # not pull glass panes back to the skyline or the ceiling down to a lamp.
    for _ in range(12):
        p = np.pad(residual, 1, mode="edge")
        p[:, 0], p[:, -1] = p[:, -3], p[:, 2]
        residual = (p[1:-1, :-2] + p[1:-1, 2:] + p[:-2, 1:-1] + p[2:, 1:-1] + 4 * residual) / 8
    weight = 0.13 if anchors else 0.37
    result = np.maximum(room + weight * residual * cosine, floor)
    result[:, -1] = result[:, 0]
    return result


def mesh(depth: np.ndarray, panorama: bool, anchors=None):
    """Unproject rays. Keep a duplicate UV column on the wrap seam."""
    aspect = depth.shape[1] / depth.shape[0]
    angle_x, angle_y = field_of_view(aspect, panorama)
    w, h = (320, 160) if panorama else ((256, 112) if aspect > 2 else (144, 144))
    grid = Image.fromarray(depth).resize((w + 1, h + 1), Image.Resampling.BILINEAR)
    r = np.asarray(grid).astype(float)
    u, v = np.meshgrid(np.linspace(0, 1, w + 1), np.linspace(0, 1, h + 1))
    lon = (u - 0.5) * angle_x
    lat = (0.5 - v) * angle_y
    if panorama:
        r[:, 0] = r[:, -1] = (r[:, 0] + r[:, -1]) / 2
        r[0] = r[0].mean()
        r[-1] = EYE_HEIGHT

    # Regularize the predicted room before projecting the texture. Smooth in
    # inverse distance to keep foreground objects in front of their backgrounds.
    inv = 1 / r
    for _ in range(4):
        prev = np.pad(inv, ((1, 1), (1, 1)), mode="edge")
        if panorama:
            prev[:, 0], prev[:, -1] = prev[:, -3], prev[:, 2]
        inv = (4 * inv + prev[2:, 1:-1] + prev[:-2, 1:-1] + prev[1:-1, 2:] + prev[1:-1, :-2]) / 8
    # Flatten floor ripples and keep a small clear patch around the camera.
    plane = np.maximum(-np.sin(lat) / EYE_HEIGHT, 0)
    inv = np.where((plane > 0) & ((inv < plane * 1.14) | (lat < -1.0)), plane, inv)
    original = 1 / inv
    if panorama:
        inv = stabilize(inv, lat, lon, anchors)
    radial = 1 / inv
    horizontal = radial * np.cos(lat)
    xyz = np.stack(
        (horizontal * np.sin(lon), EYE_HEIGHT + radial * np.sin(lat), -horizontal * np.cos(lon)),
        axis=-1,
    )
    xyz[np.abs(xyz) < 1e-6] = 0
    uv = np.stack((u, v), axis=-1)
    i = np.arange((w + 1) * (h + 1)).reshape(h + 1, w + 1)[:-1, :-1]
    indices = np.stack([i, i + w + 1, i + 1, i + 1, i + w + 1, i + w + 2], -1)
    if panorama:
        # Skip the zero-area triangles on the two poles.
        indices = np.concatenate(
            [indices[0, :, 3:].ravel(), indices[1:-1].ravel(), indices[-1, :, :3].ravel()]
        )
    boundary = footprint(xyz, horizontal, panorama, original, lat)
    return xyz.reshape(-1, 3), uv.reshape(-1, 2), indices.ravel(), boundary


def footprint(xyz, horizontal, panorama, original, lat):
    """Conservative radial clearance for a small car or a standing observer."""
    if panorama:
        above_floor = (xyz[:, :, 1] > 0.09) & (xyz[:, :, 1] < 1.85)
        free = np.min(np.where(above_floor, horizontal, 12), axis=0)[:-1]
        # Keep hazards found in the raw prediction, including nearby seats
        # smoothed into the background in the renderable proxy.
        height = EYE_HEIGHT + original * np.sin(lat)
        raw = np.where((height > 0.12) & (height < 1.8), original * np.cos(lat), 12)
        free = np.minimum(free, np.min(raw, axis=0)[:-1])
        # Contract away from high distortion and apply a running minimum across
        # neighboring rays, so narrow legs and furniture are hard to cut through.
        radii = np.minimum.reduce([np.roll(free, i) for i in range(-4, 5)])[::4]
        radii = np.clip(0.72 * radii, 0.68, 4.5)
        radii = (np.roll(radii, 1) + 2 * radii + np.roll(radii, -1)) / 4
    else:
        # A crop has no evidence behind the observer.
        radii = np.full(32, 0.70)
    theta = np.linspace(-np.pi, np.pi, len(radii), endpoint=False)
    return np.stack([radii * np.sin(theta), -radii * np.cos(theta)], axis=-1).round(4).tolist()


def glb(image, positions, uv, faces):
    """Self-contained glTF 2.0, including the projected unlit RGB texture."""
    jpg = BytesIO()
    image.save(jpg, "JPEG", quality=96, subsampling=0)
    views, accessors = [], []
    binary = bytearray()

    def add(data, target=None):
        view = {"buffer": 0, "byteOffset": len(binary), "byteLength": len(data)}
        if target:
            view["target"] = target
        views.append(view)
        binary.extend(data)
        binary.extend(b"\0" * (-len(binary) % 4))

    for arr, kind in [(positions, "VEC3"), (uv, "VEC2"), (faces, "SCALAR")]:
        index = kind == "SCALAR"
        raw = arr.astype("<u2" if index else "<f4")
        accessor = {
            "bufferView": len(views),
            "componentType": 5123 if index else 5126,
            "count": len(raw),
            "type": kind,
        }
        if kind == "VEC3":
            accessor.update(min=raw.min(axis=0).tolist(), max=raw.max(axis=0).tolist())
        accessors.append(accessor)
        add(raw.tobytes(), 34963 if index else 34962)

    add(jpg.getvalue())
    doc = {
        "asset": {"version": "2.0", "generator": "Roam"},
        "extensionsUsed": ["KHR_materials_unlit"],
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [
            {
                "primitives": [
                    {"attributes": {"POSITION": 0, "TEXCOORD_0": 1}, "indices": 2, "material": 0}
                ]
            }
        ],
        "materials": [
            {
                "doubleSided": True,
                "extensions": {"KHR_materials_unlit": {}},
                "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}},
            }
        ],
        "textures": [{"source": 0, "sampler": 0}],
        "samplers": [{"wrapS": 33071, "wrapT": 33071}],
        "images": [{"bufferView": 3, "mimeType": "image/jpeg"}],
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": views,
        "accessors": accessors,
    }
    manifest = json.dumps(doc, separators=(",", ":")).encode()
    manifest += b" " * (-len(manifest) % 4)
    header = struct.pack(
        "<4sIIII", b"glTF", 2, 28 + len(manifest) + len(binary), len(manifest), 0x4E4F534A
    )
    return header + manifest + struct.pack("<I4s", len(binary), b"BIN\0") + binary


def reconstruct(image: Image.Image, path: Path, panorama: bool, depth=None, anchors=None):
    if depth is None:
        depth = estimate(image, panorama)
    pos, uv, indices, boundary = mesh(depth, panorama, anchors)
    path.write_bytes(glb(image, pos, uv, indices))
    return {
        "file": path.name,
        "panorama": panorama,
        "boundary": boundary,
        "triangles": len(indices) // 3,
        "size": list(image.size),
    }
