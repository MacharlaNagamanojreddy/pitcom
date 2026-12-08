"""Forecasting lap times part-way through a race, and the simple methods to beat.

A forecast is made at a cutoff lap, from laps up to and including it and nothing later.
The tyre a car will be on is taken as known, as it is for the team making the plan.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from pitwall.engine import strategy

RECENT = 4            # clean laps used for a driver's current form
FRESH = 0.6           # each lap back counts this much as the one after it


@dataclass(frozen=True)
class Forecast:
    driver: str
    lap: int
    horizon: int
    after_stop: bool
    actual: float
    predictions: dict[str, float]
    sd: float


def is_clean(row: dict) -> bool:
    """A lap at racing speed: green flag, no pit stop, dry tyres, not lap one."""
    return bool(row["time_ms"] and row["lap"] > 1 and not row["pit_in"] and not row["pit_out"]
                and not strategy._neutralised(row) and row["compound"] in strategy.DRY and row["tyre_life"] is not None)


def up_to(race: dict, lap: int) -> dict:
    """The race as it looked when everyone had completed `lap`."""
    return {**race, "laps": {c: [r for r in rows if r["lap"] <= lap] for c, rows in race["laps"].items()}}


def forecast(race: dict, cutoff: int, horizon: int = 15, form_weight: float = 0.0, drift: float = 0.0) -> list[Forecast]:
    """Predict every driver's clean laps in the `horizon` laps after `cutoff`.

    On new tyres the model does the work, nudged by `form_weight` towards the driver's form.
    On the same tyres recent laps are the best guide, so the forecast starts from them and
    adds only the `drift` share of the change in pace the model expects.
    """
    seen = up_to(race, cutoff)
    model = strategy.fit_model(seen)
    out: list[Forecast] = []
    for code, rows in race["laps"].items():
        if code not in model.driver_pace:
            continue
        past = [r for r in rows if r["lap"] <= cutoff and is_clean(r)]
        # Ignore laps lost to traffic or a mistake when judging form.
        if len(past) < 5:
            continue
        typical = float(np.median([r["time_ms"] for r in past[-8:]]))
        past = [r for r in past if r["time_ms"] < typical * 1.03]
        recent = past[-RECENT:]
        if len(recent) < 3 or cutoff - recent[-1]["lap"] > 3:
            continue
        now = recent[-1]
        times = [r["time_ms"] / 1000 for r in recent]
        off = np.array([t - model.predict(code, r["compound"], r["tyre_life"], r["lap"]) for t, r in zip(times, recent)])
        form = float(np.average(off, weights=FRESH ** np.arange(len(off))[::-1]))      # latest laps count most
        weights = FRESH ** np.arange(len(recent))[::-1]
        level = float(np.average(times, weights=weights))
        was = float(np.average(np.array(times) - off, weights=weights))       # the model's view of those laps
        stint = [r for r in past if r["stint"] == now["stint"]]
        slope = 0.0
        if len(stint) >= 5:
            slope = float(np.polyfit([r["lap"] for r in stint], [r["time_ms"] / 1000 for r in stint], 1)[0])
        for r in rows:
            h = r["lap"] - cutoff
            if h < 1 or h > horizon or not is_clean(r) or r["time_ms"] > typical * 1.05:
                continue
            base = model.predict(code, r["compound"], r["tyre_life"], r["lap"])
            mean3 = float(np.mean(times[-3:]))
            out.append(Forecast(code, r["lap"], h, r["stint"] != now["stint"], r["time_ms"] / 1000, {
                "model": base + form_weight * form if r["stint"] != now["stint"] else level + drift * (base - was),
                "model_without_form": base,
                "last_lap": times[-1],
                "average": mean3,
                "trend": mean3 + slope * (r["lap"] - recent[-2]["lap"]),
            }, model.residual_sd))
    return out
