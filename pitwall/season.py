"""Season data for the home, schedule and standings screens.

Calendars come from FastF1; championship standings from the Ergast-compatible
API through FastF1. Both are cached on disk so the app still opens offline.
"""

from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone

from pitwall import config, store

STANDINGS_TTL_S = 6 * 3600


def _cache_path(name: str) -> str:
    d = os.path.join(config.home_dir(), "season-cache")
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, name)


def _cached(name: str, ttl: float, fetch):
    """Fresh value from fetch(), or the last good one on disk when that fails."""
    path = _cache_path(name)
    old = None
    if os.path.exists(path):
        try:
            with open(path) as f:
                old = json.load(f)
        except Exception:
            old = None
    if old and time.time() - old.get("_at", 0) < ttl:
        return old["value"]
    if not config.offline():
        try:
            try:
                value = fetch()
            except Exception:   # the standings service is often slow; one more go usually works
                value = fetch()
            with open(path, "w") as f:
                json.dump({"_at": time.time(), "value": value}, f)
            return value
        except Exception:
            pass
    return old["value"] if old else None


def calendar(year: int):
    from pitwall.engine.session import schedule

    def fetch():
        return schedule(year)
    # Past seasons never change; the current one is refreshed every few hours.
    ttl = 30 * 86400 if year < datetime.now(timezone.utc).year else 3 * 3600
    return _cached(f"calendar-{year}.json", ttl, fetch)


CIRCUITS_URL = "https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson"  # MIT licence
# Calendar place names that differ from the circuit list's.
VENUES = {"miamigardens": "miami", "montecarlo": "monaco", "marinabay": "singapore", "kualalumpur": "sepang",
          "yasisland": "yasmarina", "nurburgring": "nurburg", "mugello": "scarperiaesanpiero", "aldaayen": "lusail"}


def _key(place: str) -> str:
    import unicodedata
    s = unicodedata.normalize("NFKD", place).encode("ascii", "ignore").decode().lower()
    s = "".join(c for c in s if c.isalnum())
    return VENUES.get(s, s)


def circuits() -> dict:
    """Outline, name and length of each circuit, by venue."""
    def fetch():
        import math
        import requests
        r = requests.get(CIRCUITS_URL, timeout=12)
        r.raise_for_status()
        out = {}
        for f in r.json()["features"]:
            p, pts = f["properties"], f["geometry"]["coordinates"]
            k = math.cos(math.radians(pts[0][1]))
            out[_key(p["Location"])] = {
                "name": p["Name"], "length_m": p.get("length"),
                "x": [round((a - pts[0][0]) * k * 1e5) for a, _ in pts], "y": [round((b - pts[0][1]) * 1e5) for _, b in pts]}
        return out
    return _cached("circuits.json", 30 * 86400, fetch) or {}


def winners(year: int) -> dict:
    """Each finished race's winner, by round."""
    def fetch():
        from fastf1.ergast import Ergast
        res = Ergast().get_race_results(season=year, results_position=1)
        return {str(int(d["round"])): {"first": str(r["givenName"]), "last": str(r["familyName"]), "team": str(r["constructorName"])}
                for (_, d), c in zip(res.description.iterrows(), res.content) for _, r in c.head(1).iterrows()}
    return _cached(f"winners-{year}.json", STANDINGS_TTL_S, fetch) or {}


def with_circuits(events):
    all_ = circuits()
    out = []
    for ev in events:
        c = all_.get(_key(ev.get("location", "")))
        out.append({**ev, "circuit": c["name"] if c else None, "length_m": c["length_m"] if c else None,
                    "track": {"x": c["x"], "y": c["y"]} if c else None})
    return out


def standings(year: int):
    def fetch():
        from fastf1.ergast import Ergast
        e = Ergast()
        drv = e.get_driver_standings(season=year).content
        con = e.get_constructor_standings(season=year).content
        if not drv:
            return {"drivers": [], "constructors": []}
        d, c = drv[0], con[0] if con else None
        # A driver who changed teams is listed with all of them: use the one from the latest race.
        now_at = {}
        if any(len(n) > 1 for n in d["constructorNames"]):
            try:
                for res in e.get_race_results(season=year, round="last").content:
                    now_at.update(zip(res["driverId"], res["constructorName"]))
            except Exception:
                pass
        drivers = [{
            "id": str(r["driverId"]),
            "pos": int(r["position"]), "points": float(r["points"]), "wins": int(r["wins"]),
            "code": str(r.get("driverCode") or r["familyName"][:3].upper()),
            "number": str(r.get("driverNumber") or ""),
            "first": str(r["givenName"]), "last": str(r["familyName"]),
            "team": now_at.get(r["driverId"]) or (str(r["constructorNames"][-1]) if len(r["constructorNames"]) else ""),
        } for _, r in d.iterrows()]
        constructors = [] if c is None else [{
            "pos": int(r["position"]), "points": float(r["points"]), "wins": int(r["wins"]),
            "team": str(r["constructorName"]),
        } for _, r in c.iterrows()]
        return {"drivers": drivers, "constructors": constructors}
    st = _cached(f"standings3-{year}.json", STANDINGS_TTL_S, fetch)
    extra = _podiums(year) if st else None
    if st and extra:
        for d in st["drivers"]:
            d["podiums"], d["poles"] = (extra[k].get(d.get("id"), 0) for k in ("podiums", "poles"))
    return st


def _podiums(year: int):
    """Podiums and starts from the front for each driver, or None if they don't load."""
    def fetch():
        from fastf1.ergast import Ergast
        e = Ergast()
        podiums: dict = {}
        poles: dict = {}
        for place in (1, 2, 3):
            for res in e.get_race_results(season=year, results_position=place, limit=100).content:
                for who in res["driverId"]:
                    podiums[who] = podiums.get(who, 0) + 1
        for res in e.get_race_results(season=year, grid_position=1, limit=100).content:
            for who in res["driverId"]:
                poles[who] = poles.get(who, 0) + 1
        if not podiums:
            raise ValueError("no results")
        return {"podiums": podiums, "poles": poles}
    past = year < datetime.now(timezone.utc).year
    return _cached(f"podiums-{year}.json", 365 * 86400 if past else STANDINGS_TTL_S, fetch)


def _track_for(location: str):
    """A circuit outline from any processed session at the same venue."""
    for m in store.library():
        if m.get("location") == location and m.get("track"):
            return m["track"]
    return None


def home():
    now = datetime.now(timezone.utc)
    year = now.year
    events = calendar(year) or []
    upcoming = None
    for yr in (year, year + 1):
        evs = events if yr == year else (calendar(yr) or [])
        for ev in evs:
            dates = [s["date"] for s in ev["sessions"] if s.get("date")]
            last = max(dates) if dates else ev.get("date")
            if last and datetime.fromisoformat(last).replace(tzinfo=timezone.utc) > now:
                upcoming = {**ev, "year": yr, "total_rounds": len(evs)}
                break
        if upcoming:
            break
    if upcoming:
        upcoming = with_circuits([upcoming])[0]
        upcoming["track"] = _track_for(upcoming["location"]) or upcoming["track"]
    done = [ev for ev in events if all(s.get("done") for s in ev["sessions"])]
    st_year, last_year = year, year
    st = standings(year) or {"drivers": [], "constructors": []}
    if not st["drivers"] and not done:      # new year, nothing raced yet: show how last season ended
        st_year = year - 1
        st = standings(st_year) or st
        done_before = [ev for ev in (calendar(st_year) or []) if all(s.get("done") for s in ev["sessions"])]
        last_year = st_year
    else:
        done_before = done
    last_race = None
    if done_before:
        ev = with_circuits([done_before[-1]])[0]
        last_race = {**ev, "year": last_year, "slug": store.make_slug(last_year, ev["round"], "R"),
                     "track": _track_for(ev["location"]) or ev["track"]}
    season_over = bool(events) and len(done) == len(events)
    return {
        "year": year, "now": now.isoformat(), "next": upcoming, "last": last_race,
        "season_over": season_over, "rounds": len(events), "rounds_done": len(done),
        "standings": st, "standings_year": st_year, "library": store.library()[:8],
    }
