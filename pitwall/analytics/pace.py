"""Race pace: how quick each car really was, with fuel and tyres taken out.

Cars get faster as fuel burns off and slower as tyres wear, so raw lap times mislead.
The race's own lap-time model supplies both corrections.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np

from pitwall.analytics.forecast import is_clean
from pitwall.engine.strategy import LapModel

Z95 = 1.96
NEIGHBOURS = 3        # successive laps resemble each other: count them as a third as much evidence


@dataclass(frozen=True)
class DriverPace:
    driver: str
    gap: float            # seconds a lap to the quickest car
    low: float            # 95% range
    high: float
    laps: int


@dataclass(frozen=True)
class Stint:
    driver: str
    stint: int
    compound: str
    start: int
    end: int
    laps: int             # clean laps
    pace: float           # fuel-corrected average, seconds
    slope: float | None   # seconds lost per lap of tyre age, fuel taken out
    slope_low: float | None
    slope_high: float | None


def _clean(rows: list[dict]) -> list[dict]:
    good = [r for r in rows if is_clean(r)]
    if len(good) < 4:
        return []
    mid = float(np.median([r["time_ms"] for r in good]))
    return [r for r in good if r["time_ms"] < mid * 1.035]


def slope_with_range(x: np.ndarray, y: np.ndarray) -> tuple[float, float, float]:
    """Least-squares slope and its 95% range."""
    dx = x - x.mean()
    sxx = float(dx @ dx)
    b = float(dx @ (y - y.mean())) / sxx
    resid = y - y.mean() - b * dx
    se = float(np.sqrt((resid @ resid) / max(1, len(x) - 2) / sxx))
    # Student's t matters for short stints.
    from scipy.stats import t
    w = float(t.ppf(0.975, max(1, len(x) - 2))) * se
    return b, b - w, b + w


def ranking(race: dict, model: LapModel, min_laps: int = 12) -> list[DriverPace]:
    """Drivers from quickest to slowest, at equal fuel and tyres."""
    found = []
    for code, rows in race["laps"].items():
        good = _clean(rows)
        if len(good) < min_laps or code not in model.driver_pace:
            continue
        ref = model.driver_pace[code]
        resid = np.array([r["time_ms"] / 1000 - (model.predict(code, r["compound"], r["tyre_life"], r["lap"]) - ref) for r in good])
        se = float(np.std(resid, ddof=1)) / np.sqrt(max(1.0, len(resid) / NEIGHBOURS))
        found.append((code, float(np.median(resid)), Z95 * se, len(good)))
    if not found:
        return []
    best = min(p for _, p, _, _ in found)
    return [DriverPace(c, round(p - best, 3), round(float(p - best - w), 3), round(float(p - best + w), 3), n)
            for c, p, w, n in sorted(found, key=lambda x: x[1])]


def stints(race: dict, model: LapModel) -> list[Stint]:
    """Each stint's fuel-corrected pace and how fast the tyres were going off."""
    total = race["meta"]["total_laps"]
    out = []
    for code, rows in race["laps"].items():
        keep = {r["lap"] for r in _clean(rows)}
        groups: dict[int, list[dict]] = {}
        for r in rows:
            if r["stint"] is not None:
                groups.setdefault(r["stint"], []).append(r)
        for n, (_, all_rows) in enumerate(sorted(groups.items()), 1):
            good = [r for r in all_rows if r["lap"] in keep]
            if len(good) < 4:
                continue
            age = np.array([r["tyre_life"] for r in good], float)
            t = np.array([r["time_ms"] / 1000 - model.fuel_per_lap * (r["lap"] - total / 2) for r in good])
            s: tuple[float | None, float | None, float | None] = (None, None, None)
            if len(good) >= 6 and np.ptp(age) >= 4:
                s = tuple(round(v, 4) for v in slope_with_range(age, t))      # type: ignore[assignment]
            out.append(Stint(code, n, good[0]["compound"], all_rows[0]["lap"], all_rows[-1]["lap"], len(good),
                             round(float(np.mean(t)), 3), *s))
    return out


def to_dict(race: dict, model: LapModel) -> dict:
    return {"ranking": [asdict(p) for p in ranking(race, model)], "stints": [asdict(s) for s in stints(race, model)]}
