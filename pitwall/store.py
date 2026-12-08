"""Processed session files on disk, background builds, and in-memory caches."""

from __future__ import annotations

import json
import os
import threading
import time
import traceback
from collections import OrderedDict

from pitwall import config

SESSION_CODES = {
    "R": "Race", "S": "Sprint", "Q": "Qualifying", "SQ": "Sprint Qualifying",
    "FP1": "Practice 1", "FP2": "Practice 2", "FP3": "Practice 3",
}


def parse_slug(slug: str):
    parts = slug.split("-", 2)
    if len(parts) != 3 or not parts[0].isdigit() or not parts[1].isdigit():
        raise ValueError(f"Not a session: {slug}")
    year, rnd, code = parts
    if code not in SESSION_CODES:
        raise ValueError(f"Unknown session code {code}")
    return int(year), int(rnd), code


def make_slug(year: int, rnd: int, code: str) -> str:
    return f"{year}-{rnd:02d}-{code}"


def path_for(slug: str) -> str:
    return os.path.join(config.data_dir(), f"{slug}.json")


class _LRU(OrderedDict):
    def __init__(self, size):
        super().__init__()
        self.size = size
        self.lock = threading.Lock()
        self.loading = {}

    def get_or(self, key, factory):
        with self.lock:
            if key in self:
                self.move_to_end(key)
                return self[key]
            key_lock = self.loading.setdefault(key, threading.Lock())
        with key_lock:                    # load each item once, even if asked for twice at the same time
            with self.lock:
                if key in self:
                    return self[key]
            value = factory()
            with self.lock:
                self[key] = value
                while len(self) > self.size:
                    self.popitem(last=False)
        return value


_data_cache = _LRU(4)
_session_cache = _LRU(2)
_jobs: dict = {}
_jobs_lock = threading.Lock()


def library() -> list:
    """Sessions already processed and ready to watch."""
    out = []
    d = config.data_dir()
    if not os.path.isdir(d):
        return out
    for name in sorted(os.listdir(d), reverse=True):
        if not name.endswith(".meta.json"):
            continue
        try:
            with open(os.path.join(d, name)) as f:
                meta = json.load(f)
            if meta.get("meta_version", 1) < 2 and exists(meta["slug"]):
                meta = _write_meta(meta["slug"], get(meta["slug"]))   # upgrade older library entries
            out.append(meta)
        except Exception:
            continue
    out.sort(key=lambda m: (m.get("year", 0), m.get("round", 0), m.get("slug", "")), reverse=True)
    return out


def _podium(data: dict) -> list:
    """Top three: official result for races, best lap for timed sessions."""
    drivers = data["drivers"]
    if data["meta"]["race"]:
        order = sorted((c for c, d in drivers.items() if d.get("result")), key=lambda c: drivers[c]["result"])
    else:
        best = {c: min((l["time_ms"] for l in data["laps"].get(c, []) if l.get("time_ms")), default=None) for c in drivers}
        order = sorted((c for c in drivers if best[c]), key=lambda c: best[c])
    return [{"code": c, "name": drivers[c]["name"], "team": drivers[c]["team"], "color": drivers[c]["color"]} for c in order[:3]]


def _write_meta(slug: str, data: dict) -> dict:
    m = data["meta"]
    xs, ys = data["track"]["x"], data["track"]["y"]
    step = max(1, len(xs) // 240)
    meta = {"slug": slug, "year": m["year"], "round": m["round"], "event": m["event"], "kind": m["kind"],
            "country": m["country"], "location": m.get("location"), "date": m["date"], "race": m["race"],
            "laps": m.get("total_laps"), "length_m": m.get("lap_length_m"),
            "winner": next((c for c, d in data["drivers"].items() if d.get("result") == 1), None) if m["race"] else None,
            "podium": _podium(data),
            "track": {"x": xs[::step], "y": ys[::step]},
            "size_mb": round(os.path.getsize(path_for(slug)) / 1e6, 1), "meta_version": 2}
    with open(os.path.join(config.data_dir(), f"{slug}.meta.json"), "w") as f:
        json.dump(meta, f, separators=(",", ":"))
    return meta


def delete(slug: str):
    for path in (path_for(slug), os.path.join(config.data_dir(), f"{slug}.meta.json")):
        try:
            os.remove(path)
        except OSError:
            pass
    with _data_cache.lock:
        _data_cache.pop(slug, None)
    with _jobs_lock:
        _jobs.pop(slug, None)         # so it can be downloaded again


def exists(slug: str) -> bool:
    return os.path.exists(path_for(slug))


def get(slug: str) -> dict:
    return _data_cache.get_or(slug, lambda: json.load(open(path_for(slug))))


def raw_bytes(slug: str) -> bytes:
    with open(path_for(slug), "rb") as f:
        return f.read()


def fastf1_session(slug: str):
    """The loaded FastF1 session (for telemetry, ghost laps). Loads from the local cache."""
    from pitwall.engine.session import setup_cache
    import fastf1

    def load():
        year, rnd, code = parse_slug(slug)
        setup_cache()
        s = fastf1.get_session(year, rnd, code)
        s.load(laps=True, telemetry=True, weather=False, messages=False)
        return s
    return _session_cache.get_or(slug, load)


def save(slug: str, data: dict):
    os.makedirs(config.data_dir(), exist_ok=True)
    tmp = path_for(slug) + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    os.replace(tmp, path_for(slug))
    _write_meta(slug, data)
    with _data_cache.lock:
        _data_cache.pop(slug, None)


def build(slug: str, hz: float = 2.0, offline: bool = False) -> dict:
    """Load from FastF1 and process. Blocking."""
    import fastf1
    from pitwall.engine.session import setup_cache
    from pitwall.engine.race import build_session
    year, rnd, code = parse_slug(slug)
    setup_cache(offline)
    _set_job(slug, "loading", "Downloading timing data (first time can take a minute)…")
    s = fastf1.get_session(year, rnd, code)
    s.load(laps=True, telemetry=True, weather=True, messages=True)
    _set_job(slug, "processing", "Building the replay…")
    data = build_session(s, hz=hz)
    save(slug, data)
    with _session_cache.lock:
        _session_cache[slug] = s
    return data


def _set_job(slug, state, message, error=None):
    with _jobs_lock:
        _jobs[slug] = {"slug": slug, "state": state, "message": message, "error": error, "updated": time.time()}


def job(slug: str) -> dict:
    if exists(slug):
        return {"slug": slug, "state": "ready", "message": "Ready", "error": None}
    with _jobs_lock:
        return _jobs.get(slug, {"slug": slug, "state": "missing", "message": "Not processed yet", "error": None})


def start_build(slug: str) -> dict:
    current = job(slug)
    if current["state"] in ("loading", "processing", "ready"):
        return current
    _set_job(slug, "loading", "Starting…")

    def run():
        try:
            build(slug)
            _set_job(slug, "ready", "Ready")
        except Exception as e:
            msg = str(e)
            hint = msg
            if "auth" in msg.lower() or "token" in msg.lower() or "sign in" in msg.lower() or "401" in msg:
                hint = "F1 timing data needs an F1TV account. Sign in under Settings, then try again."
            elif "offline" in msg.lower():
                hint = "This session isn't in the local cache and offline mode is on."
            traceback.print_exc()
            _set_job(slug, "error", hint, error=msg)

    threading.Thread(target=run, daemon=True).start()
    return job(slug)
