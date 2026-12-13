"""Team radio wording: only used when Claude answers line for line."""
import pytest
from fastapi.testclient import TestClient

from pitwall.ai.engineer import Engineer
from pitwall.server import app

client = TestClient(app)


def test_without_claude_the_app_uses_its_own_lines(race):
    assert client.post("/api/sessions/2026-07-R/radio/HAM", json={"lines": ["Box, box."]}).json() == {"lines": []}
    assert client.post("/api/sessions/2026-07-R/radio/ZZZ", json={"lines": ["Box, box."]}).status_code == 400
    assert client.post("/api/sessions/2020-99-R/radio/HAM", json={"lines": []}).status_code == 404


@pytest.mark.parametrize("reply, want", [('["A", "B"]', ["A", "B"]), ('["only one"]', None), ("sorry", None), ('["A", 2]', None), (None, None)])
def test_claude_must_match_line_for_line(race, monkeypatch, reply, want):
    e = Engineer()
    monkeypatch.setattr(e, "_call", lambda *a, **k: reply)
    assert e.radio_lines(race, "HAM", ["x", "y"]) == want
