"""
Pitcom command line.

    pitwall                      start the web app (http://localhost:8765)
    pitwall serve --port 9000
    pitwall prepare 2026 7 R     process a session ahead of time (R, S, Q, SQ, FP1-3)
    pitwall login                sign in to F1TV (needed for F1 timing data)
    pitwall app                  open in its own window
"""

from __future__ import annotations

import argparse
import sys
import threading
import webbrowser


def _serve(args):
    import uvicorn
    from pitwall import config
    if args.offline:
        import os
        os.environ["PITWALL_OFFLINE"] = "1"
    url = f"http://{args.host}:{args.port}"
    print(f"\n  🏁  Pitcom is running at {url}\n      Press Ctrl+C to stop.\n")
    if not args.no_browser:
        threading.Timer(1.2, lambda: webbrowser.open(url)).start()
    uvicorn.run("pitwall.server:app", host=args.host, port=args.port, log_level="warning")


def _prepare(args):
    from pitwall import store
    slug = store.make_slug(args.year, args.round, args.session.upper())
    print(f"Processing {slug}…")
    data = store.build(slug, hz=args.hz, offline=args.offline)
    m = data["meta"]
    print(f"Done: {m['year']} {m['event']} {m['kind']} ({len(data['events'])} events). Open it in the web app.")


def _login(_args):
    try:
        from fastf1.internals import f1account
    except ImportError:
        print("This FastF1 version doesn't need an F1TV sign-in.")
        return
    f1account.get_token(force_renew=True)
    print("Signed in to F1TV. You can load sessions now.")


def main(argv=None):
    p = argparse.ArgumentParser(prog="pitwall", description="Pitcom: F1 race replay and analysis")
    sub = p.add_subparsers(dest="cmd")
    s = sub.add_parser("serve", help="start the web app")
    for parser in (p, s):
        parser.add_argument("--host", default="127.0.0.1")
        parser.add_argument("--port", type=int, default=8765)
        parser.add_argument("--no-browser", action="store_true")
        parser.add_argument("--offline", action="store_true", help="only use the local FastF1 cache")
    pr = sub.add_parser("prepare", help="process a session ahead of time")
    pr.add_argument("year", type=int)
    pr.add_argument("round", type=int)
    pr.add_argument("session", nargs="?", default="R", help="R, S, Q, SQ, FP1, FP2 or FP3")
    pr.add_argument("--hz", type=float, default=2.0)
    pr.add_argument("--offline", action="store_true")
    sub.add_parser("login", help="sign in to F1TV for timing data")
    sub.add_parser("app", help="open Pitcom in its own window (needs pywebview)")
    args = p.parse_args(argv)
    if args.cmd == "prepare":
        _prepare(args)
    elif args.cmd == "login":
        _login(args)
    elif args.cmd == "app":
        from pitwall.desktop import main as app_main
        app_main()
    else:
        _serve(args)


if __name__ == "__main__":
    main(sys.argv[1:])
