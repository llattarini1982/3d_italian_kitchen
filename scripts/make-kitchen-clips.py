"""Builds the 3D Kitchen's web copies of Luca's clips: cap to thigh, picture on top, its cut-out mask below.

A real mask (instead of "black is see-through") is what keeps his black cap, eyes and pans solid.
Every clip is lined up the same way, so he never jumps or changes size between steps.
Usage: python scripts/make-kitchen-clips.py [italian-kitchen-hologram folder] [clip names]   (needs ffmpeg, numpy, scipy)
"""
import importlib.util
import os
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy import ndimage as nd

spec = importlib.util.spec_from_file_location("ar", Path(__file__).with_name("make-ar-clips.py"))
ar = importlib.util.module_from_spec(spec)
_argv, sys.argv = sys.argv, sys.argv[:1]
spec.loader.exec_module(ar)
sys.argv = _argv

SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ar.SRC
HOLO = ar.HOLO
OUT = ar.APP / "assets" / "hologram-kitchen"
# Keep KITCHEN_CLIP in src/hologram/config.ts in step with these four.
W, H = 496, 624
PERSON = 729  # Luca's height in pixels, cap to feet (the feet are below the frame, behind the counter)
CAP = 100  # Row of the top of his cap: room above it for the spaghetti he lifts

# output name: (picture, black-background clip for the mask or None if the picture is one, cap top as in make-ar-clips, sound)
CLIPS = {
    **{
        f"carbonara-step{n}": (SRC / f"chef-step{n}{'-cook' if n == 2 else ''}-my-voice.mp4", None, cap, HOLO / f"carbonara-step{n}.mp4")
        for n, cap in ((1, 0.140), (2, 0.140), (3, 0.140), (4, 0.135), (5, 0.121))
    },
    "carbonara-welcome": (SRC / "chef-carbonara-3-ai-original.mp4", None, None, HOLO / "welcome-spaghetti-alla-carbonara.mp4"),
    "welcome": (SRC / "chef-welcome.mp4", HOLO / "chef-talking.mp4", None, HOLO / "chef-talking.mp4"),
    "idle": (SRC / "chef-idle.mp4", HOLO / "chef-idle.mp4", None, None),
}


def mask(frame):
    alpha = ar.cut_out(frame)
    # A dark hole wider than tall is the inside of a pan or pot, not the gap between an arm and the body.
    solid = alpha > 0.5
    holes, n = nd.label(nd.binary_fill_holes(solid) & ~solid)
    for i, (ys, xs) in enumerate(nd.find_objects(holes), 1):
        if (xs.stop - xs.start) > 1.5 * (ys.stop - ys.start):
            alpha = np.maximum(alpha, nd.gaussian_filter(nd.binary_dilation(holes == i, iterations=2).astype(np.float32), 0.7))
    return np.clip(alpha, 0, 1)


def soft(solid):
    return (np.clip(nd.gaussian_filter(solid.astype(np.float32), 0.8), 0, 1) * 255).astype(np.uint8)


def off_the_wall(picture, solid):
    """Removes wall-coloured pixels that touch the outline of a borrowed mask."""
    img = nd.gaussian_filter(picture.astype(np.float32), (0.8, 0.8, 0))
    out = ~nd.binary_dilation(solid, iterations=6)
    weight = nd.uniform_filter(out.astype(np.float32), 81) + 1e-4
    wall = np.stack([nd.uniform_filter(img[..., c] * out, 81) / weight for c in range(3)], axis=-1)
    walllike = np.abs(img - wall).max(axis=2) < 20
    band = solid & ~nd.binary_erosion(solid, iterations=24)
    outside = nd.binary_propagation(~solid, mask=~solid | (band & walllike))
    solid = nd.binary_opening(~outside & solid, iterations=2)
    return soft(nd.binary_erosion(solid, iterations=2))


def build(name, picture, masked, cap, sound):
    frames = ar.read(picture)
    n, h, w, _ = frames.shape
    if masked:
        # The studio wall is still in the picture: borrow the mask, then trim the wall it let through.
        alphas = [off_the_wall(p, nd.zoom(mask(f), (h / f.shape[0], w / f.shape[1]), order=1) > 0.5) for p, f in zip(frames, ar.read(masked))]
        n = min(n, len(alphas))
        frames, alphas = frames[:n], np.stack(alphas[:n])
    else:
        alphas = np.stack([soft(nd.binary_erosion(mask(f) > 0.5)) for f in frames])
    rows = np.flatnonzero((alphas > 127).sum(axis=(0, 2)) > n * 6)
    feet = rows[-1] + 1
    top = cap * h if cap is not None else rows[0]
    scale = PERSON / (feet - top)
    cw, ch = round(W / scale), round(H / scale)
    x0, y0 = (w - cw) // 2, round(top - CAP / scale)
    ys, xs = np.arange(ch) + y0, np.arange(cw) + x0
    inside = ((ys >= 0) & (ys < h))[:, None] & ((xs >= 0) & (xs < w))[None]
    audio = ["-i", str(sound), "-map", "1:a?", "-c:a", "copy"] if sound else []
    enc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{cw}x{ch * 2}", "-r", str(ar.FPS), "-i", "-", *audio[:2],
         "-map", "0:v", *audio[2:], "-vf", f"scale={W}:{H * 2}:flags=lanczos:out_color_matrix=bt709,format=yuv420p",
         "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
         "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-shortest", "-movflags", "+faststart", str(OUT / f"{name}.mp4")],
        stdin=subprocess.PIPE)
    for frame, alpha in zip(frames, alphas):
        rgb = frame[ys.clip(0, h - 1)][:, xs.clip(0, w - 1)]
        a = alpha[ys.clip(0, h - 1)][:, xs.clip(0, w - 1)] * inside
        # Spread his own colours outwards a little, so soft mask edges never pick up black or studio wall.
        near = nd.distance_transform_edt(a < 200, return_distances=False, return_indices=True)
        rgb = rgb[near[0], near[1]]
        enc.stdin.write(np.concatenate([rgb, np.repeat(a[..., None], 3, axis=2).astype(np.uint8)]).tobytes())
    enc.stdin.close()
    if enc.wait():
        sys.exit(f"ffmpeg failed on {name}")
    print(f"{name}: {n} frames, cap {top:.0f}, feet {feet}, scale {scale:.2f}")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    with ProcessPoolExecutor(min(8, os.cpu_count() or 4)) as pool:
        for job in [pool.submit(build, name, *clip) for name, clip in CLIPS.items() if not sys.argv[2:] or name in sys.argv[2:]]:
            job.result()
