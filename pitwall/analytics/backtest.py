"""How good is the model? Tested on races it could not have seen.

    python -m pitwall.analytics.backtest LAPS_DIR report.json

1. Lap-time forecasts: at 30%, 50% and 70% of each race, predict the next 15 laps.
   Two settings (how far to trust a driver's form, and the model's expected drift)
   are chosen on 2024, then frozen. The numbers reported are for 2025 and 2026.
2. Pit stops: given the tyres a team used, when would the model have stopped?
"""

from __future__ import annotations

import glob
import json
import os
import sys

import numpy as np

from pitwall.analytics.forecast import Forecast, forecast
from pitwall.engine import strategy

CUTOFFS = (0.3, 0.5, 0.7)
TUNE, TEST = (2024,), (2025, 2026)
METHODS = ("model", "model_without_form", "last_lap", "average", "trend")
WEIGHTS = DRIFTS = (0.0, 0.25, 0.5, 0.75, 1.0)
HIT_LAPS = 3


def load(folder: str) -> list[dict]:
    races = []
    for path in sorted(glob.glob(os.path.join(folder, "20*.json"))):
        with open(path, encoding="utf-8") as f:
            races.append(json.load(f))
    return races


def mae(fs: list[Forecast], method: str) -> float:
    return float(np.mean([abs(f.predictions[method] - f.actual) for f in fs])) if fs else float("nan")


def race_forecasts(race: dict, weight: float, drift: float) -> list[Forecast]:
    out: list[Forecast] = []
    for share in CUTOFFS:
        try:
            out += forecast(race, round(race["meta"]["total_laps"] * share), form_weight=weight, drift=drift)
        except ValueError:          # not enough clean laps yet
            pass
    return out


def bootstrap_gain(per_race: dict[str, list[Forecast]], a: str, b: str, n: int = 2000, seed: int = 1) -> dict:
    """Error saved by method `a` over `b`, with a 95% range from resampling whole races."""
    rng = np.random.default_rng(seed)
    sums = np.array([[sum(abs(f.predictions[m] - f.actual) for f in fs) for m in (a, b)] + [len(fs)] for fs in per_race.values() if fs])
    pick = rng.integers(0, len(sums), (n, len(sums)))
    tot = sums[pick].sum(axis=1)
    gain = 1 - tot[:, 0] / tot[:, 1]
    whole = sums.sum(axis=0)
    return {"percent": round(100 * (1 - whole[0] / whole[1]), 1), "low": round(100 * float(np.percentile(gain, 2.5)), 1),
            "high": round(100 * float(np.percentile(gain, 97.5)), 1)}


# --------------------------------------------------------------------------- pit stops

def finish_times(race: dict) -> dict:
    total = race["meta"]["total_laps"]
    return {c: rows[-1]["end_t"] for c, rows in race["laps"].items()
            if rows and rows[-1]["end_t"] is not None and rows[-1]["lap"] >= total * 0.9 and race["drivers"].get(c, {}).get("result")}


def pit_checks(race: dict) -> list[dict]:
    """For the top ten, the model's best laps to stop on against the laps they really stopped on."""
    race = {**race, "finish_t": finish_times(race)}
    try:
        model = strategy.fit_model(race)
    except ValueError:
        return []
    ctx = strategy._Race(race)
    out = []
    for code in race["finish_t"]:
        if (race["drivers"][code]["result"] or 99) > 10:
            continue
        rows = {r["lap"]: r for r in race["laps"][code]}
        real = strategy.actual_strategy(race, code)
        stops = real["stops"]
        # Only stops the team chose freely: none under a Safety Car or red flag, none in the opening laps.
        if not 1 <= len(stops) <= 2 or any(strategy._neutralised(rows[s["lap"]]) or s["lap"] < 6 for s in stops):
            continue
        comps = [real["start"], *(s["compound"] for s in stops)]
        total = max(rows)
        best = best_laps(ctx, model, code, comps, total)
        if best is None:
            continue
        for s, lap in zip(stops, best):
            out.append({"driver": code, "actual": s["lap"], "model": lap, "stops": len(stops)})
    return out


def best_laps(ctx, model, code: str, comps: list[str], total: int) -> list[int] | None:
    """The quickest laps to stop on, for a fixed order of tyres."""
    lo = strategy.MIN_STINT

    def cost(laps):
        return float(np.sum(strategy._sim_laps(ctx, model, code, {"start": comps[0], "stops": [
            {"lap": x, "compound": c} for x, c in zip(laps, comps[1:])]}, total)))
    if len(comps) == 2:
        options: list[tuple[int, ...]] = [(a,) for a in range(lo, total - lo)]
    else:
        coarse = [(a, b) for a in range(lo, total - 2 * lo, 3) for b in range(a + lo, total - lo, 3)]
        if not coarse:
            return None
        a0, b0 = min(coarse, key=cost)
        options = [(a, b) for a in range(max(lo, a0 - 2), a0 + 3) for b in range(b0 - 2, min(total - lo, b0 + 3)) if b - a >= lo]
    return list(min(options, key=cost)) if options else None


# --------------------------------------------------------------------------- report

def run(races: list[dict]) -> dict:
    dry = [r for r in races if not strategy.is_wet(r)]
    tune = [r for r in dry if r["meta"]["year"] in TUNE]
    test = [r for r in dry if r["meta"]["year"] in TEST]
    # The two settings touch different laps, so each can be chosen on its own.
    def score(weight, drift, after):
        return mae([f for r in tune for f in race_forecasts(r, weight, drift) if f.after_stop == after], "model")
    by_weight = {w: score(w, 0.5, True) for w in WEIGHTS}
    by_drift = {d: score(0.5, d, False) for d in DRIFTS}
    weight = min(by_weight, key=lambda w: by_weight[w]) if tune else 0.0
    drift = min(by_drift, key=lambda d: by_drift[d]) if tune else 0.0

    per_race = {f"{r['meta']['year']}-{r['meta']['round']:02d}": race_forecasts(r, weight, drift) for r in test}
    names = {f"{r['meta']['year']}-{r['meta']['round']:02d}": r["meta"]["event"] for r in test}
    per_race = {k: v for k, v in per_race.items() if v}
    every = [f for fs in per_race.values() for f in fs]
    same, after = [f for f in every if not f.after_stop], [f for f in every if f.after_stop]
    # How wide an 80% range has to be, measured on the tuning races.
    ratios = [abs(f.predictions["model"] - f.actual) / f.sd for r in tune for f in race_forecasts(r, weight, drift)]
    width = float(np.percentile(ratios, 80)) if ratios else 1.2816
    inside = [abs(f.predictions["model"] - f.actual) <= width * f.sd for f in every]

    pits = [{"race": f"{r['meta']['year']}-{r['meta']['round']:02d}", **p} for r in test for p in pit_checks(r)]
    first = [p for i, p in enumerate(pits) if i == 0 or (pits[i - 1]["race"], pits[i - 1]["driver"]) != (p["race"], p["driver"])]
    miss = np.array([abs(p["model"] - p["actual"]) for p in pits]) if pits else np.array([0.0])

    def table(fs):
        return {"laps": len(fs), **{m: round(mae(fs, m), 3) if fs else None for m in METHODS}}
    return {
        "races": {"loaded": len(races), "dry": len(dry), "tuned_on": len(tune), "tested_on": len(per_race)},
        "seasons": {"tuned_on": list(TUNE), "tested_on": sorted({r["meta"]["year"] for r in test})},
        "form_weight": weight, "drift": drift, "interval_width": round(width, 3),
        "tuning": {"form_weight": {str(w): round(v, 4) for w, v in by_weight.items() if np.isfinite(v)},
                   "drift": {str(w): round(v, 4) for w, v in by_drift.items() if np.isfinite(v)}},
        "lap_times": {
            "all": table(every), "same_tyres": table(same), "after_stop": table(after),
            "by_horizon": [{"horizon": h, **table([f for f in every if f.horizon == h])} for h in range(1, 16)],
            "gain_over_average": bootstrap_gain(per_race, "model", "average"),
            "gain_over_trend": bootstrap_gain(per_race, "model", "trend"),
            "gain_over_last_lap": bootstrap_gain(per_race, "model", "last_lap"),
            "interval_80_covers": round(100 * float(np.mean(inside)), 1),
            "by_race": sorted(({"race": k, "event": names[k], **table(v)} for k, v in per_race.items()), key=lambda x: x["model"]),
        },
        "pit_stops": {
            "stops": len(pits), "cars": len(first), "mean_miss_laps": round(float(miss.mean()), 1), "median_miss_laps": round(float(np.median(miss)), 1),
            "within_3": round(100 * float(np.mean(miss <= HIT_LAPS)), 1), "within_5": round(100 * float(np.mean(miss <= 5)), 1),
            "bias_laps": round(float(np.mean([p["model"] - p["actual"] for p in pits])) if pits else 0.0, 1),
            "points": [{"actual": p["actual"], "model": p["model"], "race": p["race"], "driver": p["driver"]} for p in pits],
        },
    }


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    report = run(load(argv[0]))
    with open(argv[1], "w", encoding="utf-8") as f:
        json.dump(report, f, indent=1, allow_nan=False)
    print(json.dumps({k: v for k, v in report["lap_times"].items() if k not in ("by_race", "by_horizon")}, indent=1))
    print({k: v for k, v in report["pit_stops"].items() if k != "points"}, report["races"], report["form_weight"], report["drift"], report["tuning"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
