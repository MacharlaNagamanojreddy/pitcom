import pytest
from fastapi.testclient import TestClient

from pitwall.server import app

client = TestClient(app)
SLUG = "2026-07-R"


def test_status_is_offline_without_credentials():
    r = client.get("/api/status").json()
    assert r["ai"] is False and r["reason"]


def test_unknown_session_is_404():
    assert client.get("/api/sessions/1999-01-R").status_code == 404


def test_session_and_tools(race):
    lib = client.get("/api/library").json()["sessions"]
    assert any(s["slug"] == SLUG for s in lib)

    s = client.get(f"/api/sessions/{SLUG}")
    assert s.status_code == 200 and s.json()["meta"]["round"] == 7

    code = next(iter(race["finish_t"]))
    info = client.get(f"/api/sessions/{SLUG}/strategy/{code}").json()
    assert info["model"]["pit_loss_s"] > 10
    sim = client.post(f"/api/sessions/{SLUG}/strategy/{code}", json=info["actual"]).json()
    assert abs(sim["delta_s"]) < 1e-6

    ans = client.post(f"/api/sessions/{SLUG}/ask", json={"t": 1200, "question": "Who is leading?"}).json()
    assert ans["ai"] is False and ans["answer"]


def test_strategy_rejects_stop_after_last_lap(race):
    code = next(iter(race["finish_t"]))
    r = client.post(f"/api/sessions/{SLUG}/strategy/{code}", json={"start": "SOFT", "stops": [{"lap": 999, "compound": "HARD"}]})
    assert r.status_code == 400


def test_spa_is_served():
    r = client.get("/")
    if r.status_code == 404 or "not built" in r.text:
        pytest.skip("Front end not built")
    assert "<div id=\"root\"" in r.text


def test_static_files_cannot_escape_the_app_folder():
    r = client.get("/..%2F..%2Fpyproject.toml")
    assert "[project]" not in r.text
    r = client.get("/assets/../../server.py")
    assert "FastAPI" not in r.text


def test_strategy_rejects_bad_tyres_and_duplicate_laps(race):
    code = next(iter(race["finish_t"]))
    r = client.post(f"/api/sessions/2026-07-R/strategy/{code}", json={"start": "ZZZ", "stops": [{"lap": 20, "compound": "HARD"}]})
    assert r.status_code == 400
    r = client.post(f"/api/sessions/2026-07-R/strategy/{code}", json={"start": "SOFT", "stops": [{"lap": 20, "compound": "HARD"}, {"lap": 20, "compound": "MEDIUM"}]})
    assert r.status_code == 400
