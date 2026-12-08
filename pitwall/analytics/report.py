"""Everything for a race's report page."""

from __future__ import annotations

import json
import os

import numpy as np

from pitwall.analytics import pace
from pitwall.analytics.forecast import forecast
from pitwall.engine import strategy
from pitwall.engine.moments import moments


def accuracy() -> dict | None:
    """The stored results of testing the model on past races (see backtest.py)."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "accuracy.json")
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def gaps(race: dict, codes: list[str]) -> dict:
    """Seconds behind the race leader at the end of each lap."""
    lead: dict[int, float] = {}
    for rows in race["laps"].values():
        for r in rows:
            if r["end_t"] is not None:
                lead[r["lap"]] = min(lead.get(r["lap"], 1e12), r["end_t"])
    return {c: [[r["lap"], round(r["end_t"] - lead[r["lap"]], 2)] for r in race["laps"].get(c, []) if r["end_t"] is not None] for c in codes}


def race_report(race: dict) -> dict:
    if not race["meta"].get("race"):
        raise ValueError("Reports are for races and sprints.")
    D = race["drivers"]
    order = sorted((c for c in D if D[c].get("result")), key=lambda c: D[c]["result"])
    top = [c for c in order if c in race["finish_t"]][:6]
    ms = moments(race)
    out: dict = {"top": top, "gaps": gaps(race, top), "moments": sorted(sorted(ms, key=lambda m: -m["score"])[:14], key=lambda m: m["t"]),
                 "climbed": _climbed(race), "pace": None, "model": None, "strategies": [], "check": None, "note": None}
    led: dict[str, int] = {}
    for rows_by_lap in _lap_leaders(race):
        led[rows_by_lap] = led.get(rows_by_lap, 0) + 1
    out["led"] = sorted(led.items(), key=lambda x: -x[1])
    try:
        model = strategy.fit_model(race)
    except ValueError as e:
        out["note"] = str(e)
        return out
    out["pace"] = pace.to_dict(race, model)
    out["model"] = model.to_dict()
    for c in top[:5]:
        best = strategy.optimise(race, c, top=1, model=model)
        out["strategies"].append({"driver": c, "actual": strategy.actual_strategy(race, c), "best": best[0] if best else None})
    out["check"] = model_check(race)
    return out


def _lap_leaders(race: dict) -> list[str]:
    first: dict[int, tuple[float, str]] = {}
    for c, rows in race["laps"].items():
        for r in rows:
            if r["end_t"] is not None and (r["lap"] not in first or r["end_t"] < first[r["lap"]][0]):
                first[r["lap"]] = (r["end_t"], c)
    return [first[k][1] for k in sorted(first)]


def _climbed(race: dict) -> dict | None:
    """Whoever finished furthest ahead of where they started."""
    best = max(((d["grid"] - d["result"], c) for c, d in race["drivers"].items()
                if d.get("grid") and d.get("result") and c in race["finish_t"]), default=None)
    return {"driver": best[1], "places": best[0], "grid": race["drivers"][best[1]]["grid"], "result": race["drivers"][best[1]]["result"]} if best and best[0] > 0 else None


def model_check(race: dict) -> dict | None:
    """The model's forecast from half distance in this race, against what happened."""
    half = race["meta"]["total_laps"] // 2
    try:
        fs = forecast(race, half)
    except ValueError:
        return None
    if len(fs) < 20:
        return None
    err = {m: round(float(np.mean([abs(f.predictions[m] - f.actual) for f in fs])), 3) for m in ("model", "average", "last_lap")}
    who = max({f.driver for f in fs if (race["drivers"][f.driver].get("result") or 99) <= 3} or {fs[0].driver},
              key=lambda c: sum(f.driver == c for f in fs))
    return {"from_lap": half, "laps": len(fs), "error": err, "driver": who,
            "example": [{"lap": f.lap, "actual": round(f.actual, 3), "model": round(f.predictions["model"], 3),
                         "average": round(f.predictions["average"], 3)} for f in fs if f.driver == who]}
