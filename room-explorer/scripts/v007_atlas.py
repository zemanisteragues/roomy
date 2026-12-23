"""Bake the night street atlas directly from the local Boston survey."""

import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]


def build(source=ROOT / ".cache/v007/boston.json"):
    city = json.loads(source.read_text())
    b = city["bounds"]
    origin = np.array([b["left"], b["top"]])
    width, height = np.round(
        (np.array([b["right"], b["bottom"]]) - origin) * 0.44
    ).astype(int)

    def project(points):
        return np.rint((np.asarray(points) - origin) * 0.44).astype(np.int32)

    land = np.zeros((height, width), np.uint8)
    cv2.fillPoly(land, [project(p) for p in city["land"]], 1)
    distance = cv2.distanceTransform(1 - land, cv2.DIST_L2, 3)
    water = np.clip(distance / 110, 0, 1)[:, :, None]
    paper = (
        np.array([25, 78, 99]) * (1 - water) + np.array([15, 48, 71]) * water
    ).astype(np.uint8)
    for d in [9, 22, 41]:
        paper[np.abs(distance - d) < 0.66] += np.array([5, 9, 12], np.uint8)
    paper[land == 1] = [39, 59, 64]
    for item in city["buildings"]:
        color = (61, 78, 82) if item["height"] < 30 else (75, 92, 96)
        cv2.fillPoly(paper, [project(item["path"])], color, cv2.LINE_AA)
    roads = []
    for road in city["streets"]:
        name = road["name"].lower()
        rank = (
            2
            if any(k in name for k in ("interstate", "expressway", "morrissey"))
            else (
                1
                if any(
                    k in name
                    for k in (
                        "beacon st",
                        "commonwealth ave",
                        "broadway",
                        "massachusetts ave",
                        "tremont st",
                        "boylston st",
                        "columbus ave",
                        "dorchester ave",
                        "huntington ave",
                        "washington st",
                        "columbia rd",
                        "congress st",
                    )
                )
                else 0
            )
        )
        roads.append((rank, project(road["path"])))
    for rank in range(3):
        lines = [points for i, points in roads if i == rank]
        cv2.polylines(paper, lines, False, (30, 43, 51), [4, 7, 9][rank], cv2.LINE_AA)
        cv2.polylines(
            paper,
            lines,
            False,
            [(91, 108, 115), (155, 168, 170), (184, 162, 130)][rank],
            [2, 4, 6][rank],
            cv2.LINE_AA,
        )
    Image.fromarray(paper).save(ROOT / "public/v007/atlas.webp", quality=93)


if __name__ == "__main__":
    build()
