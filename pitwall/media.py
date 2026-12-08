"""Driver, car and team pictures, loaded from formula1.com on first use and kept on disk.

Nothing is bundled with the app. A picture that isn't available is simply left out.
"""

from __future__ import annotations

import os
import re
import time

from pitwall import config

BASE = "https://media.formula1.com/image/upload"
_missing: dict[str, float] = {}


def picture(year: int, team: str, what: str):
    """Path of a cached picture, or None. `what` is "car", "logo" or a driver id such as maxver01."""
    if not (2024 <= year <= 2100 and re.fullmatch(r"[a-z0-9]{2,24}", team)
            and re.fullmatch(r"car|logo|[a-z]{4,12}\d\d(-head)?", what)):
        return None
    folder = os.path.join(config.home_dir(), "media-cache")
    name = f"{year}-{team}-{what}.webp"
    path = os.path.join(folder, name)
    if os.path.exists(path):
        return path
    if what.endswith("-head"):
        full = picture(year, team, what[:-5])
        return _head(full, path) if full else None
    if config.offline() or time.time() - _missing.get(name, 0) < 600:
        return None
    root = f"v1740000000/common/f1/{year}/{team}"
    if what == "car":
        url = f"{BASE}/c_lfill,w_1800/q_auto/{root}/{year}{team}carright.webp"
    elif what == "logo":
        url = f"{BASE}/c_lfill,w_200/q_auto/{root}/{year}{team}logowhite.webp"
    else:
        url = f"{BASE}/c_lfill,w_800/q_auto/{root}/{what}/{year}{team}{what}right.webp"
    try:
        import requests
        r = requests.get(url, timeout=12)
        if r.status_code != 200 or not r.headers.get("content-type", "").startswith("image/"):
            raise ValueError(r.status_code)
        os.makedirs(folder, exist_ok=True)
        tmp = f"{path}.{os.getpid()}-{time.monotonic_ns()}.tmp"
        with open(tmp, "wb") as f:
            f.write(r.content)
        os.replace(tmp, path)
        return path
    except Exception:
        _missing[name] = time.time()
        return None


def _head(full: str, path: str):
    """Head-and-shoulders square cut from a full-length picture, whatever its framing."""
    try:
        from PIL import Image
        im = Image.open(full).convert("RGBA")
        alpha = im.getchannel("A").point(lambda v: 255 if v > 60 else 0)
        box = alpha.getbbox()
        top = box[1]
        strip = alpha.crop((0, top, im.width, top + im.width // 6)).getbbox()   # hair to eyes
        wide = strip[2] - strip[0]
        mid, side = (strip[0] + strip[2]) // 2, int(wide * 1.62)
        x, y = mid - side // 2, top - int(side * 0.07)
        out = im.crop((x, y, x + side, y + side)).resize((240, 240), Image.LANCZOS)
        tmp = f"{path}.{time.monotonic_ns()}.webp"
        out.save(tmp, "WEBP", quality=90)
        os.replace(tmp, path)
        return path
    except Exception:
        return full
