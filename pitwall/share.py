"""Saving share cards and clips made in the app to the Downloads folder."""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time

MAGIC = {"png": b"\x89PNG\r\n\x1a\n"}
_lock = threading.Lock()
_clip: dict | None = None


def downloads() -> str:
    return os.environ.get("PITCOM_DOWNLOADS") or os.path.join(os.path.expanduser("~"), "Downloads")


def free_path(name: str, ext: str) -> str:
    """A tidy file name in Downloads that never overwrites anything."""
    stem = re.sub(r"[^A-Za-z0-9 ,.()-]+", "", name).strip(" .")[:80] or "Pitcom"
    folder = downloads()
    os.makedirs(folder, exist_ok=True)
    for k in range(1, 1000):
        p = os.path.join(folder, f"{stem}{'' if k == 1 else f' {k}'}.{ext}")
        if not os.path.exists(p):
            return p
    raise OSError("Too many files with that name in Downloads")


def save_png(name: str, body: bytes) -> str:
    if not body.startswith(MAGIC["png"]):
        raise ValueError("That isn't a picture")
    p = free_path(name, "png")
    with open(p, "xb") as f:
        f.write(body)
    return p


def copy_png(body: bytes):
    if not body.startswith(MAGIC["png"]):
        raise ValueError("That isn't a picture")
    from AppKit import NSPasteboard, NSPasteboardTypePNG
    from Foundation import NSData
    pb = NSPasteboard.generalPasteboard()
    pb.clearContents()
    if not pb.setData_forType_(NSData.dataWithBytes_length_(body, len(body)), NSPasteboardTypePNG):
        raise OSError("The Mac wouldn't accept the picture")


def _encoder() -> str:
    base = getattr(sys, "_MEIPASS", None) or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "build")
    p = os.path.join(base, "clipwriter")
    if not os.path.exists(p):
        raise OSError("The video encoder isn't installed")
    return p


def clip_start(name: str, w: int, h: int, fps: int) -> str:
    global _clip
    with _lock:
        _drop()
        free_path(name, "mp4")      # fail now, not after a minute of work
        part = os.path.join(tempfile.mkdtemp(prefix="pitcom-"), "clip.mp4")   # the encoder leaves scraps beside its file
        proc = subprocess.Popen([_encoder(), part, str(w), str(h), str(fps)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        _clip = {"id": f"c{time.monotonic_ns()}", "proc": proc, "part": part, "name": name, "n": 0}
        return _clip["id"]


def _mine(cid: str) -> dict:
    if not _clip or _clip["id"] != cid:
        raise KeyError("That clip was cancelled")
    return _clip


def clip_frame(cid: str, jpeg: bytes):
    with _lock:
        c = _mine(cid)
        if not jpeg.startswith(b"\xff\xd8") or c["n"] >= 5400:
            raise ValueError("Bad frame")
        try:
            c["proc"].stdin.write(len(jpeg).to_bytes(4, "little") + jpeg)
        except OSError:
            err = c["proc"].stderr.read().decode(errors="replace")[:200]
            _drop()
            raise OSError(f"The video encoder stopped: {err}")
        c["n"] += 1


def clip_finish(cid: str) -> str:
    global _clip
    with _lock:
        c = _mine(cid)
        _, err = c["proc"].communicate(timeout=120)
        _clip = None
        try:
            if c["proc"].returncode != 0:
                raise OSError(f"Couldn't make the video: {err.decode(errors='replace')[:200]}")
            out = free_path(c["name"], "mp4")
            shutil.move(c["part"], out)
            return out
        finally:
            _tidy(c["part"])


def clip_cancel(cid: str):
    with _lock:
        if _clip and _clip["id"] == cid:
            _drop()


def _drop():
    """Stop a clip that's being made and remove its half-written file."""
    global _clip
    if _clip:
        _clip["proc"].kill()
        _clip["proc"].wait()
        _tidy(_clip["part"])
        _clip = None


def _tidy(part):
    """Remove the temporary folder a clip was built in."""
    folder = os.path.dirname(part)
    if os.path.basename(folder).startswith("pitcom-"):
        shutil.rmtree(folder, ignore_errors=True)
