"""Checks on a real processed race (2026 Barcelona GP)."""
import numpy as np

from pitwall.ai.engineer import offline_answer, race_state
from pitwall.engine import strategy as S


def test_meta(race):
    m = race["meta"]
    assert m["race"] and m["total_laps"] > 50
    assert len(race["drivers"]) >= 20
    assert len(race["track"]["x"]) == len(race["track"]["y"]) > 100


def test_final_classification_matches_official_result(race):
    last = race["meta"]["n"] - 1
    finishers = [c for c, d in race["drivers"].items() if str(d["classified"]).isdigit()]
    for c in finishers:
        assert race["samples"][c]["pos"][last] == race["drivers"][c]["result"], c


def test_start_uses_grid_order(race):
    m = race["meta"]
    i = int(round((1.0 - m["t0"]) * m["hz"]))  # one second after lights out
    for c, d in race["drivers"].items():
        if d["grid"]:
            assert abs(race["samples"][c]["pos"][i] - d["grid"]) <= 1, c


def test_positions_are_a_permutation_every_frame(race):
    n = len(race["drivers"])
    pos = np.array([race["samples"][c]["pos"] for c in race["drivers"]])
    for i in range(0, pos.shape[1], 97):
        assert sorted(pos[:, i]) == list(range(1, n + 1))


def test_events(race):
    kinds = {e["kind"] for e in race["events"]}
    assert {"pit", "overtake", "finish"} <= kinds
    times = [e["t"] for e in race["events"]]
    assert times == sorted(times)


def test_actual_strategy_simulates_to_zero(race):
    winner = min(race["drivers"], key=lambda c: race["drivers"][c]["result"] or 99)
    res = S.simulate(race, winner, S.actual_strategy(race, winner))
    assert abs(res["delta_s"]) < 1e-6
    assert res["projected_position"] == 1


def test_one_compound_strategy_is_illegal(race):
    code = next(iter(race["finish_t"]))
    res = S.simulate(race, code, {"start": "HARD", "stops": [{"lap": 30, "compound": "HARD"}]})
    assert res["legal"] is False


def test_optimiser_returns_legal_sorted_plans(race):
    code = next(iter(race["finish_t"]))
    best = S.optimise(race, code)
    assert best
    assert all(S._legal(b["strategy"]) for b in best)
    assert [b["delta_s"] for b in best] == sorted(b["delta_s"] for b in best)


def test_offline_engineer_answers_from_data(race):
    state = race_state(race, race["meta"]["t0"] + 1800, None)
    ans = offline_answer(state, "Who is leading?")
    assert ans and isinstance(ans, str)


def test_final_gaps_match_the_official_result(race):
    """After the flag the tower shows time behind the winner, or laps down."""
    winner = min(race["finish_t"], key=lambda c: race["drivers"][c]["result"])
    for code, t in race["finish_t"].items():
        gap = race["samples"][code]["gap"][-1]
        status = race["drivers"][code]["status"]
        if code == winner:
            assert gap == 0
        elif status == "Finished":
            assert gap == round((t - race["finish_t"][winner]) * 10)
        else:  # lapped
            assert gap < 0
