"""Pitcom as a desktop app: the local server in a native window.

Run with `pitwall app` or `python -m pitwall.desktop`. The Mac build
(scripts/build_mac.sh) packages this as Pitcom.app.
"""

from __future__ import annotations

import os
import socket
import sys
import threading
import time
import urllib.request


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _start_server(port: int):
    import uvicorn
    from pitwall.server import app
    config = uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning", log_config=None)
    server = uvicorn.Server(config)
    threading.Thread(target=server.run, daemon=True).start()
    for _ in range(100):  # wait up to 10 s for it to answer
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/api/status", timeout=0.5)
            return server
        except Exception:
            time.sleep(0.1)
    return server


def _log_to_file():
    """A double-clicked app has no terminal: send output to a log file instead."""
    from pitwall import config
    if sys.stdout is not None and sys.stderr is not None and sys.stdout.isatty():
        return
    path = os.path.join(config.home_dir(), "pitcom.log")
    f = open(path, "a", buffering=1, encoding="utf-8")
    sys.stdout = sys.stderr = f


def main():
    os.environ.setdefault("PITWALL_APP", "1")
    from pitwall import config
    _import_old_library()
    os.makedirs(config.home_dir(), exist_ok=True)
    os.makedirs(config.data_dir(), exist_ok=True)
    _log_to_file()
    _seed_samples()
    port = _free_port()
    _start_server(port)
    url = f"http://127.0.0.1:{port}/"
    try:
        import webview
    except ImportError:
        import webbrowser
        webbrowser.open(url)
        print(f"Pitcom is running at {url}. Press Ctrl+C to stop.")
        try:
            while True:
                time.sleep(3600)
        except KeyboardInterrupt:
            return
    window = webview.create_window("Pitcom", url, width=1480, height=920, min_size=(1100, 700),
                          background_color="#0b0b0f", text_select=False)
    window.events.shown += lambda: _dark_title_bar(window)
    webview.start()


def _dark_title_bar(window):
    """Blend the Mac title bar into the app instead of leaving it white."""
    if sys.platform != "darwin":
        return
    try:
        from AppKit import NSAppearance, NSColor
        from PyObjCTools import AppHelper

        def style():
            w = window.native
            w.setAppearance_(NSAppearance.appearanceNamed_("NSAppearanceNameDarkAqua"))
            w.setTitlebarAppearsTransparent_(True)
            w.setBackgroundColor_(NSColor.colorWithSRGBRed_green_blue_alpha_(11 / 255, 11 / 255, 15 / 255, 1.0))
        AppHelper.callAfter(style)
    except Exception as e:
        print(f"Couldn't style the title bar: {e}")


def _import_old_library():
    """First run after the rename: copy sessions and settings over from "Pit Wall"."""
    import shutil
    import platformdirs
    from pitwall import config
    new = config.home_dir()
    old = platformdirs.user_data_dir("Pit Wall", appauthor=False)
    if os.environ.get("PITWALL_HOME") or os.path.exists(new) or not os.path.isdir(old):
        return
    tmp = new + ".importing"
    try:
        shutil.rmtree(tmp, ignore_errors=True)
        shutil.copytree(old, tmp, ignore=shutil.ignore_patterns("*.log", "*.tmp"))
        os.rename(tmp, new)
    except Exception:
        shutil.rmtree(tmp, ignore_errors=True)   # start fresh; the old folder is untouched


def _seed_samples():
    """Copy the bundled sample sessions into the user's library on first run."""
    import json
    import shutil
    from pitwall import config
    base = getattr(sys, "_MEIPASS", None)
    src = os.path.join(base, "samples") if base else None
    if not src or not os.path.isdir(src):
        return
    # Remember what was copied, so a sample you remove stays removed.
    marker = os.path.join(config.home_dir(), "samples.json")
    try:
        with open(marker) as f:
            seeded = set(json.load(f))
    except (OSError, ValueError):
        seeded = set()
    for name in os.listdir(src):
        dst = os.path.join(config.data_dir(), name)
        if name not in seeded and not os.path.exists(dst):
            shutil.copy2(os.path.join(src, name), dst)
        seeded.add(name)
    with open(marker, "w") as f:
        json.dump(sorted(seeded), f)


if __name__ == "__main__":
    main()
