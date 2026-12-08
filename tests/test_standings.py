"""Standings: right for every finished season, and honest when they can't load."""
import json
from pathlib import Path

import pytest
import requests
from fastapi.testclient import TestClient

from pitwall import config, season
from pitwall.server import app

client = TestClient(app)
HERE = Path(__file__).parent
OFFICIAL = json.loads((HERE / "official_standings.json").read_text())     # copied from formula1.com
YEARS = sorted(OFFICIAL)


@pytest.mark.parametrize("year", YEARS)
def test_every_driver_matches_the_official_points(year):
    ours = client.get(f"/api/standings/{year}").json()["drivers"]
    assert [d["points"] for d in ours][:5] == [p for _, p in OFFICIAL[year]["drivers"]][:5]
    assert [d["code"] for d in ours][:5] == [c for c, _ in OFFICIAL[year]["drivers"]][:5]
    points = {d["code"]: d["points"] for d in ours}
    assert {c: points.get(c) for c, p in OFFICIAL[year]["drivers"] if p} == {c: p for c, p in OFFICIAL[year]["drivers"] if p}


@pytest.mark.parametrize("year", YEARS)
def test_every_team_matches_the_official_points(year):
    ours = client.get(f"/api/standings/{year}").json()["constructors"]
    assert [c["points"] for c in ours if c["points"]] == [p for _, p in OFFICIAL[year]["constructors"] if p]


@pytest.mark.parametrize("year", YEARS)
def test_cards_and_rows_are_one_ranking(year):
    """The page shows places 1-3 as cards and the rest as rows, from the same list."""
    st = client.get(f"/api/standings/{year}").json()
    for table in (st["drivers"], st["constructors"]):
        assert [r["pos"] for r in table] == list(range(1, len(table) + 1))
        assert [r["points"] for r in table] == sorted((r["points"] for r in table), reverse=True)
    assert sum(d["wins"] for d in st["drivers"]) == sum(c["wins"] for c in st["constructors"])
    assert all(d["podiums"] >= d["wins"] for d in st["drivers"])


def test_cards_show_points_exactly_as_rows_do():
    """The cards used to count up from zero, so for a second they disagreed with the rows."""
    cards = (HERE.parent / "web/src/components/HomeDash.tsx").read_text()
    assert "useCountUp" not in cards and "Math.round(pts)" not in cards


@pytest.fixture
def online(tmp_path, monkeypatch):
    monkeypatch.setenv("PITWALL_HOME", str(tmp_path))
    monkeypatch.setattr(config, "offline", lambda: False)
    monkeypatch.setattr(season, "RETRY_WAITS_S", (0, 0))
    season._errors.clear()


@pytest.mark.parametrize("error, says", [
    (Exception("Server response: 'Too Many Requests'"), "limiting"),
    (requests.exceptions.ReadTimeout(), "too long"),
    (requests.exceptions.ConnectionError(), "internet"),
    (ValueError("odd"), "error")])
def test_failure_says_what_failed(online, error, says):
    def fetch():
        raise error
    assert season._cached("x.json", 10, fetch) is None
    assert says in season.last_error("x.json")


def test_retries_then_keeps_the_last_good_copy(online):
    tries = []

    def flaky():
        tries.append(1)
        if len(tries) < 3:
            raise OSError
        return {"n": 1}

    def broken():
        raise OSError
    assert season._cached("y.json", 0, flaky) == {"n": 1} and len(tries) == 3
    assert season.last_error("y.json") is None
    assert season._cached("y.json", 0, broken) == {"n": 1}
