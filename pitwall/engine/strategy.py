"""
"What if" strategy simulator.

1. Fit a lap time model on the race's own clean dry laps:
       lap_time = driver pace + compound pace + compound wear x tyre age + fuel burn x lap
   One robust fit across the whole field, with tyre physics built in: a softer
   tyre is never slower when new or longer lasting, and wear never helps. Weak
   priors keep compounds that hardly ran from giving wild answers.
2. Measure the real pit lane time loss from the race's actual stops.
3. Re-run a driver's race with different stops. Laps under a Safety Car or VSC
   keep real times, a stop under them costs less, and a Safety Car or red flag
   closes up the field, so time won or lost before it mostly disappears.

The change is applied on top of the driver's real race, so modelling error
largely cancels out. Traffic and overtaking difficulty aren't modelled.
"""

from __future__ import annotations

import itertools
import math
from dataclasses import dataclass

import numpy as np

DRY = ("SOFT", "MEDIUM", "HARD")
NEUTRALISED = ("4", "5", "6", "7")
SC_PIT_FACTOR = 0.55        # a stop under SC/VSC costs roughly half
MIN_STINT = 5


@dataclass
class LapModel:
    driver_pace: dict
    compound_base: dict
    compound_deg: dict
    fuel_per_lap: float
    pit_loss: float
    residual_sd: float
    max_age: dict          # oldest tyre seen on each compound
    laps_seen: dict        # clean laps the fit had for each compound

    def predict(self, driver: str, compound: str, tyre_age: int, lap: int) -> float:
        # Past any age seen in the race the tyre falls off a cliff, rather than wearing in a straight line.
        over = max(0, tyre_age - self.max_age.get(compound, 30))
        return (self.driver_pace.get(driver, float(np.mean(list(self.driver_pace.values()))))
                + self.compound_base[compound] + self.compound_deg[compound] * tyre_age
                + min(0.012 * over * over, 6.0) + self.fuel_per_lap * lap)

    def to_dict(self) -> dict:
        return {
            "compound_base_s": {k: round(float(v), 3) for k, v in self.compound_base.items()},
            "deg_s_per_lap": {k: round(float(v), 4) for k, v in self.compound_deg.items()},
            "fuel_s_per_lap": round(float(self.fuel_per_lap), 4),
            "pit_loss_s": round(float(self.pit_loss), 2),
            "fit_error_s": round(float(self.residual_sd), 3),
            "laps_seen": {k: int(v) for k, v in self.laps_seen.items()},
        }


def _neutralised(row) -> bool:
    return any(ch in NEUTRALISED for ch in (row.get("track_status") or ""))


def _clean_laps(race):
    rows = []
    for code, laps in race["laps"].items():
        times = [r["time_ms"] for r in laps if r["time_ms"]]
        if not times:
            continue
        med = float(np.median(times))
        for r in laps:
            if (r["lap"] <= 1 or not r["time_ms"] or r["pit_in"] or r["pit_out"] or _neutralised(r)
                    or r["compound"] not in DRY or r["tyre_life"] is None or r["time_ms"] > med * 1.07):
                continue
            rows.append((code, r["compound"], r["tyre_life"], r["lap"], r["time_ms"] / 1000.0))
    return rows


def is_wet(race) -> bool:
    """True when intermediates or wets did a meaningful part of the race."""
    laps = [r["compound"] for ls in race["laps"].values() for r in ls if r["compound"]]
    return bool(laps) and sum(c in ("INTERMEDIATE", "WET") for c in laps) > 0.05 * len(laps)


def fit_model(race) -> LapModel:
    from scipy.optimize import lsq_linear
    if is_wet(race):
        raise ValueError("The strategy lab works for dry races. This one was run partly on wet-weather tyres.")
    rows = _clean_laps(race)
    if len(rows) < 30:
        raise ValueError("Not enough clean laps to fit a tyre model for this race.")
    drivers = sorted({r[0] for r in rows})
    nd = len(drivers)
    at = {d: i for i, d in enumerate(drivers)}
    # After the drivers: medium-over-soft and hard-over-medium pace steps, hard wear, then the
    # extra wear of medium over hard and soft over medium, then fuel. All but fuel are >= 0.
    X, y = np.zeros((len(rows), nd + 6)), np.zeros(len(rows))
    for i, (code, comp, age, lap, t) in enumerate(rows):
        X[i, at[code]] = 1.0
        X[i, nd] = comp != "SOFT"
        X[i, nd + 1] = comp == "HARD"
        X[i, nd + 2] = age
        X[i, nd + 3] = age if comp != "HARD" else 0.0
        X[i, nd + 4] = age if comp == "SOFT" else 0.0
        X[i, nd + 5] = lap
        y[i] = t
    prior = [(0.5, 0.4), (0.4, 0.4), (0.04, 0.06), (0.02, 0.03), (0.03, 0.03), (-0.055, 0.015)]   # mean, spread
    P = np.zeros((6, nd + 6))
    py = np.zeros(6)
    for k, (mean, sd) in enumerate(prior):
        P[k, nd + k], py[k] = 0.6 / sd, 0.6 / sd * mean
    lo = np.r_[np.full(nd, -np.inf), np.zeros(5), -0.15]
    hi = np.r_[np.full(nd, np.inf), np.full(5, 3.0), 0.0]
    w = np.ones(len(rows))
    for _ in range(6):      # down-weight laps lost to traffic and mistakes
        coef = lsq_linear(np.vstack([X * w[:, None], P]), np.r_[y * w, py], bounds=(lo, hi)).x
        resid = y - X @ coef
        sd = max(1.4826 * float(np.median(np.abs(resid - np.median(resid)))), 0.1)
        w = np.sqrt(np.minimum(1.0, 1.5 * sd / np.maximum(np.abs(resid), 1e-9)))
    m, h, wh, wm, ws, fuel = (float(v) for v in coef[nd:])
    base = {"SOFT": 0.0, "MEDIUM": m, "HARD": m + h}
    deg = {"SOFT": wh + wm + ws, "MEDIUM": wh + wm, "HARD": wh}
    seen = {c: sum(r[1] == c for r in rows) for c in DRY}
    typical = {"SOFT": 20, "MEDIUM": 28, "HARD": 36}
    ages = {c: max([r[2] for r in rows if r[1] == c] or [0]) for c in DRY}
    max_age = {c: max(ages[c], typical[c] if seen[c] < 15 else 0) for c in DRY}
    model = LapModel({d: float(coef[at[d]]) for d in drivers}, base, deg, fuel, 0.0, float(np.std(resid)), max_age, seen)
    model.pit_loss = _pit_loss(race, model)
    return model


def _dry(c):
    return c if c in DRY else "MEDIUM"


def _pit_loss(race, model) -> float:
    losses = []
    for code, laps in race["laps"].items():
        by_lap = {r["lap"]: r for r in laps}
        for r in laps:
            if not r["pit_in"] or _neutralised(r):
                continue
            out = by_lap.get(r["lap"] + 1)
            if not out or not out["pit_out"] or not r["time_ms"] or not out["time_ms"] or _neutralised(out):
                continue
            normal = (model.predict(code, _dry(r["compound"]), r["tyre_life"] or 10, r["lap"])
                      + model.predict(code, _dry(out["compound"]), 1, out["lap"]))
            losses.append(r["time_ms"] / 1000 + out["time_ms"] / 1000 - normal)
    if not losses:
        return 22.0
    return float(np.clip(np.median(losses), 15.0, 40.0))


def actual_strategy(race, code) -> dict:
    laps = race["laps"].get(code) or []
    start = _dry(next((r["compound"] for r in laps if r["compound"]), "MEDIUM"))
    stops = []
    for i, r in enumerate(laps[:-1]):
        nxt = laps[i + 1]
        # A tyre change under a red flag has no normal pit stop, only a new stint.
        if r["pit_in"] or (nxt["stint"] != r["stint"] and nxt["stint"] is not None and r["stint"] is not None):
            stops.append({"lap": r["lap"], "compound": _dry(nxt["compound"])})
    return {"start": start, "stops": stops}


class _Race:
    """What every re-run of one race shares: neutral lap times and how the field closed up."""

    def __init__(self, race):
        self.race = race
        self.neutral = {}
        by_lap = {}
        for ls in race["laps"].values():
            for r in ls:
                by_lap.setdefault(r["lap"], []).append(r)
        for lap, rs in by_lap.items():
            times = [r["time_ms"] / 1000 for r in rs if _neutralised(r) and r["time_ms"] and not r["pit_in"] and not r["pit_out"]]
            if len(times) >= 3:
                self.neutral[lap] = float(np.median(times))
        # Full Safety Car or red flag: runs of laps on which most of the field saw one.
        hot = sorted(l for l, rs in by_lap.items()
                     if sum(any(ch in "45" for ch in (r.get("track_status") or "")) for r in rs) > len(rs) / 2)
        self.bunch = []
        for l in hot:
            if self.bunch and l == self.bunch[-1][1] + 1:
                self.bunch[-1][1] = l
            else:
                self.bunch.append([l, l])
        self.bunch = [(a, b) for a, b in self.bunch if b > a]
        self.end_t = {c: {r["lap"]: r["end_t"] for r in ls if r["end_t"] is not None} for c, ls in race["laps"].items()}

    def carry(self, code, a, b, delta):
        """A time difference before the Safety Car, as it stands once the field has closed up."""
        me = self.end_t[code].get(a - 1)
        if me is None or abs(delta) < 1e-9:
            return delta
        stopped = {c for c, ls in self.race["laps"].items() for r in ls if a <= r["lap"] <= b and (r["pit_in"] or r["pit_out"])}
        pts = [(t[a - 1], t[b]) for c, t in self.end_t.items()
               if c not in stopped and a - 1 in t and b in t and abs(t[a - 1] - me) < 90]
        if len(pts) < 3:
            return 0.1 * delta
        x, y = np.array(pts).T
        x, y = x - x.mean(), y - y.mean()
        return delta * float(np.clip((x @ y) / max(x @ x, 1e-6), 0.0, 1.0))   # spread after / spread before


def _sim_laps(ctx, model, code, strategy, total_laps):
    """Per-lap times for a strategy. Real lap 1 and neutralised laps are kept."""
    real = {r["lap"]: r for r in ctx.race["laps"][code]}
    stops = {s["lap"]: s["compound"] for s in strategy["stops"]}
    compound, age = strategy["start"], 0
    first = real.get(1)
    if first and first.get("tyre_life") and first.get("compound") == compound:
        age = max(first["tyre_life"] - 1, 0)   # used tyres at the start
    times = []
    for lap in range(1, total_laps + 1):
        age += 1
        r = real.get(lap)
        neutral = r is not None and _neutralised(r)
        if lap == 1 and r and r["time_ms"]:
            t = r["time_ms"] / 1000
        elif neutral:
            own = r["time_ms"] / 1000 if r["time_ms"] and not r["pit_in"] and not r["pit_out"] else None
            t = own or ctx.neutral.get(lap) or model.predict(code, compound, age, lap)
        else:
            t = model.predict(code, compound, age, lap)
        if lap in stops:
            t += model.pit_loss * (SC_PIT_FACTOR if neutral else 1.0)
            compound, age = stops[lap], 0
        times.append(t)
    return times


def _cumulative(ctx, code, base, alt):
    """Running time difference lap by lap, squeezed whenever the field closes up."""
    diff = np.array(alt) - np.array(base)
    starts = {a: b for a, b in ctx.bunch}
    out, now = [], 0.0
    for i, v in enumerate(diff):
        if i + 1 in starts:
            now = ctx.carry(code, i + 1, starts[i + 1], now)
        now += float(v)
        out.append(now)
    return out


def _finish_times(race):
    """Each finisher's race time over the full distance, in the official order.

    Lapped cars get the laps they were short of, and time penalties (which move cars
    in the results but not on the road) are folded in, so times and places agree.
    """
    done = {c: max((r["lap"] for r in race["laps"][c]), default=0) for c in race["finish_t"]}
    most = max(done.values(), default=0)
    eq = {}
    for c, t in race["finish_t"].items():
        laps = [r["time_ms"] / 1000 for r in race["laps"][c] if r["time_ms"]]
        eq[c] = t + (most - done[c]) * (float(np.median(laps)) if laps else 90.0)
    prev = -math.inf
    for c in sorted(eq, key=lambda c: (race["drivers"][c]["result"] or 99, eq[c])):
        eq[c] = prev = max(eq[c], prev + 0.01)
    return eq


def simulate(race, code: str, strategy: dict, model: LapModel | None = None, ctx: _Race | None = None) -> dict:
    laps = race["laps"].get(code) or []
    if not laps:
        raise ValueError(f"{code} didn't complete a lap, so there's nothing to simulate.")
    model = model or fit_model(race)
    ctx = ctx or _Race(race)
    # Finishers run the laps they really completed; a retired car only up to where it stopped.
    total = max(r["lap"] for r in laps)
    actual = actual_strategy(race, code)
    base = _sim_laps(ctx, model, code, actual, total)
    alt = _sim_laps(ctx, model, code, strategy, total)
    cum = _cumulative(ctx, code, base, alt)
    delta = cum[-1]

    result = {"driver": code, "strategy": strategy, "baseline": actual, "laps": total,
              "delta_s": round(delta, 2), "cumulative_delta": [round(v, 2) for v in cum],
              "model": model.to_dict(), "legal": _legal(strategy, race["meta"].get("kind"))}
    if code in race["finish_t"]:
        eq = _finish_times(race)
        was = sorted(eq, key=eq.get).index(code) + 1
        me = eq[code] + delta
        eq[code] = me
        order = sorted(eq, key=eq.get)
        pos = order.index(code) + 1

        def near(i):
            return {"driver": order[i], "gap_s": round(eq[order[i]] - me, 2)} if 0 <= i < len(order) else None
        result.update({
            "actual_position": was,
            "projected_position": pos,
            "projected_order": order,
            "ahead": near(pos - 2),
            "behind": near(pos),
        })
    return result


def _legal(strategy, kind=None) -> bool:
    if kind == "Sprint":     # sprints have no compulsory stop
        return True
    return len({strategy["start"]} | {s["compound"] for s in strategy["stops"]}) >= 2


def optimise(race, code: str, max_stops: int = 3, top: int = 5, model: LapModel | None = None) -> list:
    """The quickest legal strategies for a driver, using compounds that really ran."""
    if code not in race["finish_t"]:
        return []
    model = model or fit_model(race)
    ctx = _Race(race)
    total = max(r["lap"] for r in race["laps"][code])
    comps = [c for c in DRY if model.laps_seen[c] >= 15]
    kind = race["meta"].get("kind")
    sprint = kind == "Sprint"
    # Time of every lap for each compound and stint start, as running totals, so a whole
    # strategy is a handful of lookups.
    stint = {}
    for c in comps:
        for a in range(0, total):
            lap_t = _sim_laps_from(ctx, model, code, c, a, total)
            stint[c, a] = np.concatenate([[0.0], np.cumsum(lap_t)])
    real = {r["lap"]: r for r in race["laps"][code]}
    cost = {l: model.pit_loss * (SC_PIT_FACTOR if l in real and _neutralised(real[l]) else 1.0) for l in range(1, total + 1)}
    found = []
    for n in range(0 if sprint else 1, min(max_stops, 1 if sprint else max_stops) + 1):
        grid = range(MIN_STINT, total - MIN_STINT + 1, 1 if n == 1 else 2 if n == 2 else 4)
        for cs in itertools.product(comps, repeat=n + 1):
            if not sprint and len(set(cs)) < 2:
                continue
            best = None
            for ls in itertools.combinations(grid, n):
                if any(b - a < MIN_STINT for a, b in zip(ls, ls[1:])):
                    continue
                edges = (0, *ls, total)
                t = sum(stint[c, a][b - a] for c, a, b in zip(cs, edges, edges[1:])) + sum(cost[l] for l in ls)
                if best is None or t < best[0]:
                    best = (t, ls)
            if best:
                found.append((best[0], {"start": cs[0], "stops": [{"lap": l, "compound": c} for l, c in zip(best[1], cs[1:])]}))
    found.sort(key=lambda x: x[0])
    base = _sim_laps(ctx, model, code, actual_strategy(race, code), total)
    out = [{"strategy": s, "delta_s": round(_cumulative(ctx, code, base, _sim_laps(ctx, model, code, s, total))[-1], 2)} for _, s in found[:25]]
    out.sort(key=lambda o: o["delta_s"])
    return out[:top]


def _sim_laps_from(ctx, model, code, compound, start, total):
    """Lap times from lap start+1 to the end on one set of tyres."""
    race_laps = {r["lap"]: r for r in ctx.race["laps"][code]}
    age0 = 0
    if start == 0:
        first = race_laps.get(1)
        if first and first.get("tyre_life") and first.get("compound") == compound:
            age0 = max(first["tyre_life"] - 1, 0)
    out = []
    for lap in range(start + 1, total + 1):
        r = race_laps.get(lap)
        if lap == 1 and r and r["time_ms"]:
            out.append(r["time_ms"] / 1000)
        elif r is not None and _neutralised(r):
            own = r["time_ms"] / 1000 if r["time_ms"] and not r["pit_in"] and not r["pit_out"] else None
            out.append(own or ctx.neutral.get(lap) or model.predict(code, compound, age0 + lap - start, lap))
        else:
            out.append(model.predict(code, compound, age0 + lap - start, lap))
    return out
