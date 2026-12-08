import json
import os
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
os.environ.setdefault("PITWALL_OFFLINE", "1")
# Never let a test talk to Claude: force the offline engineer.
for k in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL"):
    os.environ.pop(k, None)

RACE = ROOT / "data" / "2026-07-R.json"


@pytest.fixture(scope="session")
def race():
    if not RACE.exists():
        pytest.skip("Run `pitwall prepare 2026 7 R` first to build the sample race")
    return json.loads(RACE.read_text())
