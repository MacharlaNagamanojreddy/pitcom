"""Race pace, forecasts, corner comparison, and the maths behind the model."""
import copy

import numpy as np
import pytest
from fastapi.testclient import TestClient

from pitwall.analytics import backtest, pace
from pitwall.analytics.corners import corner_table
from pitwall.analytics.forecast import forecast, up_to
from pitwall.engine import strategy
from pitwall.server import app

client = TestClient(app)
TRUE = {"base": {"SOFT": 0.0, "MEDIUM": 0.5, "HARD": 0.9}, "deg": {"SOFT": 0.12, "MEDIUM": 0.08, "HARD": 0.05}, "fuel": -0.06}


def made_up_race(noise=0.0, laps=50, seed=0):
    """A race that follows the model exactly, so the right answers are known."""
    rng = np.random.default_rng(seed)
    out = {"meta": {"year": 2026, "round": 1, "event": "Test", "total_laps": laps, "race": True, "kind": "Race"}, "drivers": {}, "laps": {}, "track_status": []}
    plans = [("SOFT", 14, "HARD"), ("MEDIUM", 22, "HARD"), ("HARD", 28, "MEDIUM"), ("MEDIUM", 30, "SOFT")]
    for i in range(12):
        code, pace_s = f"D{i:02d}", 90 + i * 0.15
        a, stop, b = plans[i % 4]
        stop += i // 4
        t, rows = 0.0, []
        for lap in range(1, laps + 1):
            first = lap <= stop
            c, age = (a, lap) if first else (b, lap - stop)
            secs = pace_s + TRUE["base"][c] + TRUE["deg"][c] * age + TRUE["fuel"] * lap + rng.normal(0, noise)
            secs += 22 * (lap == stop)
            rows.append({"lap": lap, "start_t": t, "end_t": t + secs, "time_ms": round(secs * 1000), "compound": c, "tyre_life": age, "stint": 1 if first else 2,
                         "pit_in": lap == stop, "pit_out": lap == stop + 1, "pos": i + 1, "track_status": "1"})
            t += secs
        out["laps"][code] = rows
        out["drivers"][code] = {"last": code, "result": i + 1, "grid": i + 1, "status": "Finished"}
    out["finish_t"] = {c: r[-1]["end_t"] for c, r in out["laps"].items()}
    return out


# --------------------------------------------------------------------------- the model

def test_the_fit_recovers_the_truth():
    m = strategy.fit_model(made_up_race(noise=0.05))
    for c in strategy.DRY:
        assert m.compound_base[c] == pytest.approx(TRUE["base"][c], abs=0.12)
        assert m.compound_deg[c] == pytest.approx(TRUE["deg"][c], abs=0.012)
    assert m.fuel_per_lap == pytest.approx(TRUE["fuel"], abs=0.01)


def test_the_fit_shrugs_off_bad_laps():
    race = made_up_race(noise=0.05)
    rng = np.random.default_rng(3)
    for rows in race["laps"].values():
        for r in rows:
            if rng.random() < 0.08:
                r["time_ms"] += 2500          # stuck in traffic
    m = strategy.fit_model(race)
    assert m.compound_deg["MEDIUM"] == pytest.approx(TRUE["deg"]["MEDIUM"], abs=0.03)


# --------------------------------------------------------------------------- forecasts

def test_a_forecast_never_looks_ahead():
    """Changing the future must not change the prediction."""
    race = made_up_race(noise=0.1)
    before = {(f.driver, f.lap): f.predictions for f in forecast(race, 25)}
    later = copy.deepcopy(race)
    for rows in later["laps"].values():
        for r in rows:
            if r["lap"] > 25:
                r["time_ms"] += 400
    after = {(f.driver, f.lap): f.predictions for f in forecast(later, 25)}
    assert before and before.keys() == after.keys()
    for k, p in before.items():
        assert after[k] == p


def test_up_to_cuts_the_race_at_a_lap():
    assert max(r["lap"] for rows in up_to(made_up_race(), 20)["laps"].values() for r in rows) == 20


def test_the_model_beats_simple_guesses_after_a_stop():
    fs = [f for f in forecast(made_up_race(noise=0.1), 25) if f.after_stop]
    assert fs
    assert backtest.mae(fs, "model") < 0.5 * backtest.mae(fs, "average")


# --------------------------------------------------------------------------- the backtest

def test_backtest_keeps_tuning_and_test_seasons_apart():
    races = []
    for k, year in enumerate((2024, 2024, 2025, 2026)):
        r = made_up_race(noise=0.15, seed=k)
        r["meta"].update(year=year, round=k + 1)
        races.append(r)
    rep = backtest.run(races)
    assert rep["races"] == {"loaded": 4, "dry": 4, "tuned_on": 2, "tested_on": 2}
    assert {x["race"][:4] for x in rep["lap_times"]["by_race"]} == {"2025", "2026"}
    assert rep["lap_times"]["all"]["model"] < rep["lap_times"]["all"]["average"]
    g = rep["lap_times"]["gain_over_average"]
    assert g["low"] <= g["percent"] <= g["high"]


def test_best_laps_to_stop_is_the_true_optimum():
    race = made_up_race()
    ctx, m = strategy._Race(race), strategy.fit_model(race)
    lap = backtest.best_laps(ctx, m, "D00", ["SOFT", "HARD"], 50)[0]
    cost = {x: sum(strategy._sim_laps(ctx, m, "D00", {"start": "SOFT", "stops": [{"lap": x, "compound": "HARD"}]}, 50)) for x in range(5, 45)}
    assert lap == min(cost, key=cost.get)


def test_stored_accuracy_report():
    r = client.get("/api/model/accuracy")
    assert r.status_code == 200
    rep = r.json()
    assert rep["races"]["tested_on"] >= 30 and rep["seasons"]["tested_on"] == [2025, 2026] and rep["races"]["tuned_on"] >= 3
    assert 0 < rep["lap_times"]["all"]["model"] < rep["lap_times"]["all"]["average"]


# --------------------------------------------------------------------------- pace

def test_pace_ranking_recovers_the_order():
    race = made_up_race(noise=0.1)
    rank = pace.ranking(race, strategy.fit_model(race))
    assert [p.driver for p in rank] == sorted(race["laps"])
    assert rank[0].gap == 0 and rank[-1].gap == pytest.approx(11 * 0.15, abs=0.15)
    assert all(p.low <= p.gap <= p.high for p in rank)


def test_stint_slopes_are_tyre_wear_without_fuel():
    race = made_up_race(noise=0.02)
    for s in pace.stints(race, strategy.fit_model(race)):
        if s.slope is not None:
            assert s.slope == pytest.approx(TRUE["deg"][s.compound], abs=0.02)


def test_slope_range_covers_the_truth_about_95_percent_of_the_time():
    rng = np.random.default_rng(5)
    x = np.arange(12.0)
    hits = 0
    for _ in range(400):
        _, lo, hi = pace.slope_with_range(x, 0.1 * x + rng.normal(0, 0.3, 12))
        hits += lo <= 0.1 <= hi
    assert 0.91 <= hits / 400 <= 0.985


# --------------------------------------------------------------------------- corners

def test_corner_gains_add_up_to_the_lap_difference():
    grid = np.arange(0, 1000, 5.0)
    ta, tb = grid / 50, grid / 50 + np.where(grid > 300, 0.2, 0) + np.where(grid > 700, -0.05, 0)
    sp = 200 - 100 * np.exp(-((grid - 300) / 40) ** 2) - 80 * np.exp(-((grid - 700) / 40) ** 2)
    brake = ((grid > 220) & (grid < 290)).astype(float)
    rows = corner_table(grid, ta, tb, sp, sp - 4, brake, np.roll(brake, -4), [("1", 300.0), ("2", 700.0)])
    assert [r["name"] for r in rows] == ["1", "2"]
    assert sum(r["gain"] for r in rows) == pytest.approx(tb[-1] - ta[-1], abs=0.005)
    assert rows[0]["gain"] == pytest.approx(0.2, abs=0.01) and rows[1]["gain"] == pytest.approx(-0.05, abs=0.01)
    assert rows[0]["min_a"] == 100 and rows[0]["min_b"] == 96
    assert rows[0]["brake_a"] == 75 and rows[0]["brake_b"] == 95
    assert rows[1]["brake_a"] is None


# --------------------------------------------------------------------------- the report

def test_race_report():
    r = client.get("/api/sessions/2026-07-R/report").json()
    assert r["top"][:3] == ["HAM", "RUS", "NOR"] and sum(n for _, n in r["led"]) == 66
    assert r["moments"][-1]["kind"] == "finish" and r["pace"]["ranking"] and r["check"]["error"]["model"] > 0
    assert client.get("/api/sessions/2025-10-FP1/report").status_code == 400
    assert client.get("/api/sessions/nope/report").status_code == 404
