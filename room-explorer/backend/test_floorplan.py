import json

import cv2
import numpy as np
import pytest
from PIL import Image, ImageDraw

from backend.floorplan import detect_rooms


def check_pin(room):
    x, y = room["x"], room["y"]
    left, top, right, bottom = room["bounds"]
    assert 0 <= left < x < right <= 1
    assert 0 <= top < y < bottom <= 1
    contour = np.asarray(room["outline"], np.float32)
    assert np.all((0 <= contour) & (contour <= 1))
    assert cv2.pointPolygonTest(contour, (x, y), False) > 0


@pytest.mark.parametrize("thickness", [1, 10, 20])
def test_rooms_with_windows_and_doors(thickness):
    paper = Image.new("RGB", (900, 560), "white")
    draw = ImageDraw.Draw(paper)
    # A large room on the left, two smaller rooms on the right.
    for line in [
        [355, 512, 52, 512, 52, 40, 842, 40, 842, 512, 421, 512],
        [532, 40, 532, 132],
        [532, 198, 532, 393],
        [532, 459, 532, 512],
        [532, 320, 842, 320],
    ]:
        draw.line(line, fill="black", width=thickness)
    draw.rectangle([119, 25, 411, 55], fill="#d9edea")
    draw.rectangle([824, 110, 859, 261], fill="#d9edea")
    draw.ellipse([247, 219, 317, 289], fill="#303030")
    draw.arc([466, 66, 598, 198], 90, 180, fill="gray", width=2)

    rooms = detect_rooms(paper)
    assert len(rooms) == 3
    assert rooms == json.loads(json.dumps(rooms))
    for room in rooms:
        check_pin(room)
    assert rooms[0]["bounds"] == pytest.approx([0.06, 0.07, 0.59, 0.91], abs=0.025)
    assert rooms[1]["x"] > 0.6 and rooms[1]["y"] < 0.57
    assert rooms[2]["x"] > 0.6 and rooms[2]["y"] > 0.57


def test_pin_in_concave_room_and_rotated_plan():
    paper = Image.new("RGB", (800, 800), "white")
    ImageDraw.Draw(paper).line(
        [50, 50, 750, 50, 750, 230, 230, 230, 230, 750, 50, 750, 50, 50],
        fill="black",
        width=12,
    )
    for side in [400, 1600]:
        (room,) = detect_rooms(paper.resize((side, side)))
        check_pin(room)
        assert len(room["outline"]) >= 6
        assert min(room["x"], room["y"]) < 0.29
    (rotated,) = detect_rooms(paper.transpose(Image.Transpose.ROTATE_180))
    check_pin(rotated)
    assert max(rotated["x"], rotated["y"]) > 0.71


def test_blank_noise_and_open_drawings_have_no_rooms():
    paper = Image.new("RGB", (700, 500), "white")
    assert detect_rooms(paper) == []
    draw = ImageDraw.Draw(paper)
    draw.line([80, 400, 80, 100, 600, 100, 600, 400], fill="black", width=10)
    assert detect_rooms(paper) == []
    noise = np.random.default_rng(1).random((500, 700))
    scattered = Image.fromarray(((noise > 0.1) * 255).astype(np.uint8))
    assert detect_rooms(scattered.convert("RGB")) == []


def test_suggestions_respect_suite_capacity():
    paper = Image.new("RGB", (800, 800), "white")
    draw = ImageDraw.Draw(paper)
    for k in range(50, 751, 175):
        draw.line([50, k, 750, k], fill="black", width=10)
        draw.line([k, 50, k, 750], fill="black", width=10)
    rooms = detect_rooms(paper)
    assert len(rooms) == 12
    for room in rooms:
        check_pin(room)
