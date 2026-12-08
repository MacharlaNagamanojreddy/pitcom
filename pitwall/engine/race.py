"""
Turns a loaded FastF1 race session into one compact, self-contained replay file.

Design notes
------------
* Time: t = 0 is lights out (``session.session_start_time``). Everything is on
  this clock: samples, laps, pit stops, messages.
* Progress: every car's position is projected onto a reference lap so we know
  how far round the track it is. Combined with the official lap count this
  gives race distance, which orders the field mid-race.
* Classification: the grid order is used off the line, official flag times
  freeze the finishing order, and retired cars drop out instead of being
  "overtaken" while their telemetry sits frozen on track.
* Gaps: the gap to the leader is a timing-loop gap: how long ago the leader
  was at the point where this car is now. This is how real F1 timing works,
  and it is far steadier than distance divided by speed.
"""

from __future__ import annotations

import math
from typing import Optional

import numpy as np
import pandas as pd
from scipy.ndimage import median_filter
from scipy.spatial import cKDTree

from pitwall.engine import events as events_mod

DEFAULT_HZ = 2.0
REF_STEP_M = 5.0
GRID_HOLD_S = 8.0          # use the grid order for this long after lights out
RETIRE_STALL_S = 10.0
PRE_START_S = 20.0
POST_FINISH_S = 60.0
TYRES = {"SOFT": 0, "MEDIUM": 1, "HARD": 2, "INTERMEDIATE": 3, "WET": 4}


# --------------------------------------------------------------------------- helpers

def _secs(v) -> float:
    if v is None:
        return math.nan
    try:
        if pd.isna(v):
            return math.nan
    except (TypeError, ValueError):
        pass
    try:
        return float(v.total_seconds())
    except AttributeError:
        try:
            return float(v)
        except (TypeError, ValueError):
            return math.nan


def _rotate(x, y, deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return x * c - y * s, x * s + y * c


def _team_colour(row) -> str:
    c = str(row.get("TeamColor", "") or "").strip().lstrip("#")
    if len(c) == 6:
        return "#" + c.upper()
    return "#9A9AAE"


# --------------------------------------------------------------------------- reference lap

class ReferenceLap:
    """A densely resampled racing line used to measure how far round the lap a car is."""

    def __init__(self, x: np.ndarray, y: np.ndarray, dist: np.ndarray):
        order = np.argsort(dist)
        x, y, dist = x[order], y[order], dist[order]
        self.length = float(dist[-1])
        grid = np.arange(0.0, self.length, REF_STEP_M)
        self.x = np.interp(grid, dist, x)
        self.y = np.interp(grid, dist, y)
        self.d = grid
        self._tree = cKDTree(np.column_stack([self.x, self.y]))

    @classmethod
    def from_session(cls, session) -> "ReferenceLap":
        lap = session.laps.pick_quicklaps().pick_fastest() if hasattr(session.laps, "pick_quicklaps") else None
        if lap is None or (hasattr(lap, "empty") and lap.empty):
            lap = session.laps.pick_fastest()
        tel = lap.get_telemetry()
        tel = tel[(tel["X"] != 0) | (tel["Y"] != 0)]
        return cls(tel["X"].to_numpy(float), tel["Y"].to_numpy(float), tel["Distance"].to_numpy(float))

    def project(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        _, idx = self._tree.query(np.column_stack([x, y]))
        return self.d[idx]


# --------------------------------------------------------------------------- build

RACE_SESSIONS = ("Race", "Sprint")


def is_race(session) -> bool:
    return session.name in RACE_SESSIONS


def build_session(session, hz: float = DEFAULT_HZ) -> dict:
    """Everything the web app needs to replay and analyse a session.

    Races and sprints are ordered by race distance; qualifying and practice by
    best lap time so far, like the live timing screens."""
    race_mode = is_race(session)
    start_s = _secs(session.session_start_time)
    laps = session.laps.copy()
    results = session.results
    ref = ReferenceLap.from_session(session)
    circuit = _circuit_info(session)
    rotation = float(circuit.rotation) if circuit is not None else 0.0

    # ---- drivers & classification inputs
    drivers, grid, classified, status = {}, {}, [], {}
    for _, row in results.sort_values("Position").iterrows():
        code = str(row["Abbreviation"])
        if code not in set(laps["Driver"]):
            continue
        drivers[code] = {
            "name": str(row.get("FullName", code)),
            "first": str(row.get("FirstName", "")),
            "last": str(row.get("LastName", "")),
            "team": str(row.get("TeamName", "")),
            "number": str(row.get("DriverNumber", "")),
            "color": _team_colour(row),
            "grid": int(row["GridPosition"]) if race_mode and pd.notna(row.get("GridPosition")) and row["GridPosition"] > 0 else None,
            "result": int(row["Position"]) if pd.notna(row.get("Position")) else None,
            "classified": str(row.get("ClassifiedPosition", "")),
            "status": str(row.get("Status", "")),
            "points": float(row["Points"]) if pd.notna(row.get("Points")) else 0.0,
        }
        classified.append(code)
        status[code] = str(row.get("Status", ""))
    back = max((d["grid"] or 0 for d in drivers.values()), default=0)
    for code in classified:   # pit-lane starters (and every car outside races)
        if drivers[code]["grid"] is None:
            back += 1
            drivers[code]["grid"] = back
        grid[code] = drivers[code]["grid"]

    # ---- laps table on the race clock
    laps["start_t"] = laps["LapStartTime"].map(_secs) - start_s
    laps["end_t"] = laps["Time"].map(_secs) - start_s
    lap_table = {code: _lap_rows(laps[laps["Driver"] == code]) for code in drivers}

    finish_t, last_end = {}, {}
    for code, rows in lap_table.items():
        ends = [r["end_t"] for r in rows if r["end_t"] is not None]
        last_end[code] = max(ends) if ends else None
        if race_mode and drivers[code]["classified"].isdigit() and status[code] not in ("Retired", "Disqualified") \
                and last_end[code] is not None:
            finish_t[code] = last_end[code]
    if race_mode:
        t_end = max([v for v in last_end.values() if v is not None], default=0.0) + POST_FINISH_S
    else:
        t_end = max([v for v in last_end.values() if v is not None], default=0.0) + 30.0
    T = np.arange(-PRE_START_S, t_end, 1.0 / hz)

    # ---- per-driver samples
    samples, progress, retire_t = {}, {}, {}
    for code in drivers:
        num = drivers[code]["number"]
        s = _driver_samples(session, num, code, T, start_s, ref, lap_table[code], rotation)
        samples[code] = s
        progress[code] = s.pop("_progress")
        if race_mode and code not in finish_t:
            retire_t[code] = _retirement_time(T, progress[code], s["speed"], last_end[code])

    # Freeze progress once a car has finished or retired.
    for code in drivers:
        stop = finish_t.get(code, retire_t.get(code))
        if stop is not None:
            i = np.searchsorted(T, stop)
            if i < len(T):
                progress[code][i:] = progress[code][i - 1] if i > 0 else progress[code][0]

    if race_mode:
        laps_done = {c: sum(1 for r in lap_table[c] if r["end_t"] is not None) for c in drivers}
        positions, gaps = _classify(T, drivers, grid, classified, progress, finish_t, retire_t, ref.length, laps_done)
    else:
        positions, gaps = _classify_by_best_lap(T, drivers, lap_table)
    for code in drivers:
        samples[code]["pos"] = positions[code].tolist()
        samples[code]["gap"] = gaps[code]

    track_status = _track_status(session, start_s)
    race_control = _race_control(session, start_s)
    total_laps = int(np.nanmax(laps["LapNumber"])) if len(laps) else 0

    tx, ty = _rotate(ref.x, ref.y, rotation)
    corners = []
    try:
        for _, c in circuit.corners.iterrows():
            cx, cy = _rotate(float(c["X"]), float(c["Y"]), rotation)
            corners.append({"n": f"{int(c['Number'])}{c.get('Letter', '') or ''}", "x": round(cx), "y": round(cy),
                            "d": round(float(c["Distance"]))})
    except Exception:
        pass

    ev = session.event
    race = {
        "version": 1,
        "meta": {
            "year": int(ev["EventDate"].year),
            "round": int(ev["RoundNumber"]),
            "kind": session.name,
            "race": race_mode,
            "gap_unit": "tenths" if race_mode else "ms",
            "segments": _quali_segments(session, start_s) if "Qualifying" in session.name or "Shootout" in session.name else [],
            "event": str(ev["EventName"]),
            "country": str(ev.get("Country", "")),
            "location": str(ev.get("Location", "")),
            "date": ev["EventDate"].date().isoformat(),
            "total_laps": total_laps,
            "lap_length_m": round(ref.length, 1),
            "hz": hz,
            "t0": float(T[0]),
            "n": int(len(T)),
            "finish_t": round(min(finish_t.values()), 2) if finish_t else None,
        },
        "track": {"x": np.round(tx).astype(int).tolist(), "y": np.round(ty).astype(int).tolist(), "corners": corners},
        "drivers": drivers,
        "samples": samples,
        "laps": lap_table,
        "finish_t": {k: round(v, 2) for k, v in finish_t.items()},
        "retire_t": {k: round(v, 2) for k, v in retire_t.items()},
        "track_status": track_status,
        "race_control": race_control,
        "weather": _weather(session, start_s),
    }
    race["events"] = events_mod.detect(race) if race_mode else events_mod.detect_timed(race)
    return race


build_race = build_session


def _classify_by_best_lap(T, drivers, lap_table):
    """Order by best lap so far; gap = milliseconds off the session best."""
    codes = list(drivers)
    n = len(T)
    marks = []   # (time the lap was set, code, lap time ms)
    for c in codes:
        for r in lap_table[c]:
            if r["time_ms"] and r["end_t"] is not None:
                marks.append((r["end_t"], c, r["time_ms"]))
    marks.sort()
    pos = {c: np.zeros(n, dtype=int) for c in codes}
    gap = {c: [None] * n for c in codes}
    best = {}
    k = 0
    base_order = list(codes)
    for i, t in enumerate(T):
        while k < len(marks) and marks[k][0] <= t:
            _, c, ms = marks[k]
            best[c] = min(best.get(c, ms), ms)
            k += 1
        timed = sorted((c for c in codes if c in best), key=lambda c: best[c])
        order = timed + [c for c in base_order if c not in best]
        top = best[timed[0]] if timed else None
        for j, c in enumerate(order):
            pos[c][i] = j + 1
            gap[c][i] = (best[c] - top) if c in best and top is not None else None
    return pos, gap


def _quali_segments(session, start_s) -> list:
    """Start/end of Q1, Q2 and Q3 on the session clock."""
    try:
        parts = session.laps.split_qualifying_sessions()
    except Exception:
        return []
    out = []
    for name, part in zip(("Q1", "Q2", "Q3"), parts):
        if part is None or len(part) == 0:
            continue
        st = part["LapStartTime"].dropna()
        en = part["Time"].dropna()
        if len(st) and len(en):
            out.append({"name": name, "start": round(_secs(st.min()) - start_s, 1),
                        "end": round(_secs(en.max()) - start_s, 1)})
    return out


def _circuit_info(session):
    try:
        return session.get_circuit_info()
    except Exception:
        return None


def _lap_rows(df: pd.DataFrame) -> list:
    rows = []
    for _, r in df.sort_values("LapNumber").iterrows():
        def ms(v):
            s = _secs(v)
            return None if math.isnan(s) else int(round(s * 1000))
        st, en = r["start_t"], r["end_t"]
        rows.append({
            "lap": int(r["LapNumber"]),
            "start_t": None if pd.isna(st) else round(float(st), 2),
            "end_t": None if pd.isna(en) else round(float(en), 2),
            "time_ms": ms(r["LapTime"]),
            "s1_ms": ms(r["Sector1Time"]), "s2_ms": ms(r["Sector2Time"]), "s3_ms": ms(r["Sector3Time"]),
            "compound": str(r["Compound"]) if pd.notna(r["Compound"]) else None,
            "tyre_life": int(r["TyreLife"]) if pd.notna(r["TyreLife"]) else None,
            "stint": int(r["Stint"]) if pd.notna(r["Stint"]) else None,
            "pit_in": bool(pd.notna(r["PitInTime"])),
            "pit_out": bool(pd.notna(r["PitOutTime"])),
            "pos": int(r["Position"]) if pd.notna(r["Position"]) else None,
            "track_status": str(r["TrackStatus"]) if pd.notna(r["TrackStatus"]) else "",
            "pb": bool(r["IsPersonalBest"]) if pd.notna(r["IsPersonalBest"]) else False,
        })
    return rows


def _driver_samples(session, number, code, T, start_s, ref: ReferenceLap, lap_rows, rotation) -> dict:
    pos = session.pos_data.get(number)
    car = session.car_data.get(number)
    n = len(T)
    x = np.full(n, np.nan)
    y = np.full(n, np.nan)
    speed = np.zeros(n)
    if pos is not None and len(pos):
        p = pos[(pos["X"] != 0) | (pos["Y"] != 0)]
        pt = p["SessionTime"].dt.total_seconds().to_numpy() - start_s
        if len(pt) > 1:
            inside = (T >= pt[0]) & (T <= pt[-1])
            x[inside] = np.interp(T[inside], pt, p["X"].to_numpy(float))
            y[inside] = np.interp(T[inside], pt, p["Y"].to_numpy(float))
            # Hold the last known position outside the data range (parked car, grid).
            x[T < pt[0]] = p["X"].iloc[0]
            y[T < pt[0]] = p["Y"].iloc[0]
            x[T > pt[-1]] = p["X"].iloc[-1]
            y[T > pt[-1]] = p["Y"].iloc[-1]
    if car is not None and len(car):
        ct = car["SessionTime"].dt.total_seconds().to_numpy() - start_s
        speed = np.interp(T, ct, car["Speed"].to_numpy(float), left=0.0, right=0.0)

    # Lap number at each sample, from the official lap start times.
    starts = np.array([r["start_t"] if r["start_t"] is not None else np.nan for r in lap_rows])
    lapnums = np.array([r["lap"] for r in lap_rows])
    valid = ~np.isnan(starts)
    starts, lapnums = starts[valid], lapnums[valid]
    if len(starts):
        idx = np.searchsorted(starts, T, side="right") - 1
        lap_at = np.where(idx >= 0, lapnums[np.clip(idx, 0, len(lapnums) - 1)], 0)
        since_start = np.where(idx >= 0, T - starts[np.clip(idx, 0, len(starts) - 1)], np.inf)
        nxt = np.clip(idx + 1, 0, len(starts) - 1)
        to_next = np.where((idx + 1 < len(starts)) & (idx >= 0), starts[nxt] - T, np.inf)
    else:
        lap_at = np.zeros(n, dtype=int)
        since_start = np.full(n, np.inf)
        to_next = np.full(n, np.inf)

    # Along-track distance, then race distance. Near the line the projection and
    # the timing line can disagree by a few metres, so fold those back.
    have = ~np.isnan(x)
    proj = np.zeros(n)
    if have.any():
        proj[have] = ref.project(x[have], y[have])
    L = ref.length
    proj = np.where((since_start < 20) & (proj > L / 2), proj - L, proj)
    proj = np.where((to_next < 20) & (proj < L / 2), proj + L, proj)
    prog = (np.maximum(lap_at, 1) - 1) * L + proj
    prog[T < 0] = 0.0
    prog = median_filter(prog, size=5, mode="nearest")
    prog = np.maximum.accumulate(prog)

    # Pit lane flags from the official pit in/out timing.
    pit = np.zeros(n, dtype=np.int8)
    for i, r in enumerate(lap_rows):
        if r["pit_in"] and r["end_t"] is not None:
            out_row = next((q for q in lap_rows[i + 1:] if q["pit_out"]), None)
            pit_in_t = r["end_t"] - 25.0  # pit entry happens late in the in-lap
            pit_out_t = (out_row["start_t"] + 12.0) if out_row and out_row["start_t"] is not None else r["end_t"]
            pit[(T >= pit_in_t) & (T <= pit_out_t)] = 1

    rx, ry = _rotate(np.nan_to_num(x), np.nan_to_num(y), rotation)
    return {
        "x": np.round(rx).astype(int).tolist(),
        "y": np.round(ry).astype(int).tolist(),
        "speed": np.round(speed).astype(int).tolist(),
        "lap": lap_at.astype(int).tolist(),
        "pit": pit.tolist(),
        "_progress": prog,
    }


def _retirement_time(T, prog, speed, last_lap_end) -> Optional[float]:
    """First moment after the car's last completed lap when it stops for good."""
    start = 0 if last_lap_end is None else np.searchsorted(T, last_lap_end)
    hz = 1.0 / (T[1] - T[0])
    need = int(RETIRE_STALL_S * hz)
    moving = (np.diff(prog, prepend=prog[0]) > 0.5) & (np.asarray(speed) > 5)
    still = 0
    for i in range(start, len(T)):
        still = 0 if moving[i] else still + 1
        if still >= need:
            return float(T[i - need + 1])
    return float(last_lap_end) if last_lap_end is not None else float(T[-1])


def _classify(T, drivers, grid, classified, progress, finish_t, retire_t, L, laps_done=None):
    codes = list(drivers)
    rank = {c: i for i, c in enumerate(classified)}
    n = len(T)
    P = np.vstack([progress[c] for c in codes])              # (drivers, samples)
    pos = {c: np.zeros(n, dtype=int) for c in codes}
    gap = {c: [None] * n for c in codes}
    first_flag = min(finish_t.values()) if finish_t else math.inf

    # Precompute each car's time-at-progress curve for timing-loop gaps.
    def time_at(code, p):
        return np.interp(p, progress[code], T, left=np.nan, right=np.nan)

    order_cache = None
    for i, t in enumerate(T):
        if t < GRID_HOLD_S:
            order = sorted(codes, key=lambda c: grid.get(c, 99))
        else:
            retired = [c for c in codes if retire_t.get(c, math.inf) <= t]
            if t >= first_flag:
                done = sorted([c for c in codes if c in finish_t], key=lambda c: rank.get(c, 99))
            else:
                done = []
            out = set(retired) | set(done)
            running = sorted((c for c in codes if c not in out), key=lambda c: -P[codes.index(c), i])
            # Retired cars are ranked by distance covered, as in the official classification.
            retired.sort(key=lambda c: (-int(P[codes.index(c), i]), rank.get(c, 99), -retire_t[c]))
            order = done + running + retired
        for k, c in enumerate(order):
            pos[c][i] = k + 1
        order_cache = order

        # Gaps: timing-loop gap to the car in P1, in tenths of a second.
        if t >= GRID_HOLD_S:
            leader = order[0]
            last_g = 0
            for c in order[1:]:
                if retire_t.get(c, math.inf) <= t:
                    continue
                if c in finish_t and t >= finish_t[c] and leader in finish_t and laps_done:
                    # After the flag, show the official result: time behind the winner
                    # at the line, or laps down for lapped cars.
                    down = laps_done[leader] - laps_done[c]
                    g = -down if down >= 1 else int(round(max(finish_t[c] - finish_t[leader], 0.0) * 10))
                    if g >= 0:   # a time penalty can put a car behind one it beat on the road
                        g = last_g = max(g, last_g)
                    gap[c][i] = g
                    continue
                if c in finish_t and t >= finish_t[c]:
                    g = None
                else:
                    tl = float(time_at(leader, P[codes.index(c), i]))
                    g = None if math.isnan(tl) else t - tl
                laps_down = int((P[codes.index(leader), i] - P[codes.index(c), i]) // L)
                if g is None or math.isnan(g):
                    gap[c][i] = None
                elif laps_down >= 1 and not (c in finish_t and t >= finish_t[c]):
                    gap[c][i] = -laps_down          # negative = laps down
                else:
                    gap[c][i] = int(round(max(g, 0.0) * 10))
            gap[leader][i] = 0
    return pos, gap


def _track_status(session, start_s) -> list:
    ts = session.track_status
    out = []
    rows = list(ts.itertuples())
    for i, r in enumerate(rows):
        t = _secs(r.Time) - start_s
        end = _secs(rows[i + 1].Time) - start_s if i + 1 < len(rows) else None
        if end is not None and end < -PRE_START_S:
            continue
        out.append({"status": str(r.Status), "start": round(t, 1), "end": None if end is None else round(end, 1),
                    "message": str(r.Message)})
    return out


def _race_control(session, start_s) -> list:
    msgs = getattr(session, "race_control_messages", None)
    if msgs is None or len(msgs) == 0:
        return []
    t0 = session.t0_date
    out = []
    for _, m in msgs.iterrows():
        try:
            t = (m["Time"] - t0).total_seconds() - start_s
        except Exception:
            continue
        if t < -PRE_START_S:
            continue
        out.append({
            "t": round(t, 1), "category": str(m.get("Category", "")), "message": str(m.get("Message", "")),
            "flag": "" if pd.isna(m.get("Flag")) else str(m.get("Flag")),
            "driver": "" if pd.isna(m.get("RacingNumber")) else str(m.get("RacingNumber")),
            "lap": None if pd.isna(m.get("Lap")) else int(m.get("Lap")),
        })
    return out


def _weather(session, start_s) -> list:
    w = getattr(session, "weather_data", None)
    if w is None or len(w) == 0:
        return []
    out = []
    for _, r in w.iterrows():
        t = _secs(r["Time"]) - start_s
        if t < -PRE_START_S:
            continue
        out.append({"t": round(t), "air": round(float(r["AirTemp"]), 1), "track": round(float(r["TrackTemp"]), 1),
                    "humidity": round(float(r["Humidity"])), "rain": bool(r["Rainfall"]),
                    "wind": round(float(r["WindSpeed"]), 1)})
    return out
