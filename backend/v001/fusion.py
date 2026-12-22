"""Associate instance masks, surface labels, fixture boxes and scene depth.

A foreground mask owns its floor space. Decor resting on it inherits its
position, and wall and ceiling fixtures never contribute a second footprint.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np


@dataclass(eq=False, slots=True)
class Match:
    label: str
    mask: np.ndarray
    score: float
    source: str
    style: str = ""
    support: Match | None = None

    @property
    def box(self):
        x, y, w, h = cv2.boundingRect(self.mask.astype("uint8"))
        return x, y, x + w, y + h


def regions(mask, minimum=0.001, close=0.006):
    """Join short occlusions, retaining the original support pixels."""
    k = max(3, round(close * mask.shape[1]) | 1)
    joined = cv2.morphologyEx(mask.astype("uint8"), cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
    _, index, stats, _ = cv2.connectedComponentsWithStats(joined)
    for i in np.argsort(-stats[1:, 4]) + 1:
        if stats[i, 4] < mask.size * minimum:
            break
        yield (index == i) & mask


# ADE20K categories and minimum visible fractions for an independent instance.
SURFACES = {
    "sofa": ([23, 39], 0.006),
    "table": ([64, 15], 0.004),
    "chair": ([19, 30, 75, 110], 0.005),
    "plant": ([17], 0.0016),
    "desk": ([33], 0.008),
    "cabinet": ([10, 35, 44, 62], 0.007),
    "counter": ([45, 70, 73], 0.004),
    "tv": ([89], 0.003),
    "lamp": ([36, 85], 0.003),
    "bed": ([7], 0.02),
    "art": ([22], 0.0012),
    "mirror": ([27], 0.002),
    "vase": ([135], 0.0025),
}


def overlap(a, b):
    return np.count_nonzero(a & b) / max(1, min(np.count_nonzero(a), np.count_nonzero(b)))


def behind_glass(mask, labels, depth, glass):
    # The model often identifies objects through a set of glass patio doors.
    # Nearby objects occluding the opening should remain in the room.
    if glass is None:
        return False
    left, top, right, bottom, far = glass
    y, x = np.where(mask)
    return (
        top < y.mean() < bottom
        and left <= x.mean() <= right
        and np.median(depth[mask]) >= far * 0.94
        and (np.isin(labels[mask], [14, 8]).mean() > 0.4 or np.quantile(y, 0.95) < bottom * 0.88)
    )


def glazing(labels, depth):
    if (labels == 14).mean() < 0.1 or (labels == 8).mean() < 0.08:
        return None
    glass = np.isin(labels, [14, 8])
    panel = next(regions(glass, 0.18, 0.03), None)
    if panel is None:
        return None
    x, y, w, h = cv2.boundingRect(panel.astype("uint8"))
    return x, y, x + w, y + h, float(np.median(depth[panel]))


def fixture(box, score, label, rgb, depth, classes):
    x, y, r, b = box
    h, w = classes.shape
    roi = np.s_[y:b, x:r]
    area = (b - y) * (r - x) / (w * h)
    local = classes[roi]
    mask = np.zeros_like(classes, dtype=bool)
    style = ""
    if label in ("lamp", "chandelier"):
        # Require a substantial shade, not an isolated bulb or bright tile.
        if score < 0.44 or area < 0.0018:
            return None
        shade = np.isin(local, [36, 85])
        if b / h < 0.50:
            style = "pendant"
        elif b / h > 0.8 and (b - y) > (r - x) * 1.3:
            # Isolate a backlit tripod from the window inside its box.
            gray = cv2.cvtColor(rgb[roi], cv2.COLOR_RGB2GRAY)
            silhouette = (gray < min(80, np.quantile(gray, 0.5))) & (
                depth[roi] < np.quantile(depth, 0.25)
            )
            hood = next(regions(silhouette, 0.07, 0.025), None)
            if hood is not None:
                upper, lower = np.array_split(hood, 2)
                if upper.mean() > 0.25 and 0 < lower.mean() < upper.mean() * 0.4:
                    shade = hood
                    style = "softbox"
            if not style and shade.mean() < 0.15:
                return None
        elif shade.mean() < 0.15:
            return None
        mask[roi] = shade if shade.mean() > 0.12 else True
        label = "lamp"
    elif label == "counter":
        if (r - x) / (b - y) < 1.3 or area < 0.003 or b / h < 0.5:
            return None
        cabinet = np.isin(local, [10, 44, 45, 70, 73])
        if cabinet.mean() < 0.05:
            return None
        island = (local == 73).mean() > 0.12
        # Include the continuous bar to either side of a bank of cabinets.
        top = rgb[y : y + max(1, (b - y) // 3), x:r].astype(np.float32)
        colors = rgb[roi].astype(np.float32)
        timber = np.linalg.norm(colors - np.median(top, axis=(0, 1)), axis=2) < 55
        mask[roi] = cabinet if island else (cabinet | (timber & ~np.isin(local, [3, 19, 110])))
        style = "island" if island else "bare"
    elif label == "console table":
        if score < 0.25 or not (0.003 < area < 0.095) or (r - x) / (b - y) < 1.35 or b / h < 0.52:
            return None
        if np.isin(local, [3, 28, 64, 11]).mean() > 0.6:
            return None
        mask[roi] = ~np.isin(local, [3, 17, 23, 28, 39, 135])
        style = "console"
        label = "cabinet"
    else:
        return None
    return Match(label, mask, score, "grounded", style) if mask.any() else None


def link_decor(matches, depth):
    """Attach decor only when the bottom of its mask meets a support at similar depth."""
    surfaces = [m for m in matches if m.label in ("table", "counter", "desk", "cabinet")]
    for m in matches:
        if m.label not in ("lamp", "plant", "vase") or m.style in ("pendant", "softbox"):
            continue
        x, _, r, b = m.box
        cx = (x + r) / 2
        z = np.median(depth[m.mask])
        links = []
        for surface in surfaces:
            l, t, right, bottom = surface.box
            if not (
                l <= cx <= right
                and t - 0.18 * (bottom - t)
                <= b
                < t + (0.95 if surface.style == "console" else 0.82) * (bottom - t)
            ):
                continue
            ratio = z / max(0.01, np.median(depth[surface.mask]))
            if 0.67 < ratio < 1.38:
                links.append((abs(1 - ratio), surface))
        if links:
            m.support = min(links, key=lambda pair: pair[0])[1]
            m.style = "tabletop" if m.label == "lamp" else "arrangement"


def combine(instances, classes, probs, rgb, depth, boxes, panorama):
    candidates = []
    glass = glazing(classes, depth)
    tail = float(np.quantile(depth, 0.9))
    seats = np.isin(classes, [23, 39])
    # A panorama seam alone cannot turn a straight sofa into a circular one.
    wrap = (
        panorama
        and seats.mean() > 0.04
        and (classes == 39).mean() > 0.01
        and (seats.mean(0) > 0.04).mean() > 0.48
    )
    if wrap:
        candidates.append(Match("sofa", seats, float(probs[seats].mean()), "semantic", "arc"))

    for item in instances:
        label, mask, score = item["label"], item["mask"], float(item["score"])
        if label == "bench":
            label = "chair"
        if label not in SURFACES or mask.mean() < 0.00055:
            continue
        if wrap and label in ("sofa", "chair", "bed") and overlap(mask, seats) > 0.15:
            continue
        if label == "bed" and seats[mask].mean() > 0.15:
            label = "sofa"
        labels = classes[mask]
        agreement = np.isin(labels, SURFACES[label][0]).mean()
        if score < 0.32 and agreement < 0.08:
            continue
        if label == "chair" and (
            mask.mean() < 0.0016 and score < 0.8 or (labels == 15).mean() > 0.65
        ):
            continue
        if label == "table" and (mask.mean() < 0.002 or (agreement < 0.12 and score < 0.65)):
            continue
        if label == "tv" and (
            (labels == 22).mean() > 0.45
            or (mask.mean() < 0.003 and score < 0.7 and agreement < 0.55)
        ):
            continue
        if label == "plant" and (mask.mean() < 0.0012 or (score < 0.48 and agreement < 0.16)):
            continue
        if label == "vase" and (mask.mean() < 0.0015 or score < 0.65 or agreement < 0.35):
            continue
        style = (
            "mounted" if label == "tv" and np.where(mask)[0].max() < 0.52 * mask.shape[0] else ""
        )
        candidates.append(Match(label, mask, score, "detector", style))

    for name, score, box in boxes:
        obj = fixture(box, score, name, rgb, depth, classes)
        if obj is None:
            continue
        if obj.style == "console" and any(
            m.label == "tv" and abs(sum(m.box[::2]) - sum(box[::2])) < (box[2] - box[0]) * 0.6
            for m in candidates
        ):
            continue
        if any(overlap(m.mask, obj.mask) > 0.45 for m in candidates):
            continue
        candidates.append(obj)

    # Refine weak or cropped detections using the full semantic outline.
    for label, (ids, limit) in SURFACES.items():
        if wrap and label in ("bed", "sofa"):
            continue
        if label == "table":
            limit = 0.00125
            if wrap:
                for m in regions(classes == 64, 0.004):
                    if probs[m].mean() > 0.4:
                        candidates.append(Match("table", m, float(probs[m].mean()), "semantic"))
                ids = [15]
        for mask in regions(np.isin(classes, ids), limit):
            score = float(probs[mask].mean())
            if score < 0.28 or (label in ("art", "mirror") and score < 0.48):
                continue
            if label == "table":
                if np.where(mask)[0].mean() / mask.shape[0] < 0.47:
                    continue
                if mask.mean() < 0.004 and score < 0.56:
                    continue
                if (
                    wrap
                    and (classes[mask] == 15).mean() > 0.5
                    and np.where(mask)[0].mean() / mask.shape[0] > 0.68
                ):
                    continue
            if (
                label == "cabinet"
                and (classes[mask] == 35).mean() > 0.5
                and np.median(depth[mask]) > tail
            ):
                continue
            if label == "counter" and any(
                m.label == "counter" and m.source == "grounded" and overlap(mask, m.mask) > 0.15
                for m in candidates
            ):
                continue
            if label == "cabinet" and any(
                m.style == "island" and overlap(mask, m.mask) > 0.4 for m in candidates
            ):
                continue
            match = next((m for m in candidates if overlap(mask, m.mask) > 0.45), None)
            if match:
                if (
                    label == match.label == "table"
                    and score > match.score
                    and mask.sum() < 1.8 * match.mask.sum()
                ):
                    match.mask = mask
                    match.score = score
                    match.source = "semantic"
                continue
            style = ""
            if label == "lamp" and np.where(mask)[0].max() / mask.shape[0] < 0.5:
                style = "pendant"
            if label == "table" and mask.mean() < 0.004:
                style = "side"
            candidates.append(Match(label, mask, score, "semantic", style))

    ordered = []
    for m in sorted(candidates, key=lambda m: -np.count_nonzero(m.mask) * (0.6 + m.score)):
        if m.label in ("chair", "table", "plant") and behind_glass(m.mask, classes, depth, glass):
            continue
        if m.label == "plant" and np.median(depth[m.mask]) > tail and m.score < 0.5:
            continue
        if m.label == "plant" and (classes[m.mask] == 66).mean() > 0.55:
            # A floor vase and the bouquet above it are one object.
            x, _, r, b = m.box
            urn = next(
                (
                    v
                    for v in candidates
                    if v.label == "vase"
                    and x < sum(v.box[::2]) / 2 < r
                    and abs(v.box[1] - b) < classes.shape[0] * 0.06
                ),
                None,
            )
            if urn is not None:
                m.label = "vase"
                m.mask = m.mask | urn.mask
                m.style = "arrangement"
                m.score = urn.score
        if any(overlap(m.mask, a.mask) > 0.48 for a in ordered):
            continue
        ordered.append(m)
    link_decor(ordered, depth)
    return ordered, wrap
