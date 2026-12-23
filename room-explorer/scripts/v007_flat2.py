"""Derive the Flat 2 demo from the SwitchSplat Insta360 X4 fisheye capture.

See samples/v007/flat2/README.md for licensing and source layout.
"""

import argparse
import base64
import json
import struct
import subprocess
from pathlib import Path

import cv2
import numpy as np
from v007_stitch import calibration, panorama, rays


# Align the dominant wall, floor and ceiling planes in the registered scene.
# These rotations were fitted by concentrating projections on three axes.
def rotate(angles):
    return cv2.Rodrigues(np.deg2rad(angles))[0]


LEVEL = rotate([0.0, -0.5, 0.0]) @ rotate([-23.3, -0.5, -11.0])
SHEET = [1250, 900]
# Center the work area and kitchen fittings in the respective panoramas.
ZONES = [("living", 2230, 2253, 90), ("kitchen", 2280, 2295, -90)]


def project(points):
    return (points @ LEVEL.T)[..., [0, 2]] * [50, -50] + [320, 445]


def stitch(scene, poses, path, first, last, heading):
    directions = rays(2560, heading) @ LEVEL.astype(np.float32)
    command = [
        "ffmpeg",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pixel_format",
        "bgr24",
        "-video_size",
        "2560x1280",
        "-framerate",
        "4",
        "-i",
        "-",
        "-an",
        "-c:v",
        "libx264",
        "-crf",
        "16",
        "-preset",
        "fast",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(path),
    ]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        for i in range(first, last + 1):
            encoder.stdin.write(panorama(scene, i, poses, directions).tobytes())
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError("ffmpeg failed")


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
    counts, _, _ = np.histogram2d(
        y, x, bins=SHEET[::-1], range=((0, SHEET[1]), (0, SHEET[0]))
    )
    heat = cv2.GaussianBlur(np.log1p(counts), (0, 0), 0.8)
    layer = np.empty((*heat.shape, 4), np.uint8)
    layer[:, :, :] = [93, 86, 29, 0]
    layer[:, :, 3] = np.minimum(heat * 270, 160)
    return base64.b64encode(cv2.imencode(".png", layer)[1]).decode()


def drawing(scene, out):
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
      width="1250" height="900" font-family="sans-serif">
      <rect width="1250" height="900" fill="#fdfdfb"/>
      <path fill="#f0f5f2" d="M470 56H1050V645H470Z"/>
      <path fill="#f8f4eb" d="M83 175H470V645H394V778H155V676H83Z"/>
      <image opacity=".55" width="1250" height="900" xlink:href="data:image/png;base64,{density(scene)}"/>
      <path stroke="#203b43" stroke-width="12" fill="none"
        d="M205 778H155V676H83V175H470V56H1050V645H394V778H296"/>
      <path stroke="#385460" stroke-width="10" stroke-dasharray="44 18" d="M470 175V645"/>
      <g fill="#fdfdfb" opacity=".94">
        <rect x="107" y="195" width="154" height="42" rx="6"/>
        <rect x="495" y="79" width="138" height="42" rx="6"/>
      </g>
      <g fill="#445f68" font-weight="bold" font-size="20" letter-spacing="3">
        <text x="121" y="223">KITCHEN</text>
        <text x="508" y="107">LIVING</text>
      </g>
      <g transform="translate(490,715)">
        <rect y="-33" width="670" height="171" rx="12" fill="#fdfdfb" opacity=".94"/>
        <g fill="#526f76" font-size="21" transform="translate(16,12)">
          <text font-size="33" font-weight="bold">Flat 2</text>
          <text x="142" y="-3">Insta360 X4 · SwitchSplat</text>
          <path stroke="#657982" stroke-width="4" stroke-dasharray="12 7" d="M0 48H72"/>
          <text x="88" y="55">Open transition</text>
          <text y="99">Estimated layout · No measured scale</text>
        </g>
      </g>
    </svg>"""
    subprocess.run(
        [
            "node",
            "-e",
            "process.stdin.pipe(require('sharp')()).png().toFile(process.argv[1])",
            str(out),
        ],
        input=svg.encode(),
        check=True,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scene", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--plan-only", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    poses = calibration(args.scene)
    pins = {}
    for _, first, last, _ in ZONES:
        for idx in range(first, last + 1):
            center = poses[f"camera1/frame_{idx:04d}.png"][2]
            pins[idx] = np.round(project(center) / SHEET, 5).tolist()
    (args.out / "positions.json").write_text(json.dumps(pins, indent=2) + "\n")
    drawing(args.scene, args.out / "flat2.png")
    if not args.plan_only:
        for name, first, last, heading in ZONES:
            stitch(args.scene, poses, args.out / f"{name}.mp4", first, last, heading)


if __name__ == "__main__":
    main()
