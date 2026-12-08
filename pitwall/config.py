"""Paths and settings, overridable with environment variables.

When Pitcom runs as the Mac app (or with PITWALL_APP=1) everything lives in
~/Library/Application Support/Pitcom; from a source checkout it lives next
to the code.
"""

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VERSION = "1.3.0"


def app_mode() -> bool:
    return bool(getattr(sys, "frozen", False)) or os.environ.get("PITWALL_APP") == "1"


def home_dir() -> str:
    """Root folder for data, cache and settings."""
    if os.environ.get("PITWALL_HOME"):
        return os.environ["PITWALL_HOME"]
    if app_mode():
        import platformdirs
        return platformdirs.user_data_dir("Pitcom", appauthor=False)
    return ROOT


def data_dir() -> str:
    """Where processed sessions (JSON) are stored."""
    return os.environ.get("PITWALL_DATA_DIR", os.path.join(home_dir(), "data"))


def fastf1_cache_dir() -> str:
    return os.environ.get("PITWALL_FASTF1_CACHE", os.path.join(home_dir(), ".fastf1-cache"))


def offline() -> bool:
    return os.environ.get("PITWALL_OFFLINE", "").lower() in ("1", "true", "yes")


def static_dir() -> str:
    base = getattr(sys, "_MEIPASS", None)
    if base:
        return os.path.join(base, "pitwall", "static")
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


def ai_model() -> str:
    return os.environ.get("PITWALL_MODEL") or settings().get("model") or "claude-opus-5-5"


# --------------------------------------------------------------------------- settings file

def _settings_path() -> str:
    return os.path.join(home_dir(), "settings.json")


def settings() -> dict:
    try:
        with open(_settings_path()) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_settings(values: dict) -> dict:
    s = settings()
    for k, v in values.items():
        if v is None:
            s.pop(k, None)
        else:
            s[k] = v
    os.makedirs(home_dir(), exist_ok=True)
    tmp = _settings_path() + ".tmp"
    with open(tmp, "w") as f:
        json.dump(s, f)
    os.chmod(tmp, 0o600)          # holds the user's API key
    os.replace(tmp, _settings_path())
    return s
