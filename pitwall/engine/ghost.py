"""
Ghost laps and car telemetry.

``compare`` lines up two laps by distance so you can race them against each
other: speed/throttle/brake traces, the running time delta, and which driver
owns each mini-sector. ``car_telemetry`` returns a time window of one car's
channels for the live telemetry panel in the replay.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

STEP_M = 5.0
MINI_SECTORS = 24


def _rot(x, y, deg):
    a = math.radians(deg)
    return x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)


def _pick_lap(session, code: str, lap):
    laps = session.laps.pick_drivers(code)
    if laps is None or len(laps) == 0:
        raise ValueError(f"No laps for {code}")
    if lap in (None, "", "fastest"):
        row = laps.pick_fastest()
        if row is None or (hasattr(row, "empty") and row.empty):
            raise ValueError(f"{code} has no timed lap")
        return row
    sel = laps[laps["LapNumber"] == int(lap)]
    if len(sel) == 0:
        raise ValueError(f"{code} has no lap {lap}")
    return sel.iloc[0]


def _lap_trace(lap, rotation):
    tel = lap.get_telemetry()
    tel = tel[(tel["X"] != 0) | (tel["Y"] != 0)].copy()
    if len(tel) < 2:
        raise ValueError("No telemetry for that lap. Try another one.")
    d = tel["Distance"].to_numpy(float)
    t = (tel["Time"].dt.total_seconds()).to_numpy(float)
    keep = np.concatenate([[True], np.diff(d) > 0])
    tel, d, t = tel[keep], d[keep], t[keep]
    return tel, d, t


def compare(session, a: str, b: str, lap_a=None, lap_b=None, rotation: float = 0.0, corners: list | None = None) -> dict:
    la, lb = _pick_lap(session, a, lap_a), _pick_lap(session, b, lap_b)
    ta, da, tma = _lap_trace(la, rotation)
    tb, db, tmb = _lap_trace(lb, rotation)
    # Both laps cover the same track; normalise their measured distances so the
    # delta at the line equals the real lap time difference.
    length = float((da[-1] + db[-1]) / 2)
    da = da * (length / da[-1])
    db = db * (length / db[-1])
    grid = np.arange(0.0, length, STEP_M)

    def ch(tel, d, name, kind=float):
        v = tel[name].to_numpy(dtype=float) if name in tel else np.zeros(len(d))
        return np.interp(grid, d, v)

    time_a = np.interp(grid, da, tma)
    time_b = np.interp(grid, db, tmb)
    xa, ya = _rot(ch(ta, da, "X"), ch(ta, da, "Y"), rotation)
    xb, yb = _rot(ch(tb, db, "X"), ch(tb, db, "Y"), rotation)

    seg_edges = np.linspace(0, len(grid) - 1, MINI_SECTORS + 1).astype(int)
    sectors = []
    for s, e in zip(seg_edges[:-1], seg_edges[1:]):
        dta = time_a[e] - time_a[s]
        dtb = time_b[e] - time_b[s]
        sectors.append({"from_m": round(float(grid[s])), "to_m": round(float(grid[e])),
                        "a_s": round(float(dta), 3), "b_s": round(float(dtb), 3),
                        "faster": a if dta < dtb else b})

    def info(code, lap):
        return {"driver": code, "lap": int(lap["LapNumber"]),
                "time_ms": int(round(lap["LapTime"].total_seconds() * 1000)) if pd.notna(lap["LapTime"]) else None,
                "compound": str(lap["Compound"]) if pd.notna(lap["Compound"]) else None,
                "tyre_life": int(lap["TyreLife"]) if pd.notna(lap["TyreLife"]) else None}

    def r(v, nd=1):
        return [round(float(x), nd) for x in np.nan_to_num(v)]

    from pitwall.analytics.corners import corner_table
    table = corner_table(grid, time_a, time_b, ch(ta, da, "Speed"), ch(tb, db, "Speed"), ch(ta, da, "Brake"), ch(tb, db, "Brake"), corners or [])
    return {
        "corners": table,
        "a": info(a, la), "b": info(b, lb), "step_m": STEP_M, "length_m": round(length, 1),
        "distance": r(grid, 0),
        "time_a": r(time_a, 3), "time_b": r(time_b, 3),
        "delta": r(time_b - time_a, 3),           # positive = b is behind
        "speed_a": r(ch(ta, da, "Speed"), 0), "speed_b": r(ch(tb, db, "Speed"), 0),
        "throttle_a": r(ch(ta, da, "Throttle"), 0), "throttle_b": r(ch(tb, db, "Throttle"), 0),
        "brake_a": r(ch(ta, da, "Brake"), 0), "brake_b": r(ch(tb, db, "Brake"), 0),
        "gear_a": r(ch(ta, da, "nGear"), 0), "gear_b": r(ch(tb, db, "nGear"), 0),
        "x_a": r(xa, 0), "y_a": r(ya, 0), "x_b": r(xb, 0), "y_b": r(yb, 0),
        "mini_sectors": sectors,
    }


def car_telemetry(session, number: str, start_s: float, t_from: float, t_to: float, hz: float = 4.0) -> dict:
    """One car's channels between two session-clock times (t = 0 at session start)."""
    car = session.car_data.get(str(number))
    if car is None or len(car) == 0:
        return {"t": []}
    ct = car["SessionTime"].dt.total_seconds().to_numpy() - start_s
    T = np.arange(t_from, t_to, 1.0 / hz)
    out = {"t": [round(float(x), 2) for x in T]}
    for key, col in (("speed", "Speed"), ("throttle", "Throttle"), ("rpm", "RPM"), ("gear", "nGear"),
                     ("drs", "DRS"), ("brake", "Brake")):
        v = car[col].to_numpy(dtype=float)
        if key in ("gear", "drs", "brake"):
            idx = np.clip(np.searchsorted(ct, T), 0, len(ct) - 1)
            vals = v[idx]
        else:
            vals = np.interp(T, ct, v, left=0, right=0)
        if key == "brake":
            vals = vals * 100.0
        if key == "drs":
            vals = (vals >= 10).astype(float)   # 10/12/14 = flap open
        out[key] = [int(round(x)) for x in np.nan_to_num(vals)]
    return out
