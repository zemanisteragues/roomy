"""Stitch an excerpt from the SwitchSplat Flat 1 X4 sequence at the source 4 fps.

Source: https://huggingface.co/datasets/xieyizheng/switchsplat
Use the fisheye release with FullCircle masks and COLMAP camera calibrations.
"""

import argparse
import struct
import subprocess
from pathlib import Path

import cv2
import numpy as np


def calibration(scene):
    sparse = scene / "sparse/0"
    lens = {}
    with (sparse / "cameras.bin").open("rb") as f:
        (count,) = struct.unpack("<Q", f.read(8))
        for _ in range(count):
            i, model, w, h, *params = struct.unpack("<iiQQ8d", f.read(88))
            if model != 5 or w != h:
                raise ValueError("Use the OPENCV_FISHEYE version of Flat 1.")
            lens[i] = params
    poses = {}
    with (sparse / "images.bin").open("rb") as f:
        (count,) = struct.unpack("<Q", f.read(8))
        for _ in range(count):
            _, w, x, y, z, tx, ty, tz, camera = struct.unpack("<I7dI", f.read(64))
            name = bytearray()
            while (c := f.read(1)) and c != b"\0":
                name.extend(c)
            (points,) = struct.unpack("<Q", f.read(8))
            f.seek(points * 24, 1)
            rotation = np.asarray(
                [
                    [
                        1 - 2 * y * y - 2 * z * z,
                        2 * x * y - 2 * z * w,
                        2 * x * z + 2 * y * w,
                    ],
                    [
                        2 * x * y + 2 * z * w,
                        1 - 2 * x * x - 2 * z * z,
                        2 * y * z - 2 * x * w,
                    ],
                    [
                        2 * x * z - 2 * y * w,
                        2 * y * z + 2 * x * w,
                        1 - 2 * x * x - 2 * y * y,
                    ],
                ],
                np.float32,
            )
            poses[name.decode()] = (lens[camera], rotation, -rotation.T @ [tx, ty, tz])
    return poses


def rays(width, heading):
    # COLMAP uses image-down Y. Keep world north fixed across all frames.
    h = width // 2
    lon = (
        (np.arange(width, dtype=np.float32) + 0.5) * (2 * np.pi / width)
        - np.pi
        + np.deg2rad(heading)
    )
    lat = (np.arange(h, dtype=np.float32)[:, None] + 0.5) * (np.pi / h) - np.pi / 2
    return np.stack(
        [
            np.sin(lon) * np.cos(lat),
            np.broadcast_to(np.sin(lat), (h, width)),
            np.cos(lon) * np.cos(lat),
        ],
        -1,
    ).astype(np.float32)


def view(root, key, pose, directions):
    intrinsics, rotation, _ = pose
    fx, fy, cx, cy, k1, k2, k3, k4 = intrinsics
    image = cv2.imread(str(root / "images_2" / key))
    mask = cv2.imread(
        str(root / "masks_2/masks-20_2" / key.replace(".png", "_mask.png")), 0
    )
    if image is None or mask is None:
        raise ValueError(f"Missing image or operator mask for {key}")
    # images_2 is half the resolution of the calibrated image sensor.
    x, y, z = cv2.split(cv2.transform(directions, rotation))
    r = cv2.magnitude(x, y)
    t = np.arctan2(r, z)
    t2 = t * t
    s = t * (1 + t2 * (k1 + t2 * (k2 + t2 * (k3 + t2 * k4)))) / np.maximum(1e-7, r)
    u = (cx + fx * x * s) * 0.5 - 0.5
    v = (cy + fy * y * s) * 0.5 - 0.5
    weight = np.clip((z + 0.07) / 0.14, 0.0, 1.0)
    fg = cv2.dilate((mask > 127).astype(np.uint8), np.ones((19, 19), np.uint8))
    color = cv2.remap(image, u, v, cv2.INTER_LINEAR)
    hidden = cv2.remap(fg, u, v, cv2.INTER_NEAREST)
    return color, weight, hidden


def panorama(root, idx, poses, directions):
    keys = [f"camera{c}/frame_{idx:04d}.png" for c in [1, 2]]
    (a, w, ma), (b, v, mb) = [view(root, k, poses[k], directions) for k in keys]
    f = (w / np.maximum(w + v, 1e-7))[:, :, None]
    rgb = (a * f + b * (1 - f)).astype(np.uint8)
    mask = (((ma > 0) & (w > 0)) | ((mb > 0) & (v > 0))).astype(np.uint8)
    # A soft fill hides the masked camera holder. These pixels are estimates.
    # Wrap the panorama so inpainting sees both sides of the ±180° seam.
    h, w = mask.shape
    size = (640, 320)
    reduced = cv2.resize(rgb, size, interpolation=cv2.INTER_AREA)
    m = cv2.resize(mask, size, interpolation=cv2.INTER_NEAREST)
    m = cv2.dilate(m, np.ones((3, 3), np.uint8))

    def pad(a):
        return cv2.copyMakeBorder(a, 0, 0, 128, 128, cv2.BORDER_WRAP)

    filled = cv2.inpaint(pad(reduced), pad(m), 5, cv2.INPAINT_TELEA)[:, 128:-128]
    softened = cv2.resize(cv2.GaussianBlur(filled, (0, 0), 4), (w, h))
    blend = cv2.GaussianBlur(
        cv2.dilate(mask, np.ones((15, 15), np.uint8)).astype(np.float32), (0, 0), 2
    )[:, :, None]
    return (rgb * (1 - blend) + softened * blend).astype(np.uint8)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("scene", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--first", type=int, default=524)
    p.add_argument("--last", type=int, default=563)
    p.add_argument("--width", type=int, default=2560)
    p.add_argument("--heading", type=float, default=169.634)
    args = p.parse_args()
    if args.width % 4 or args.width < 256 or args.first > args.last:
        p.error("Choose a width divisible by four and an ascending frame range.")
    poses = calibration(args.scene)
    rays0 = rays(args.width, args.heading)
    with subprocess.Popen(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pixel_format",
            "bgr24",
            "-video_size",
            f"{args.width}x{args.width // 2}",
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
            str(args.out),
        ],
        stdin=subprocess.PIPE,
    ) as encoder:
        for i in range(args.first, args.last + 1):
            rgb = panorama(args.scene, i, poses, rays0)
            encoder.stdin.write(rgb.tobytes())
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError("ffmpeg failed")


if __name__ == "__main__":
    main()
