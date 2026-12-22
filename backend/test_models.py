"""Rebuild the sample catalogue in isolation and inspect the actual GLB payloads."""

import json
import struct
from io import BytesIO

import numpy as np
from PIL import Image

from backend import build, model


def read_glb(path):
    data = path.read_bytes()
    magic, version, length, json_size, kind = struct.unpack_from("<4sIII4s", data)
    assert (magic, version, length, kind) == (b"glTF", 2, len(data), b"JSON")
    assert json_size % 4 == 0
    doc = json.loads(data[20 : 20 + json_size])
    assert doc["asset"]["version"] == "2.0"
    binary_size, kind = struct.unpack_from("<I4s", data, 20 + json_size)
    binary = memoryview(data)[28 + json_size :]
    assert kind == b"BIN\0"
    assert binary_size == len(binary) == doc["buffers"][0]["byteLength"]

    def view(index):
        spec = doc["bufferViews"][index]
        start, size = spec["byteOffset"], spec["byteLength"]
        assert spec["buffer"] == 0 and start % 4 == 0 and start + size <= len(binary)
        return binary[start : start + size]

    def unpack(index, kind):
        a = doc["accessors"][index]
        assert a["type"] == kind
        assert a["componentType"] == (5123 if kind == "SCALAR" else 5126)
        values = np.frombuffer(view(a["bufferView"]), "<u2" if kind == "SCALAR" else "<f4")
        size = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[kind]
        values = values.reshape(a["count"], size)
        assert np.isfinite(values).all()
        if kind == "VEC3":
            np.testing.assert_allclose(values.min(axis=0), a["min"])
            np.testing.assert_allclose(values.max(axis=0), a["max"])
        return values

    node = doc["nodes"][doc["scenes"][doc["scene"]]["nodes"][0]]
    primitive = doc["meshes"][node["mesh"]]["primitives"][0]
    assert primitive.get("mode", 4) == 4  # TRIANGLES
    xyz = unpack(primitive["attributes"]["POSITION"], "VEC3")
    uv = unpack(primitive["attributes"]["TEXCOORD_0"], "VEC2")
    faces = unpack(primitive["indices"], "SCALAR").reshape(-1, 3)
    material = doc["materials"][primitive["material"]]
    assert "KHR_materials_unlit" in material["extensions"]
    index = material["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    image = doc["images"][doc["textures"][index]["source"]]
    assert image["mimeType"] == "image/jpeg"
    with Image.open(BytesIO(view(image["bufferView"]))) as embedded:
        assert embedded.format == "JPEG"
        return xyz, uv, faces, np.asarray(embedded.convert("RGB"))


def check_geometry(xyz, uv, faces, record):
    assert len(xyz) == len(uv) and faces.max() < len(xyz)
    assert len(faces) == record["triangles"] > 1000
    assert xyz[:, 1].min() >= -1e-5
    assert uv.min() == 0 and uv.max() == 1
    rows, columns = len(np.unique(uv[:, 1])), len(np.unique(uv[:, 0]))
    grid = xyz.reshape(rows, columns, 3)
    tex = uv.reshape(rows, columns, 2)
    np.testing.assert_allclose(tex[0, 0], [0, 0])
    np.testing.assert_allclose(tex[-1, -1], [1, 1])
    assert (np.diff(tex[..., 0], axis=1) > 0).all()
    assert (np.diff(tex[..., 1], axis=0) > 0).all()
    a, b, c = xyz[faces].transpose(1, 0, 2)
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    if record["panorama"]:
        # The two texture edges must meet exactly, even if the source has a
        # colour discontinuity. Only duplicate pole vertices may collapse.
        np.testing.assert_allclose(grid[:, 0], grid[:, -1], atol=1e-5)
        np.testing.assert_allclose(np.ptp(grid[[0, -1]], axis=1), 0, atol=1e-5)
        np.testing.assert_allclose(grid[-1], 0, atol=1e-5)
        latitudes = uv[faces[area < 1e-8], 1]
        assert (((latitudes == 0).sum(axis=1) >= 2) | ((latitudes == 1).sum(axis=1) >= 2)).all()
    else:
        assert (xyz[:, 2] < 0).all() and (area > 1e-8).all()
    return grid


def check_boundary(grid, record):
    boundary = np.array(record["boundary"])
    radius = np.linalg.norm(boundary, axis=1)
    assert len(radius) >= 16 and np.isfinite(radius).all()
    theta = np.unwrap(np.arctan2(boundary[:, 0], -boundary[:, 1]))
    np.testing.assert_allclose(np.diff(theta), 2 * np.pi / len(radius), atol=3e-4)
    if record["panorama"]:
        assert 0.679 <= radius.min() < radius.max() <= 4.501
        # Compare the polygon with the *serialized* room at matching azimuths.
        samples = grid[:, : -1 : (grid.shape[1] - 1) // len(radius)]
        height = samples[..., 1]
        distance = np.linalg.norm(samples[..., [0, 2]], axis=-1)
        clearance = np.where((height > 0.09) & (height < 1.85), distance, np.inf).min(axis=0)
        assert (radius < clearance).all()
    else:
        np.testing.assert_allclose(radius, 0.70, atol=1e-4)


def test_rebuild_sample_catalogue(tmp_path, monkeypatch):
    out = tmp_path / "scenes"
    monkeypatch.setattr(build, "OUT", out)
    build.build()
    catalogue = json.loads((out / "index.json").read_text())
    assert [s["id"] for s in catalogue] == [
        "villa",
        "daylight",
        "loft",
        "lounge",
        "studio",
        "passage",
    ]
    for scene in catalogue:
        key = scene["id"]
        with Image.open(out / f"{key}.jpg") as thumbnail:
            assert 0 < thumbnail.width <= 300 and 0 < thumbnail.height <= 210
            thumbnail.verify()
        variants = [("room", "originals", "jpg")]
        if "capture" in scene:
            variants = [("capture", "originals", "jpg"), ("room", "surrounds", "png")]
        for kind, folder, extension in variants:
            record = scene[kind]
            assert record["panorama"] is (kind == "room" and key != "loft")
            xyz, uv, faces, texture = read_glb(out / record["file"])
            check_boundary(check_geometry(xyz, uv, faces, record), record)
            with Image.open(build.ROOT / "samples" / folder / f"{key}.{extension}") as source:
                if "capture" not in scene:
                    source.thumbnail((4096, 2048))
                assert record["size"] == list(source.size)
                # Allow JPEG compression while detecting swapped / flipped textures.
                assert (
                    np.mean(np.abs(texture.astype(np.int16) - np.asarray(source.convert("RGB"))))
                    < 4
                )


def test_depth_fusion_preserves_edges_and_rejects_conflicting_occlusions():
    crop = np.full((640, 640), 3.0, dtype=np.float32)
    surround = np.full((640, 640), 4.0, dtype=np.float32)
    surround[250, 250] = 11
    correspondence = ([0, 639], [0, 639])
    result = build.combine_depth(crop, surround, correspondence, correspondence)
    assert 3 < result[320, 320] < 4
    np.testing.assert_allclose(result[250, 250], 11)
    np.testing.assert_allclose(result[:, [0, -1]], 4)
    np.testing.assert_allclose(result[[0, -1]], 4)


def test_footprint_obstacle_at_panorama_seam():
    depth = np.full((161, 321), 5.0, dtype=np.float32)
    depth[65:96, :12] = 1.4
    _, _, _, boundary = model.mesh(depth, panorama=True)
    radius = np.linalg.norm(boundary, axis=1)
    # A narrow obstacle on one side of the seam must also limit the other side.
    assert radius[0] < 1.5 and radius[-1] < 2.0
    assert radius[len(radius) // 2] > 3
