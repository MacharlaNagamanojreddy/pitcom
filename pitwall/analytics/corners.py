"""Where one lap beats another, corner by corner."""

from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np

NEAR_M = 70.0


@dataclass(frozen=True)
class Corner:
    name: str
    at_m: int
    gain: float                  # seconds a gains on b here (negative: loses)
    min_a: int                   # slowest speed, km/h
    min_b: int
    brake_a: int | None          # metres before the corner that braking starts
    brake_b: int | None


def _braking(grid: np.ndarray, brake: np.ndarray, start: float, apex: float) -> int | None:
    on = np.flatnonzero((grid >= start) & (grid <= apex + 10) & (brake > 0.5))
    if not len(on):
        return None
    # The last unbroken press before the corner.
    breaks = np.flatnonzero(np.diff(on) > 4)
    first = on[breaks[-1] + 1] if len(breaks) else on[0]
    d = int(round(apex - grid[first]))
    return d if d > 0 else None


def corner_table(grid, time_a, time_b, speed_a, speed_b, brake_a, brake_b, corners: list[tuple[str, float]]) -> list[dict]:
    """One row per corner. Each owns the track from halfway after the last corner to halfway before the next."""
    grid, time_a, time_b, speed_a, speed_b, brake_a, brake_b = (np.asarray(v, float) for v in (grid, time_a, time_b, speed_a, speed_b, brake_a, brake_b))
    cs = sorted((c for c in corners if 0 <= c[1] <= grid[-1]), key=lambda c: c[1])
    edges = [0.0, *((p[1] + q[1]) / 2 for p, q in zip(cs, cs[1:])), float(grid[-1])]
    out = []
    for (name, at), lo, hi in zip(cs, edges, edges[1:]):
        ta, tb = (np.interp([lo, hi], grid, t) for t in (time_a, time_b))
        near = (grid >= max(lo, at - NEAR_M)) & (grid <= min(hi, at + NEAR_M))
        if not near.any():
            continue
        out.append(asdict(Corner(name, int(round(at)), round(float((tb[1] - tb[0]) - (ta[1] - ta[0])), 3),
                                 int(round(speed_a[near].min())), int(round(speed_b[near].min())),
                                 _braking(grid, brake_a, lo, at), _braking(grid, brake_b, lo, at))))
    return out
