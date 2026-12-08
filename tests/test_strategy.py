"""The strategy lab: tyre physics, sensible results and bad input."""
import math

import pytest
from fastapi.testclient import TestClient

from pitwall.ai.engineer import offline_answer, race_state
from pitwall.engine import strategy as S
from pitwall.server import app

client = TestClient(app)
URL = "/api/sessions/2026-07-R/strategy/"


@pytest.fixture(scope="module")
def model(race):
    return S.fit_model(race)


def test_tyre_physics(model):
    b, d = model.compound_base, model.compound_deg
    assert b["SOFT"] <= b["MEDIUM"] <= b["HARD"]
    assert d["SOFT"] >= d["MEDIUM"] >= d["HARD"] >= 0
    assert model.fuel_per_lap <= 0 and 15 <= model.pit_loss <= 40


def test_real_strategy_changes_nothing(race, model):
    for code in race["drivers"]:
        if not race["laps"].get(code):
            continue
        r = S.simulate(race, code, S.actual_strategy(race, code), model)
        assert r["delta_s"] == 0
        if "projected_position" in r:
            assert r["projected_position"] == r["actual_position"] == race["drivers"][code]["result"]
            assert r["ahead"] is None or r["ahead"]["gap_s"] <= 0
            assert r["behind"] is None or r["behind"]["gap_s"] >= 0


def test_every_number_is_finite(race, model):
    for code in race["finish_t"]:
        total = max(r["lap"] for r in race["laps"][code])
        for stops in ([], [total // 2], [total // 3, 2 * total // 3], [total // 4, total // 2, 3 * total // 4]):
            for c in S.DRY:
                r = S.simulate(race, code, {"start": c, "stops": [{"lap": x, "compound": "HARD"} for x in stops]}, model)
                assert all(math.isfinite(v) for v in r["cumulative_delta"])


def test_never_stopping_is_slow(race, model):
    assert S.simulate(race, "HAM", {"start": "SOFT", "stops": []}, model)["delta_s"] > 60


def test_an_extra_stop_costs_about_a_pit_stop(race, model):
    plan = S.actual_strategy(race, "HAM")
    extra = {**plan, "stops": sorted(plan["stops"] + [{"lap": 60, "compound": "SOFT"}], key=lambda s: s["lap"])}
    assert 5 < S.simulate(race, "HAM", extra, model)["delta_s"] < model.pit_loss + 5


def test_best_strategies_are_legal_and_match_the_simulator(race, model):
    best = S.optimise(race, "HAM", model=model)
    assert best and [b["delta_s"] for b in best] == sorted(b["delta_s"] for b in best)
    for b in best:
        r = S.simulate(race, "HAM", b["strategy"], model)
        assert r["legal"] and abs(r["delta_s"] - b["delta_s"]) < 0.02


@pytest.mark.parametrize("body,status", [
    ({"start": "WET", "stops": []}, 400), ({"start": "INTERMEDIATE", "stops": []}, 400),
    ({"start": "SOFT", "stops": [{"lap": 1, "compound": "HARD"}]}, 422),
    ({"start": "SOFT", "stops": [{"lap": 66, "compound": "HARD"}]}, 400),
    ({"start": "SOFT", "stops": [{"lap": 500, "compound": "HARD"}]}, 400),
    ({"start": "SOFT", "stops": [{"lap": k, "compound": "HARD"} for k in range(2, 12)]}, 422),
    ({"stops": []}, 422), ({"start": "SOFT", "stops": [{"lap": 30, "compound": "HARD"}]}, 200)])
def test_bad_input(body, status):
    assert client.post(URL + "HAM", json=body).status_code == status


def test_retired_car_only_runs_the_laps_it_drove(race):
    code = next(c for c in race["drivers"] if c not in race["finish_t"] and race["laps"].get(c))
    last = max(r["lap"] for r in race["laps"][code])
    r = client.get(URL + code).json()
    assert len(r["baseline"]["cumulative_delta"]) == last and r["best"] == []
    assert client.post(URL + code, json={"start": "HARD", "stops": [{"lap": last, "compound": "SOFT"}]}).status_code == 400


def test_engineer_without_claude(race):
    st = race_state(race, 2400)
    assert "tyres" not in offline_answer(st, "Who has retired?").lower()
    assert offline_answer(st, "Where is Verstappen?").startswith("VER is P")
    assert "lap" in offline_answer(st, "How many laps left?")
    assert "fastest lap" in offline_answer(st, "Who has the fastest lap?")
    assert "°" in offline_answer(st, "What is the weather?")


def test_seasons_outside_the_covered_years():
    assert client.get("/api/seasons/1900").status_code == 404
    assert client.get("/api/standings/1900").status_code == 404


def test_picture_route_rejects_odd_paths():
    for p in ("2026/..%2f/car", "1999/mercedes/car", "2026/mercedes/x.y"):
        assert client.get("/api/media/" + p).status_code == 404
