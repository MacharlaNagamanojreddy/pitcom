"""Key moments, share cards and clips."""
import os

import pytest
from fastapi.testclient import TestClient

from pitwall import share
from pitwall.engine.moments import moments
from pitwall.server import app

client = TestClient(app)
H = {"X-Pitcom": "1"}
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 40


@pytest.fixture(autouse=True)
def downloads(tmp_path, monkeypatch):
    monkeypatch.setenv("PITCOM_DOWNLOADS", str(tmp_path))
    return tmp_path


def test_moments_tell_the_story_of_barcelona(race):
    ms = moments(race)
    titles = [m["title"] for m in ms]
    assert [m["t"] for m in ms] == sorted(m["t"] for m in ms)
    for want in ("Hamilton passes Leclerc for P4", "Hamilton leads as Antonelli pits", "Antonelli is out from P2",
                 "Hamilton wins the Barcelona Grand Prix"):
        assert want in titles
    assert titles.count("Virtual Safety Car") == 2 and "Safety Car" not in titles and "Red flag" not in titles


def test_overtakes_agree_with_the_official_lap_positions(race):
    laps = {c: {r["lap"]: r for r in rows} for c, rows in race["laps"].items()}
    found = [m for m in moments(race) if m["kind"] == "overtake"]
    assert len(found) > 10
    for m in found:
        a, b = m["drivers"]
        assert laps[a][m["lap"]]["pos"] < laps[b][m["lap"]]["pos"]
        assert laps[a][m["lap"] - 1]["pos"] > laps[b][m["lap"] - 1]["pos"]
        assert not laps[a][m["lap"]]["pit_in"] and not laps[b][m["lap"]]["pit_in"]


def test_retirements_and_stops_match_the_timing_data(race):
    ms = moments(race)
    end = race["meta"]["finish_t"]
    assert {m["drivers"][0] for m in ms if m["kind"] == "retire"} == {c for c, t in race["retire_t"].items() if t < end}
    stops = sum(1 for rows in race["laps"].values() for r, _ in zip(rows, rows[1:]) if r["pit_in"] and r["end_t"] and r["end_t"] < end)
    assert sum(m["kind"] == "pit" for m in ms) == stops


def test_every_session_kind_has_moments(race):
    assert client.get("/api/sessions/2025-10-FP1/moments").json()["moments"]


def test_only_pitcom_can_save_files(downloads):
    for path in ("png", "copy", "clip", "clip/x/frame", "clip/x/finish", "clip/x/cancel", "reveal?path=/etc/hosts"):
        assert client.post(f"/api/share/{path}", content=PNG).status_code == 403
    assert not os.listdir(downloads)


def test_saving_a_card_never_overwrites_or_escapes(downloads):
    p = [client.post("/api/share/png", params={"name": "../../evil/card"}, content=PNG, headers=H).json()["path"] for _ in range(2)]
    assert len(set(p)) == 2 and all(os.path.dirname(x) == str(downloads) for x in p)
    assert client.post("/api/share/png", content=b"<script>", headers=H).status_code == 400
    assert client.post("/api/share/reveal", params={"path": "/etc/hosts"}, headers=H).status_code == 404


def test_a_clip_from_start_to_finish(downloads):
    try:
        share._encoder()
    except OSError:
        pytest.skip("Video encoder not built")
    import io

    from PIL import Image
    cid = client.post("/api/share/clip", params={"name": "Test", "w": 320, "h": 568, "fps": 30}, headers=H).json()["id"]
    for k in range(30):
        buf = io.BytesIO()
        Image.new("RGB", (320, 568), (k * 8, 40, 90)).save(buf, "JPEG")
        assert client.post(f"/api/share/clip/{cid}/frame", content=buf.getvalue(), headers=H).status_code == 200
    assert client.post(f"/api/share/clip/{cid}/frame", content=b"nope", headers=H).status_code == 400
    path = client.post(f"/api/share/clip/{cid}/finish", headers=H).json()["path"]
    with open(path, "rb") as f:
        head = f.read(12)
    assert head[4:8] == b"ftyp" and os.listdir(downloads) == ["Test.mp4"]
    assert client.post(f"/api/share/clip/{cid}/finish", headers=H).status_code == 409


def test_cancelling_a_clip_leaves_nothing_behind(downloads):
    try:
        share._encoder()
    except OSError:
        pytest.skip("Video encoder not built")
    cid = client.post("/api/share/clip", params={"name": "Gone"}, headers=H).json()["id"]
    folder = os.path.dirname(share._clip["part"])
    assert client.post(f"/api/share/clip/{cid}/cancel", headers=H).status_code == 200
    assert not os.path.exists(folder) and not os.listdir(downloads) and share._clip is None


def test_commentary_without_claude_is_left_to_the_app():
    assert client.post("/api/sessions/2026-07-R/commentary", json={"lines": ["Hamilton pits."]}).json() == {"lines": []}
    assert client.post("/api/sessions/nope/commentary", json={"lines": []}).status_code == 404


def test_commentary_from_claude_must_match_line_for_line(race, monkeypatch):
    from pitwall.ai.engineer import Engineer
    e = Engineer()
    for reply, want in (('["A!", "B!"]', ["A!", "B!"]), ('["only one"]', None), ("sorry", None), ('["A", 2]', None), (None, None)):
        monkeypatch.setattr(e, "_call", lambda *a, _r=reply, **k: _r)
        assert e.commentary(race, ["a", "b"]) == want


def test_lead_changes_are_not_counted_on_lap_one(race):
    first = min(r["end_t"] for rows in race["laps"].values() for r in rows if r["lap"] == 1 and r["end_t"])
    assert all(m["t"] > first for m in moments(race) if m["kind"] == "lead")
