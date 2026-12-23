"""Suggest enclosed spaces on light floor drawings with axis-aligned walls."""

import cv2
import numpy as np
from PIL import Image


def _walls(ink):
    # The most common half-width along ink ridges estimates wall thickness.
    # Weight by thickness so lettering and thin door swings count less.
    distance = cv2.distanceTransform(ink, cv2.DIST_C, 3)
    ridges = distance[(distance > 0) & (distance == cv2.dilate(distance, None))]
    hist = np.bincount(ridges.astype(int))
    radius = int(np.argmax(hist * np.arange(len(hist))))
    # The opening must be longer than the wall is wide. Otherwise a thick
    # vertical wall can be mistaken for a horizontal wall across a room.
    length = max(15, 2 * radius + 3)
    band = np.ones((radius | 1 if radius >= 4 else 1, length), np.uint8)
    horizontal = cv2.morphologyEx(ink, cv2.MORPH_OPEN, band)
    vertical = cv2.morphologyEx(ink, cv2.MORPH_OPEN, band.T)

    # An isolated, compact patch of ink is often a furniture symbol.
    # Keep short jambs that belong to a longer run of connected walls.
    _, labels, stats, _ = cv2.connectedComponentsWithStats(horizontal | vertical)
    widths, heights = stats[:, 2:4].T
    long, short = np.maximum(widths, heights), np.minimum(widths, heights)
    corner = stats[:, cv2.CC_STAT_AREA] < widths * heights * 0.65
    keep = (long >= 100) | ((long >= 32) & ((long >= 3 * short) | corner))
    connected = keep[labels]
    horizontal &= connected
    vertical &= connected

    # Bridge aligned segments independently so a column of furniture
    # cannot close a horizontal doorway. Pad before closing to avoid
    # extending a wall beyond its last observed endpoint at a page edge.
    def bridge(rows):
        gap = int(rows.shape[1] * 0.17)
        kernel = np.ones((1, 2 * gap + 1), np.uint8)
        padded = np.pad(rows, ((0, 0), (gap, gap)))
        return cv2.morphologyEx(padded, cv2.MORPH_CLOSE, kernel)[:, gap:-gap]

    joined = bridge(horizontal) | bridge(vertical.T).T
    return cv2.morphologyEx(joined, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))


def _interior(mask, gray):
    # A centroid can lie outside an L-shaped room. Favor wall clearance
    # and a patch of unmarked floor, then break ties towards the center.
    free = mask & (gray > 225)
    distance = cv2.distanceTransform(np.pad(mask, 1), cv2.DIST_L2, 5)[1:-1, 1:-1]
    space = cv2.distanceTransform(np.pad(free, 1), cv2.DIST_L2, 5)[1:-1, 1:-1]
    height, width = mask.shape
    y, x = np.ogrid[:height, :width]
    center = np.hypot(x - width / 2, y - height / 2)
    return cv2.minMaxLoc(distance + space - 0.15 * center, mask=mask)[3]


def detect_rooms(paper: Image.Image) -> list[dict]:
    """Return optional room suggestions in normalized drawing coordinates.

    The boundary follows the wall contour. Rectangular calibration uses
    its extent. A suggestion is independent of the actual camera location.
    """
    scale = 1024 / max(paper.size)
    size = tuple(round(s * scale) for s in paper.size)
    if min(size) < 100:
        return []
    gray = np.asarray(paper.convert("L").resize(size, Image.Resampling.BILINEAR))
    # Keep furniture shading out of the wall mask. Sparse plans can have
    # fine gray strokes after resizing, so admit lighter ink in that case.
    threshold = 100 if (gray < 100).mean() > 0.015 else 135
    ink = (gray < threshold).astype(np.uint8)
    if not 0.001 <= ink.mean() <= 0.30 or (gray >= 185).mean() < 0.50:
        return []

    h, w = gray.shape
    _, labels, stats, _ = cv2.connectedComponentsWithStats(1 - _walls(ink))
    rooms = []
    # Ignore the outside, narrow closets and tiny islands such as symbols.
    # Sort by usable area so the largest candidate is offered first.
    for i in sorted(range(1, len(stats)), key=lambda i: -stats[i, cv2.CC_STAT_AREA]):
        x, y, width, height, area = map(int, stats[i])
        if area < gray.size * 0.012 or len(rooms) >= 12:
            break
        if x == 0 or y == 0 or x + width == w or y + height == h:
            continue
        if min(width, height) < 0.09 * min(h, w) or area < width * height * 0.3:
            continue
        region = np.s_[y : y + height, x : x + width]
        mask = (labels[region] == i).astype(np.uint8)
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        outline = cv2.approxPolyDP(max(contours, key=cv2.contourArea), 7, True)
        if not 4 <= len(outline) <= 48:
            continue
        u, v = _interior(mask, gray[region])
        if cv2.pointPolygonTest(outline, (u, v), False) <= 0:
            continue
        rooms.append(
            {
                "x": (x + u + 0.5) / w,
                "y": (y + v + 0.5) / h,
                "bounds": [x / w, y / h, (x + width) / w, (y + height) / h],
                "outline": [
                    [(x + a + 0.5) / w, (y + b + 0.5) / h]
                    for [[a, b]] in outline.tolist()
                ],
            }
        )
    return rooms
