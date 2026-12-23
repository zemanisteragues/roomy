"""Plot an approximate floor plan and frame positions for SwitchSplat Flat 1.

This is the annotation for one specific dataset, including a manually interpreted
open-plan boundary. The application never needs the source point cloud.
"""

import argparse
import base64
import json
import struct
import subprocess
from pathlib import Path

import cv2
import numpy as np
from v007_stitch import calibration

SHEET = (1200, 900)
# Align the main wall ridges with the page and the stitched view with page up.
ANGLE = np.deg2rad(169.634)
BASIS = np.array([[np.cos(ANGLE), np.sin(ANGLE)], [np.sin(ANGLE), -np.cos(ANGLE)]])


def project(points):
    return points[..., [0, 2]] @ BASIS.T * 60 + [434, 331]


def density(scene):
    point = struct.Struct("<QdddBBBdQ")
    with (scene / "sparse/0/points3D.bin").open("rb") as f:
        (count,) = struct.unpack("<Q", f.read(8))
        points = []
        for _ in range(count):
            _, x, y, z, _, _, _, error, track = point.unpack(f.read(point.size))
            f.seek(8 * track, 1)
            if error < 2 and track >= 5:
                points.append((x, y, z))
    x, y = project(np.asarray(points)).T
    counts, _, _ = np.histogram2d(y, x, bins=SHEET[::-1], range=((0, 900), (0, 1200)))
    heat = cv2.GaussianBlur(np.log1p(counts), (0, 0), 0.8)
    layer = np.empty((*heat.shape, 4), np.uint8)
    layer[:, :] = [94, 86, 29, 0]
    layer[:, :, 3] = np.minimum(heat * 270, 150)
    return base64.b64encode(cv2.imencode(".png", layer)[1]).decode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scene", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    poses = calibration(args.scene)
    pins = {}
    for idx in [*range(524, 564), *range(1275, 1291)]:
        center = poses[f"camera1/frame_{idx:04d}.png"][2]
        pins[idx] = np.round(project(center) / SHEET, 5).tolist()
    (args.out / "positions.json").write_text(json.dumps(pins, indent=2) + "\n")
    # Approximate extents traced over the top-down projection. The dashed line
    # separates capture zones in the same open room. It isn't a physical wall.
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
      width="1200" height="900" font-family="sans-serif">
      <rect width="1200" height="900" fill="#fdfdfb"/>
      <path fill="#f0f5f2" d="M191 55H998V469H530V772H320V469H191Z"/>
      <path fill="#f8f4eb" d="M191 55H614V469H191Z"/>
      <image opacity=".55" width="1200" height="900" xlink:href="data:image/png;base64,{density(args.scene)}"/>
      <path stroke="#203b43" stroke-width="12" fill="none"
        d="M376 469H191V55H998V469H466M320 469V772H530V469"/>
      <path stroke="#385460" stroke-width="10" stroke-dasharray="44 18" d="M614 55V469"/>
      <g fill="#fdfdfb" opacity=".92">
        <rect x="212" y="72" width="144" height="40" rx="5"/>
        <rect x="635" y="72" width="120" height="40" rx="5"/>
        <rect x="336" y="713" width="112" height="40" rx="5"/>
      </g>
      <g fill="#445f68" font-weight="bold" font-size="20" letter-spacing="3">
        <text x="223" y="100">KITCHEN</text>
        <text x="646" y="100">LIVING</text>
        <text x="347" y="741">ENTRY</text>
      </g>
      <g fill="#657982" font-size="22" transform="translate(630,620)">
        <text font-size="36" font-weight="bold">Flat 1</text>
        <text y="40">Insta360 X4 · SwitchSplat</text>
        <path stroke="#657982" stroke-width="4" stroke-dasharray="12 7" d="M0 92H72"/>
        <text x="88" y="99">Open transition</text>
        <text y="148">Estimated layout · No measured scale</text>
      </g>
    </svg>"""
    subprocess.run(
        [
            "node",
            "-e",
            "process.stdin.pipe(require('sharp')()).png().toFile(process.argv[1])",
            str(args.out / "flat1.png"),
        ],
        input=svg.encode(),
        check=True,
    )


if __name__ == "__main__":
    main()
