"""Turn measured image regions into a navigable, furnished approximation.

There are no camera poses or known dimensions. Rays set the ordering and
relative positions. Room and furniture size priors regularize their scale.
"""

from __future__ import annotations

from math import atan2, cos, pi, sin, tan

import cv2
import numpy as np

from ..depth import EYE_HEIGHT, field_of_view
from .fusion import combine, regions


def clip(x, lo, hi):
    return float(np.clip(x, lo, hi))


def color(pixels, default, low=42, high=239):
    if len(pixels) < 20:
        return default
    rgb = np.quantile(pixels, 0.61, axis=0)
    rgb = np.clip(rgb * (np.clip(rgb.mean(), low, high) / max(1, rgb.mean())), 8, 249)
    return "#{:02x}{:02x}{:02x}".format(*tuple(rgb.astype(int)))


def polygon(mask):
    """Trace instance silhouettes in normalized, top-left photo coordinates."""
    contours, _ = cv2.findContours(
        mask.astype("uint8"), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
    )
    return [
        (
            cv2.approxPolyDP(c, max(1, 0.0017 * mask.shape[1]), True).reshape(-1, 2)
            / mask.shape[::-1]
        )
        .round(4)
        .tolist()
        for c in sorted(contours, key=cv2.contourArea, reverse=True)[:5]
        if cv2.contourArea(c) > mask.size * 0.000045
    ]


def aperture(rgb, labels, rect, corridor):
    """Prefer a clear view through glass. Locate dark vertical frame members."""
    x0, y0, x1, y1 = rect
    if corridor:
        return [
            0.3 * x1 + 0.7 * x0,
            0.36 * y1 + 0.64 * y0,
            0.7 * x1 + 0.3 * x0,
            0.69 * y1 + 0.31 * y0,
        ], []
    h, w = labels.shape
    left, top, right, bottom = np.rint(np.array(rect) * [w, h, w, h]).astype(int)
    glass = np.isin(labels[top:bottom, left:right], [8, 14, 18, 63])
    if min(glass.shape) < 5:
        return list(rect), []
    pixels = rgb[top:bottom, left:right].mean(axis=2)
    # Suppress foreground furnishings at the edges without touching the JPEG.
    valid = (glass.mean(axis=0) > 0.75) & (pixels.mean(axis=0) > pixels.mean() * 0.75)
    # Preserve thin strips of original window frame inside the usable region.
    k = max(3, round(len(valid) * 0.076))
    closed = cv2.morphologyEx(
        valid.astype("uint8")[None, :], cv2.MORPH_CLOSE, np.ones((1, k), np.uint8)
    )[0]
    edges = np.where(np.diff(np.r_[False, closed, False]))[0].reshape(-1, 2)
    if len(edges):
        a, b = max(edges, key=lambda e: e[1] - e[0])
        if b - a > len(valid) * 0.39:
            x0, x1 = (left + a) / w, (left + b) / w
            pixels = pixels[:, a:b]
    # Keep reflection and structural posts in register with the 3D frames.
    brightness = pixels.mean(axis=0).astype(np.float32)
    k = max(3, round(len(brightness) * 0.099))
    baseline = cv2.dilate(brightness[None, :], np.ones((1, k), np.uint8))[0]
    contrast = baseline - brightness
    bars = []
    for i in np.argsort(-contrast):
        if contrast[i] < 37:
            break
        u = float(i / len(contrast))
        if 0.07 < u < 0.93 and all(abs(v - u) > 0.13 for v in bars):
            bars.append(u)
    return [x0, y0 + 0.07 * (y1 - y0), x1, y1 - 0.1 * (y1 - y0)], sorted(bars)


def openings(rgb, labels, fov, hw, front, rear, corridor):
    """Project the window class onto the nearest axis-aligned wall."""
    mask = np.isin(labels, [8, 18, 63])
    if corridor:
        mask = np.isin(labels, [1, 2, 9, 6, 11])
    result = []
    for m in regions(mask, 0.008, 0.027):
        y, x = np.where(m)
        x0, x1 = np.quantile(x, [0.015, 0.985]) / labels.shape[1]
        y0, y1 = np.quantile(y, [0.065, 0.89]) / labels.shape[0]
        if x1 - x0 < 0.05:
            continue
        bearing = ((x0 + x1) / 2 - 0.5) * fov
        i = 0 if corridor else round(bearing / (pi / 2)) % 4
        if any(o["side"] == i for o in result):
            continue
        along = hw * 2 if i % 2 == 0 else front + rear
        ratio = clip((x1 - x0) * fov / 1.65, 0.42, 0.93)
        length = along * (0.77 if corridor else ratio)
        # Local +Z points into the room. Keep a reveal at each corner.
        offset = clip(
            tan(bearing - round(bearing / (pi / 2)) * pi / 2) * 1.45,
            -(along - length) / 2 + 0.17,
            (along - length) / 2 - 0.17,
        )
        x, z = [
            (offset, -front),
            (hw, (rear - front) / 2 + offset),
            (-offset, rear),
            (-hw, (rear - front) / 2 - offset),
        ][i]
        bottom = 0.0 if corridor else clip(1.4 - 3.55 * (y1 - 0.5), 0.11, 0.69)
        uv, bars = aperture(rgb, labels, (x0, y0, x1, y1), corridor)
        result.append(
            {
                "x": x,
                "z": z,
                "side": i,
                "width": length,
                "height": 2.72 - bottom,
                "bottom": bottom,
                "yaw": -i * pi / 2,
                "uv": uv,
                "bars": bars,
                "evidence": polygon(m),
            }
        )
    return result


def floor_shape(o, padding=0.0):
    """Sample a footprint as convex pieces for placement and overlap checks."""
    w, d = o["width"], o["depth"]
    rot = o["yaw"]
    n = 18 if "arc" in o else 1
    chunks = []
    for i in range(n):
        a = ((i + 0.5) / n - 0.5) * o.get("arc", 0.0)
        r = w / o["arc"] if "arc" in o else 0
        point = np.array([r * sin(a), r * (1 - cos(a))])
        local = cv2.boxPoints((tuple(point), (w / n + padding, d + padding), float(np.degrees(a))))
        chunks.append(
            np.asarray(
                local @ np.array([[cos(rot), -sin(rot)], [sin(rot), cos(rot)]]) + [o["x"], o["z"]],
                dtype=np.float32,
            )
        )
    return chunks


def place(item, existing, bounds):
    """Find the closest available location to the projected ground contact."""
    left, top, right, bottom = bounds
    occupied = [p for o in existing for p in floor_shape(o, 0.12)]
    parts = floor_shape(item, 0.09)
    x, z = item["x"], item["z"]
    points = np.concatenate(parts)
    dx = clip(0, left - points[:, 0].min(), right - points[:, 0].max())
    dz = clip(0, top - points[:, 1].min(), bottom - points[:, 1].max())
    for radius in np.arange(0, 2.3, 0.16):
        for theta in np.linspace(0, 2 * pi, round(radius * 34) + 1, endpoint=False):
            off = np.array([dx + radius * cos(theta), dz + radius * sin(theta)], dtype=np.float32)
            move = points + off
            if (
                move[:, 0].min() < left - 1e-4
                or move[:, 0].max() > right + 1e-4
                or move[:, 1].min() < top - 1e-4
                or move[:, 1].max() > bottom + 1e-4
            ):
                continue
            if any(
                cv2.intersectConvexConvex(s + off, other)[0] > 0.0001
                for s in parts
                for other in occupied
            ):
                continue
            item.update(x=round(float(x + off[0]), 3), z=round(float(z + off[1]), 3))
            return True
    return False


def build_layout(image, panorama, depth, classes, probs, detections, fixtures=()):
    h, w = depth.shape
    rgb = np.asarray(image)
    fov, vertical = field_of_view(w / h, panorama)
    candidates, wrap = combine(detections, classes, probs, rgb, depth, fixtures, panorama)
    corridor = (classes == 11).mean() > 0.07 and not candidates
    # Estimate an enclosing Manhattan room from structural samples. A nearby
    # chair influences occupancy only, never the room's outer extent.
    walls = depth[(classes == 0) | (classes == 8)]
    extent = np.quantile(walls, 0.52) if len(walls) > 100 else np.quantile(depth, 0.75)
    front = round(clip(0.65 * extent + 1.14, 3.45, 5.2), 2)
    hw = round(clip(0.59 * extent + 1.7, 3.3, 5.4), 2)
    rear = round(clip(0.45 * extent + 0.88, 2.6, 4.25), 2) if panorama else 2.38
    if corridor:
        hw, front, rear = 2.1, 6.0, 2.0
    if wrap:
        hw, front = max(hw, 4.72), max(front, 4.45)
    bounds = (-hw, -front, hw, rear)
    priority = [
        "sofa",
        "bed",
        "table",
        "desk",
        "tv",
        "cabinet",
        "counter",
        "chair",
        "plant",
        "lamp",
        "vase",
        "art",
        "mirror",
    ]
    objects = []
    placed = {}
    for obj in sorted(candidates, key=lambda v: priority.index(v.label)):
        label, mask, score, source = obj.label, obj.mask, obj.score, obj.source
        y, x = np.where(mask)
        ang = (x / w - 0.5) * fov
        mean = atan2(np.sin(ang).mean(), np.cos(ang).mean())
        a, b = np.quantile((ang - mean + pi) % (2 * pi) - pi, [0.015, 0.985])
        bearing = mean + (a + b) * 0.5
        span = b - a
        elevation = (np.quantile(y, 0.97) / h - 0.5) * vertical
        floor = EYE_HEIGHT / tan(clip(elevation, 0.16, 1.36))
        measured = float(np.median(depth[mask] * np.cos((y / h - 0.5) * vertical)))
        distance = clip(0.55 * floor + 0.45 * measured, 0.78, 6.0)
        # The visible silhouette underestimates the physical width head-on.
        width = 2 * distance * tan(min(1.16, span / 2))
        style = obj.style
        is_arc = style == "arc"
        wall_panel = label in ("art", "mirror") or style == "mounted"
        solid = not (wall_panel or style == "pendant" or obj.support)
        surface = placed.get(obj.support)
        if obj.support and surface is None:
            continue
        if label == "sofa":
            width = clip(width, 1.86, 3.1)
            d, height = 0.94, 0.86
        elif label == "chair":
            width = clip(width, 0.46, 0.9)
            d, height = width * 1.04, 0.84
            if (classes[mask] == 110).mean() > 0.22:
                style = "stool"
                width, d, height = 0.43, 0.43, 0.68
            elif width > 0.71:
                style = "lounge"
        elif style == "side":
            width = d = clip(width, 0.42, 0.66)
            height = 0.54
        elif label == "table":
            coffee = (classes[mask] == 64).mean() > 0.08 or (
                elevation > 0.57 and mask.mean() > 0.002
            )
            width = clip(width, 0.76, 1.36) if coffee else clip(width, 0.8, 1.8)
            height = 0.405 if coffee else 0.739
            d = width * (0.95 if coffee else 0.68)
            style = "stone" if wrap and coffee else "glass" if coffee else "wood"
        elif surface:
            width = d = min(0.35, surface["depth"] * 0.74, surface["width"] * 0.55)
            height = (
                0.56
                if label == "lamp"
                else clip((np.ptp(y) / h) * vertical * measured, 0.21, 0.48)
            )
        elif label == "vase":
            width = d = clip(width, 0.28, 0.48)
            height = clip((np.ptp(y) / h) * vertical * measured, 0.48, 1.57)
        elif label == "plant":
            # A tiny flower within a table silhouette should not block the floor.
            if any(
                o["label"] == "table"
                and abs(o["bearing"] - bearing) < 0.16
                and abs(o["range"] - distance) < 0.83
                for o in objects
            ):
                continue
            width = d = clip(width * 0.81, 0.38, 0.77)
            height = clip((np.ptp(y) / h) * vertical * distance, 0.64, 1.88)
        elif label == "counter":
            style = style or "bare"
            width, d, height = clip(width, 1.68, 3.15), 0.84 if style == "island" else 0.45, 1.02
        elif label == "bed":
            width, d, height = 1.87, 2.1, 0.97
        elif style == "softbox":
            width, d, height = 0.72, 0.7, 2.02
        elif style == "pendant":
            width = d = clip(span * measured, 0.28, 0.64)
            height = clip(1.56 + sin((y.max() / h - 0.5) * vertical) * measured, 0.57, 1.16)
        elif label == "lamp":
            width, d, height = 0.46, 0.46, 1.65
        elif wall_panel:
            width = clip(span * measured, 0.42, 1.86)
            height = clip(width * np.ptp(y) / max(1, np.ptp(x)), 0.32, 1.18)
            d = 0.055
            if label == "tv":
                width, height = clip(width, 0.82, 1.52), 1.98
        elif style == "console":
            width, d, height = clip(width, 0.76, 2.10), 0.49, 0.48
        elif label == "tv":
            width, d, height = clip(width, 1.12, 1.9), 0.41, 1.32
        else:
            width, d, height = clip(width, 1.03, 2.22), 0.57, 0.78 if label == "desk" else 1.0
        if label == "cabinet" and (classes[mask] == 35).mean() > 0.5:
            height, style = 2.03, "wardrobe"
        if label == "desk" and any(
            obj["label"] == "laptop"
            and obj["score"] > 0.5
            and abs(np.mean(np.where(obj["mask"])[1]) / w - np.mean(x) / w) < 0.15
            for obj in detections
        ):
            style = "workstation"
        side = round(bearing / (pi / 2))
        if (
            label == "sofa"
            and abs(bearing) > 0.54
            and any(o["label"] == "sofa" and abs(o["yaw"]) < 0.01 for o in objects)
        ):
            side = 1 if bearing > 0 else -1
        yaw = -side * pi / 2
        x = sin(bearing) * distance
        z = -cos(bearing) * distance
        surfaces = []
        if style == "softbox":
            yaw = -bearing - pi / 2
        if style == "pendant":
            x, z = sin(bearing) * measured, -cos(bearing) * measured
        if label == "counter":
            # A countertop has no visible floor contact. Anchor its strip to
            # the wall on the measured ray instead of its apparent depth.
            if side % 2:
                z = -hw * cos(bearing) / max(0.01, abs(sin(bearing)))
            else:
                x = (
                    (front if cos(bearing) > 0 else rear)
                    * sin(bearing)
                    / max(0.01, abs(cos(bearing)))
                )
        if label in ["sofa", "cabinet", "bed", "desk", "tv", "counter", "art", "mirror"]:
            gap = 0.015 if wall_panel else 0.28 if label in ("sofa", "bed") else 0.09
            if side % 2:
                x = np.sign(x) * (hw - gap - d / 2)
            else:
                z = -(front - gap - d / 2) if cos(bearing) > 0 else rear - gap - d / 2
        elif label == "chair":
            yaw = -bearing
            # Keep seats in a dining cluster facing the surface they serve.
            # High tables and chairs often overlap in the source photograph.
            surfaces = [
                o for o in objects if o["label"] in ("table", "counter") and o["height"] > 0.62
            ]
            if surfaces:
                table = min(surfaces, key=lambda o: np.hypot(o["x"] - x, o["z"] - z))
                dx, dz = table["x"] - x, table["z"] - z
                if style == "stool" and table["label"] == "counter" and np.hypot(dx, dz) < 2.4:
                    # Keep stools adjacent to the free edge of the counter.
                    t = table["yaw"]
                    u = clip(
                        -dx * cos(t) + dz * sin(t), -0.4 * table["width"], 0.4 * table["width"]
                    )
                    x = table["x"] + u * cos(t) + 0.65 * sin(t)
                    z = table["z"] - u * sin(t) + 0.65 * cos(t)
                    yaw = t + pi
                elif np.hypot(dx, dz) < 2.05:
                    if style != "stool":
                        width = d = clip(width, 0.46, 0.58)
                        style = ""
                    if table["label"] == "counter":
                        yaw = table["yaw"] + pi
                    else:
                        yaw = round(atan2(dx, dz) / (pi / 2)) * pi / 2
        if is_arc:
            # Derive an arc from a wide seating mask, leaving its ends open.
            arc = clip(span * 0.79, 2.15, 3.3)
            radius = clip(hw * 0.56, 2.4, 3.05)
            width = arc * radius
            x, z, yaw = 0.0, -front + 1.12, 0.0
            style = "arc"
        if wrap and label == "table" and abs(bearing) < 0.5:
            x, z = 0.0, -front + 1.12 + clip(hw * 0.56, 2.4, 3.05)
            width, d, height, style = 1.35, 1.32, 0.4, "stone"
        if (
            not surface
            and label == "plant"
            and any(
                o["label"] == "plant"
                and abs(o["bearing"] - bearing) < 0.11
                and abs(o["range"] - distance) < 0.8
                for o in objects
            )
        ):
            continue
        if label == "table" and any(
            o["label"] == "table" and np.hypot(x - o["x"], z - o["z"]) < 0.94 for o in objects
        ):
            continue
        # Use sampled material colors. Keep dark objects legible in shade.
        c = color(rgb[mask], "#948578", 68 if label == "sofa" else 36)
        item = {
            "id": f"{label}-{len(objects) + 1}",
            "label": label,
            "x": float(x),
            "z": float(z),
            "yaw": float(yaw),
            "width": float(width),
            "height": float(height),
            "depth": float(d),
            "score": round(score, 3),
            "color": c,
            "shape": "ellipse"
            if label in ["lamp", "plant", "vase"] or style in ("glass", "stone")
            else "box",
            "solid": solid,
            "source": source,
            "style": style,
            "evidence": polygon(mask),
            "bearing": bearing,
            "range": distance,
        }
        if is_arc:
            item["arc"] = arc
        if not item["evidence"]:
            continue
        if surface:
            # Keep the horizontal offset of a flower pot on a console or table.
            sx, _, ex, _ = obj.support.box
            offset = (
                clip((sum(obj.box[::2]) / 2 - sx) / (ex - sx) - 0.5, -0.34, 0.34)
                * surface["width"]
            )
            item.update(
                x=surface["x"] + cos(surface["yaw"]) * offset,
                z=surface["z"] - sin(surface["yaw"]) * offset,
                support=surface["id"],
                base=surface["height"],
            )
            objects.append(item)
            continue
        if wall_panel:
            # A framed print directly above a sofa or media unit normally
            # follows the same wall, even near a corner in the panorama.
            below = [
                o
                for o in objects
                if o["label"] in ("sofa", "tv", "cabinet") and abs(o["bearing"] - bearing) < 0.18
            ]
            if below and label == "art":
                anchor = min(below, key=lambda o: abs(o["bearing"] - bearing))
                rot = anchor["yaw"]
                item["yaw"] = rot
                if abs(sin(rot)) > 0.5:
                    item.update(x=-sin(rot) * (hw - 0.05), z=anchor["z"])
                else:
                    item.update(x=anchor["x"], z=(-front + 0.05 if cos(rot) > 0 else rear - 0.05))
            if label != "tv":
                l, t, r, b = obj.box
                item.update(
                    base=clip(1.62 - height * 0.5, 1.06, 2.7 - height),
                    uv=[l / w, t / h, r / w, b / h],
                )
            # Anchor each picture on its wall without blocking the floor below.
            available = [
                o for o in objects if o["label"] in ("art", "mirror") or o["style"] == "mounted"
            ]
        else:
            available = [o for o in objects if o["solid"]] if solid else []
        if place(item, available, bounds):
            if surfaces and style != "stool":
                dx, dz = table["x"] - item["x"], table["z"] - item["z"]
                if width == d and np.hypot(dx, dz) < 2.05:
                    # Square seats may be turned without changing occupancy.
                    item["yaw"] = round(atan2(dx, dz) / (pi / 2)) * pi / 2
            placed[obj] = item
            objects.append(item)
        if len(objects) >= 30:
            break
    for item in objects:
        del item["bearing"], item["range"]
    # Spawn facing the main cluster. Search for clear space behind the
    # capture point so the reconstructed foreground is visible on arrival.
    obstacles = [p for o in objects if o["solid"] for p in floor_shape(o)]
    spawn = [0, 0]
    choices = [
        (x, z)
        for z in np.arange(rear - 0.78, -front + 0.55, -0.24)
        for x in np.arange(-hw + 0.6, hw - 0.6, 0.24)
    ]
    choices.sort(key=lambda q: (q[0] + hw * 0.22) ** 2 + (q[1] - min(1.75, rear - 0.82)) ** 2)
    for x, z in choices:
        if all(cv2.pointPolygonTest(p, (float(x), float(z)), True) < -0.57 for p in obstacles):
            spawn = [round(float(x), 3), round(float(z), 3)]
            break
    return {
        "spawn": spawn,
        "heading": atan2(-spawn[0], spawn[1] + front * 0.52),
        "height": 3.06,
        "boundary": [[-hw, -front], [hw, -front], [hw, rear], [-hw, rear]],
        "objects": objects,
        "floor": color(rgb[classes == 3], "#ae8d70", 105, 181),
        "wall": color(rgb[classes == 0], "#e8e4db", 149, 235),
        "rug": color(rgb[classes == 28], "#b8a692", 75, 193)
        if (classes == 28).mean() > 0.006 and not corridor
        else None,
        "windows": openings(rgb, classes, fov, hw, front, rear, corridor),
        "corridor": bool(corridor),
    }
