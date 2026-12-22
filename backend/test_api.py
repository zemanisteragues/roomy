from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend import api


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "STORE", tmp_path)
    return TestClient(api.app)


@pytest.mark.parametrize(
    "filename,panorama",
    [
        ("originals/lounge.jpg", False),
        ("originals/studio.jpg", False),
        ("originals/passage.jpg", False),
        ("originals/loft.jpg", False),
        ("originals/daylight.jpg", True),
        ("originals/villa.jpg", True),
        ("surrounds/passage.png", True),
    ],
)
def test_upload_infer_list_download(client, filename, panorama):
    source = Path(__file__).parents[1] / "samples" / filename
    payload = {"file": (source.name, source.read_bytes())}
    response = client.post("/scenes", files=payload)
    response.raise_for_status()
    record = response.json()
    assert record["room"]["panorama"] == panorama
    assert record["room"]["triangles"] > 1000
    assert record == client.post("/scenes", files=payload).json()
    assert client.get("/scenes").json() == [record]
    base = record["base"].removeprefix("/service")
    assert client.get(base + record["room"]["file"]).content[0:4] == b"glTF"
    preview = client.get(base + record["id"] + ".jpg")
    assert Image.open(BytesIO(preview.content)).format == "JPEG"
    assert client.get(base + "scene.json").status_code == 404


@pytest.mark.parametrize("width,format", [(630, "PNG"), (900, "WEBP")])
def test_wide_crop_limits(width, format):
    data = BytesIO()
    Image.new("RGB", (width, 300)).save(data, format)
    image, panorama = api.decode(data.getvalue())
    assert not panorama and image.size == (width, 300)


@pytest.mark.parametrize("width", [628, 901])
def test_unsupported_wide_aspects(client, width):
    data = BytesIO()
    Image.new("RGB", (width, 300)).save(data, "JPEG")
    response = client.post("/scenes", files={"file": ("wide.jpg", data.getvalue())})
    assert response.status_code == 422 and "2.1:1" in response.json()["detail"]


def test_bad_uploads_return_clear_errors(client, monkeypatch):
    assert client.post("/scenes", files={"file": ("a.jpg", b"hello")}).status_code == 422
    buffer = BytesIO()
    Image.new("RGB", (640, 480)).save(buffer, "JPEG")
    bad = client.post("/scenes", files={"file": ("a.jpg", buffer.getvalue())})
    assert bad.status_code == 422 and "2:1" in bad.json()["detail"]
    monkeypatch.setattr(api, "LIMIT", 2)
    assert client.post("/scenes", files={"file": ("a.jpg", b"hello")}).status_code == 413
    assert client.get("/scenes").json() == []
