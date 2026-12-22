"""Builds the AR copies of Luca's clips: cut out, on pure cyan, feet at the bottom edge.

ViroReact can only make a video see-through by removing one key colour. Cyan, because nothing Luca wears
or holds is cyan, and any key colour left on his outline looks like hologram glow.
Usage: python scripts/make-ar-clips.py [folder with chef-step*-my-voice.mp4]   (needs ffmpeg, numpy, scipy)
"""
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy import ndimage as nd

APP = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else APP.parent / "italian-kitchen-hologram"
HOLO = APP / "assets" / "hologram"
OUT = APP / "assets" / "hologram-ar"
W, H = 496, 688  # Keep AR_CLIP in src/hologram/config.ts in step with these three.
PERSON = 652  # Luca's height in pixels, cap to feet
FPS = 24
KEY = np.array([0, 255, 255], np.float32)

# output name: (black-background source, top of Luca's cap as a fraction of the frame height or None to detect it, other sound source)
CLIPS = {
    "carbonara-step1": (SRC / "chef-step1-my-voice.mp4", 0.140),
    "carbonara-step2": (SRC / "chef-step2-cook-my-voice.mp4", 0.140),
    "carbonara-step3": (SRC / "chef-step3-my-voice.mp4", 0.140),
    "carbonara-step4": (SRC / "chef-step4-my-voice.mp4", 0.135),
    "carbonara-step5": (SRC / "chef-step5-my-voice.mp4", 0.121),
    # The app's own welcome clip is graded too dark to cut out, so this takes the brighter original and that clip's sound.
    "carbonara-welcome": (SRC / "chef-carbonara-3-ai-original.mp4", None, HOLO / "welcome-spaghetti-alla-carbonara.mp4"),
    "idle": (HOLO / "chef-idle.mp4", None),
}


def probe(path):
    out = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", str(path)], text=True)
    return map(int, out.strip().split(","))


def read(path):
    w, h = probe(path)
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(path), "-r", str(FPS), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3)


def cut_out(frame):
    """Alpha for a person on black. Dark areas enclosed by him (cap, pan, watch) are filled back in."""
    solid = nd.binary_closing(frame.max(axis=2) > 14, iterations=3)
    # Fill small dark holes only: a big one is a real gap, such as between the arm and the body.
    holes, n = nd.label(nd.binary_fill_holes(solid) & ~solid)
    if n:
        sizes = nd.sum_labels(np.ones_like(holes), holes, range(1, n + 1))
        solid |= np.isin(holes, 1 + np.flatnonzero(sizes < frame.shape[0] * frame.shape[1] * 0.0012))
    parts, n = nd.label(solid)
    if n > 1:
        sizes = nd.sum_labels(solid, parts, range(1, n + 1))
        solid = np.isin(parts, 1 + np.flatnonzero(sizes > 60))
    # Trim the soft dark rim left by the first cut-out, then feather by about a pixel.
    return np.clip(nd.gaussian_filter(nd.binary_erosion(solid, iterations=1).astype(np.float32), 0.7), 0, 1)


def build(name, source, cap, sound=None):
    frames = read(source)
    n, h, w, _ = frames.shape
    alphas = np.stack([(cut_out(f) * 255).astype(np.uint8) for f in frames])
    rows = np.flatnonzero((alphas > 127).sum(axis=(0, 2)) > n * 6)  # rows that are part of him in most frames
    feet = rows[-1] + 1
    top = cap * h if cap is not None else rows[0]
    scale = PERSON / (feet - top)
    cw, ch = round(W / scale), round(H / scale)
    x0, y0 = (w - cw) // 2, feet + 2 - ch
    enc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{cw}x{ch}", "-r", str(FPS), "-i", "-", "-i", str(sound or source),
         "-map", "0:v", "-map", "1:a?", "-vf", f"scale={W}:{H}:flags=lanczos:out_color_matrix=bt601,format=yuv420p",
         "-colorspace", "smpte170m", "-color_primaries", "bt709", "-color_trc", "bt709",
         "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-c:a", "copy", "-shortest", "-movflags", "+faststart", str(OUT / f"{name}.mp4")],
        stdin=subprocess.PIPE)
    ys, xs = np.arange(ch) + y0, np.arange(cw) + x0
    inside = ((ys >= 0) & (ys < h))[:, None] & ((xs >= 0) & (xs < w))[None]
    for frame, alpha in zip(frames, alphas):
        rgb = frame[ys.clip(0, h - 1)][:, xs.clip(0, w - 1)].astype(np.float32)
        a = (alpha[ys.clip(0, h - 1)][:, xs.clip(0, w - 1)] * inside)[..., None] / np.float32(255)
        enc.stdin.write((rgb * a + KEY * (1 - a)).round().astype(np.uint8).tobytes())
    enc.stdin.close()
    if enc.wait():
        sys.exit(f"ffmpeg failed on {name}")
    print(f"{name}: {n} frames, cap {top:.0f}, feet {feet}, scale {scale:.2f}")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        for job in [pool.submit(build, name, *clip) for name, clip in CLIPS.items()]:
            job.result()
