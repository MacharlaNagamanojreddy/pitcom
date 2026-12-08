"""Pitcom web server: JSON API + the built web app."""

from __future__ import annotations

import os
import traceback
from datetime import datetime
from typing import Optional

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from pitwall import config, store
from pitwall.ai.engineer import Engineer

app = FastAPI(title="Pitcom", version="1.0")
app.add_middleware(GZipMiddleware, minimum_size=1024)
_engineer: Optional[Engineer] = None


def engineer() -> Engineer:
    global _engineer
    if _engineer is None:
        _engineer = Engineer()
    return _engineer


def reset_engineer():
    global _engineer
    _engineer = None


def _require(slug: str) -> dict:
    try:
        store.parse_slug(slug)
    except ValueError:
        raise HTTPException(404, "Session not found")
    if not store.exists(slug):
        raise HTTPException(404, "Session not found")
    return store.get(slug)


# --------------------------------------------------------------------------- catalogue

@app.get("/api/status")
def status():
    return {**engineer().status(), "offline": config.offline(), "f1tv": _f1tv_status()["signed_in"], "version": config.VERSION}


# --------------------------------------------------------------------------- settings & accounts

def _f1tv_status() -> dict:
    try:
        from fastf1.internals import f1account
    except ImportError:
        return {"needed": False, "signed_in": True}
    tok = f1account.token_manager.get_stored()
    if not tok or not tok.is_valid():
        return {"needed": True, "signed_in": False}
    return {"needed": True, "signed_in": True, "expires_at": tok.expires_at}


def _folder_mb(path: str) -> float:
    total = 0
    for root, _, files in os.walk(path):
        for f in files:
            try:
                total += os.path.getsize(os.path.join(root, f))
            except OSError:
                pass
    return round(total / 1e6, 1)


@app.get("/api/settings")
def get_settings():
    st = config.settings()
    key = st.get("anthropic_api_key") or ""
    return {
        "version": config.VERSION,
        "ai": engineer().status(),
        "api_key_hint": f"…{key[-4:]}" if key else None,
        "model": config.ai_model(),
        "f1tv": _f1tv_status(),
        "data_dir": config.data_dir(),
        "data_mb": _folder_mb(config.data_dir()),
        "cache_mb": _folder_mb(config.fastf1_cache_dir()),
        "sessions": len(store.library()),
    }


class AiBody(BaseModel):
    api_key: Optional[str] = Field(default=None, max_length=300)


def _check_key(key: str):
    """Reject a key the Claude API refuses, so the app never shows the engineer as on with a bad key."""
    try:
        import anthropic
    except ImportError:
        return
    try:
        anthropic.Anthropic(api_key=key, max_retries=0, timeout=15.0).models.retrieve(config.ai_model())
    except anthropic.AuthenticationError:
        raise HTTPException(400, "Claude rejected that key. Check you copied all of it.")
    except anthropic.PermissionDeniedError:
        raise HTTPException(400, "That key can't use Claude models. Check its workspace in the Claude Console.")
    except anthropic.NotFoundError:
        pass  # key works; the model id is just unknown to this endpoint
    except Exception:
        pass  # offline or a network hiccup: save it and let the first call decide


@app.post("/api/settings/ai")
def set_ai(body: AiBody):
    key = (body.api_key or "").strip() or None
    if key:
        _check_key(key)
    config.save_settings({"anthropic_api_key": key})
    reset_engineer()
    return get_settings()


class LoginBody(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=200)


@app.post("/api/f1tv/login")
def f1tv_login(body: LoginBody):
    """Sign in to the F1 account. The password is used once and never stored."""
    try:
        from fastf1.internals import f1account
        from fastf1.internals.f1account.login import login
    except ImportError:
        return _f1tv_status()
    try:
        tok = login(body.email.strip(), body.password)
    except Exception as e:  # F1AuthError and network failures
        raise HTTPException(401, str(e) or "Sign-in failed")
    f1account.token_manager.store(tok)
    return _f1tv_status()


@app.post("/api/f1tv/logout")
def f1tv_logout():
    try:
        from fastf1.internals import f1account
        f1account.clear_token()
    except ImportError:
        pass
    return _f1tv_status()


@app.delete("/api/sessions/{slug}")
def delete_session(slug: str):
    _require(slug)
    store.delete(slug)
    return {"ok": True}


@app.get("/api/media/{year}/{team}/{what}")
def media_file(year: int, team: str, what: str):
    from pitwall import media
    path = media.picture(year, team, what)
    if not path:
        raise HTTPException(404, "No picture")
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "public, max-age=604800"})


@app.get("/api/home")
def home():
    from pitwall import season
    return season.home()


@app.get("/api/standings/{year}")
def standings(year: int):
    from pitwall import season
    if not 2018 <= year <= datetime.now().year + 1:
        raise HTTPException(404, "Pitcom covers seasons from 2018")
    st = season.standings(year)
    if st is None:
        raise HTTPException(502, season.last_error(f"standings3-{year}.json") or f"Couldn't load the {year} standings.")
    return {"year": year, **st}


@app.get("/api/library")
def library():
    return {"sessions": store.library()}


@app.get("/api/seasons/{year}")
def season(year: int):
    from pitwall import season
    if not 2018 <= year <= datetime.now().year + 1:
        raise HTTPException(404, "Pitcom covers seasons from 2018")
    events = season.calendar(year)
    if events is None:
        raise HTTPException(502, season.last_error(f"calendar-{year}.json") or f"Couldn't load the {year} calendar.")
    won = season.winners(year)
    events = [{**ev, "winner": won.get(str(ev["round"]))} for ev in season.with_circuits(events)]
    ready = {m["slug"] for m in store.library()}
    for ev in events:
        for s in ev["sessions"]:
            s["slug"] = store.make_slug(year, ev["round"], s["code"])
            s["ready"] = s["slug"] in ready
    return {"year": year, "events": events}


@app.post("/api/sessions/{slug}/prepare")
def prepare(slug: str):
    try:
        store.parse_slug(slug)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return store.start_build(slug)


@app.get("/api/sessions/{slug}/job")
def job(slug: str):
    return store.job(slug)


@app.get("/api/sessions/{slug}")
def session_data(slug: str):
    _require(slug)
    return Response(store.raw_bytes(slug), media_type="application/json")


@app.get("/api/sessions/{slug}/moments")
def session_moments(slug: str):
    from pitwall.engine.moments import moments
    return {"moments": moments(_require(slug))}


@app.get("/api/sessions/{slug}/report")
def session_report(slug: str):
    """Pace, strategy and model checks for a race."""
    from pitwall.analytics.report import race_report
    try:
        return race_report(_require(slug))
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/model/accuracy")
def model_accuracy():
    """How the strategy model did on races it hadn't seen."""
    from pitwall.analytics.report import accuracy
    report = accuracy()
    if report is None:
        raise HTTPException(404, "The model hasn't been tested yet")
    return report


# --------------------------------------------------------------------------- sharing

def _from_app(request: Request):
    # A web page can't send this header here without permission, so only Pitcom itself can save files.
    if request.headers.get("x-pitcom") != "1":
        raise HTTPException(403, "Only Pitcom can do that")


async def _body(request: Request, limit: int) -> bytes:
    _from_app(request)
    data = b""
    async for part in request.stream():
        data += part
        if len(data) > limit:
            raise HTTPException(413, "That file is too big")
    return data


async def _share(fn, *args):
    try:
        return await run_in_threadpool(fn, *args)
    except KeyError as e:
        raise HTTPException(409, str(e.args[0]))
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(500, f"Couldn't save to Downloads. {e}")


@app.post("/api/share/png")
async def share_png(request: Request, name: str = "Pitcom"):
    from pitwall import share
    return {"path": await _share(share.save_png, name, await _body(request, 30_000_000))}


@app.post("/api/share/copy")
async def share_copy(request: Request):
    from pitwall import share
    await _share(share.copy_png, await _body(request, 30_000_000))
    return {"ok": True}


@app.post("/api/share/clip")
async def clip_start(request: Request, name: str = "Pitcom clip", w: int = Query(1080, ge=64, le=1920), h: int = Query(1920, ge=64, le=1920), fps: int = Query(30, ge=10, le=60)):
    from pitwall import share
    _from_app(request)
    return {"id": await _share(share.clip_start, name, w, h, fps)}


@app.post("/api/share/clip/{cid}/frame")
async def clip_frame(cid: str, request: Request):
    from pitwall import share
    await _share(share.clip_frame, cid, await _body(request, 5_000_000))
    return {"ok": True}


@app.post("/api/share/clip/{cid}/finish")
async def clip_finish(cid: str, request: Request):
    from pitwall import share
    _from_app(request)
    return {"path": await _share(share.clip_finish, cid)}


@app.post("/api/share/clip/{cid}/cancel")
async def clip_cancel(cid: str, request: Request):
    from pitwall import share
    _from_app(request)
    await _share(share.clip_cancel, cid)
    return {"ok": True}


@app.post("/api/share/reveal")
async def share_reveal(request: Request, path: str):
    """Show a saved file in Finder."""
    import subprocess
    from pitwall import share
    _from_app(request)
    p = os.path.realpath(path)
    if os.path.dirname(p) != os.path.realpath(share.downloads()) or not os.path.isfile(p):
        raise HTTPException(404, "That file isn't there any more")
    subprocess.run(["/usr/bin/open", "-R", p], check=False)
    return {"ok": True}


# --------------------------------------------------------------------------- analysis

def _telemetry_error(e: Exception) -> HTTPException:
    traceback.print_exception(e)
    return HTTPException(502, "Couldn't load the car telemetry. Check your internet connection and your F1 TV sign-in in Settings.")


@app.get("/api/sessions/{slug}/telemetry/{code}")
def telemetry(slug: str, code: str, t_from: float, t_to: float):
    from pitwall.engine.ghost import car_telemetry
    data = _require(slug)
    if code not in data["drivers"] or t_to <= t_from or t_to - t_from > 600:
        raise HTTPException(400, "Bad driver or time window")
    try:
        s = store.fastf1_session(slug)
        return car_telemetry(s, data["drivers"][code]["number"], s.session_start_time.total_seconds(), t_from, t_to)
    except Exception as e:
        raise _telemetry_error(e)


@app.get("/api/sessions/{slug}/ghost")
def ghost(slug: str, a: str, b: str, lap_a: Optional[str] = None, lap_b: Optional[str] = None):
    from pitwall.engine.ghost import compare
    data = _require(slug)
    for c in (a, b):
        if c not in data["drivers"]:
            raise HTTPException(400, f"Unknown driver {c}")
    try:
        s = store.fastf1_session(slug)
    except Exception as e:
        raise _telemetry_error(e)
    rotation, corners = 0.0, []
    try:
        info = s.get_circuit_info()
        rotation = float(info.rotation)
        corners = [(f"{int(r['Number'])}{r['Letter'] or ''}", float(r["Distance"])) for _, r in info.corners.iterrows()]
    except Exception:
        pass
    try:
        return compare(s, a, b, lap_a, lap_b, rotation, corners)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise _telemetry_error(e)


COMPOUNDS = {"SOFT", "MEDIUM", "HARD"}


class Stop(BaseModel):
    lap: int = Field(ge=2)
    compound: str


class StrategyBody(BaseModel):
    start: str
    stops: list[Stop] = Field(max_length=6)


@app.get("/api/sessions/{slug}/strategy/{code}")
def strategy_info(slug: str, code: str):
    from pitwall.engine import strategy as S
    data = _require(slug)
    if not data["meta"]["race"]:
        raise HTTPException(400, "Strategy simulation is for races and sprints")
    if code not in data["drivers"]:
        raise HTTPException(400, f"Unknown driver {code}")
    try:
        model = S.fit_model(data)
        actual = S.actual_strategy(data, code)
        baseline = S.simulate(data, code, actual, model)
        return {"driver": code, "actual": actual, "model": model.to_dict(), "baseline": baseline,
                "best": S.optimise(data, code, model=model)}
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.post("/api/sessions/{slug}/strategy/{code}")
def strategy_sim(slug: str, code: str, body: StrategyBody):
    from pitwall.engine import strategy as S
    data = _require(slug)
    if code not in data["drivers"]:
        raise HTTPException(400, f"Unknown driver {code}")
    if not data["meta"]["race"]:
        raise HTTPException(400, "Strategy simulation is for races and sprints")
    total = max((r["lap"] for r in data["laps"].get(code, [])), default=0)
    stops = sorted(body.stops, key=lambda s: s.lap)
    if any(s.lap >= total for s in stops):
        raise HTTPException(400, f"Stops must be before lap {total}, the last lap {code} drove")
    if len({s.lap for s in stops}) != len(stops):
        raise HTTPException(400, "Two stops can't be on the same lap")
    for c in [body.start] + [s.compound for s in stops]:
        if c.upper() not in COMPOUNDS:
            raise HTTPException(400, f"{c} tyres aren't available here. Choose soft, medium or hard.")
    strat = {"start": body.start.upper(), "stops": [{"lap": s.lap, "compound": s.compound.upper()} for s in stops]}
    try:
        return S.simulate(data, code, strat)
    except ValueError as e:
        raise HTTPException(400, str(e))


class AskBody(BaseModel):
    t: float
    question: str = Field(min_length=1, max_length=500)
    focus: Optional[str] = None
    persona: str = "engineer"
    history: list[dict] = []


class RadioBody(BaseModel):
    t: float
    events: list[dict]
    focus: Optional[str] = None
    persona: str = "engineer"


@app.post("/api/sessions/{slug}/ask")
def ask(slug: str, body: AskBody):
    data = _require(slug)
    return engineer().ask(data, body.t, body.question, body.focus, body.persona, body.history)


@app.post("/api/sessions/{slug}/radio")
def radio(slug: str, body: RadioBody):
    data = _require(slug)
    if not engineer().available or not body.events:
        return {"text": None}
    return {"text": engineer().radio(data, body.t, body.events[:6], body.focus, body.persona)}


class CommentaryBody(BaseModel):
    lines: list[str] = Field(max_length=200)


@app.post("/api/sessions/{slug}/commentary")
def commentary(slug: str, body: CommentaryBody):
    """Commentary rewritten by Claude, kept on disk so each race is only written once."""
    import hashlib
    import json as _json
    data = _require(slug)
    lines = [x[:300] for x in body.lines]
    folder = os.path.join(config.home_dir(), "commentary-cache")
    key = hashlib.sha256(_json.dumps(lines).encode()).hexdigest()[:16]
    path = os.path.join(folder, f"{slug}-{key}.json")
    try:
        with open(path, encoding="utf-8") as f:
            return {"lines": _json.load(f)}
    except (OSError, ValueError):
        pass
    got = engineer().commentary(data, lines)
    if not got:
        return {"lines": []}
    os.makedirs(folder, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        _json.dump(got, f, ensure_ascii=False)
    return {"lines": got}


@app.get("/api/sessions/{slug}/story")
def story(slug: str):
    return engineer().story(_require(slug))


# --------------------------------------------------------------------------- web app

_static = config.static_dir()
if os.path.isdir(os.path.join(_static, "assets")):
    app.mount("/assets", StaticFiles(directory=os.path.join(_static, "assets")), name="assets")


@app.get("/{path:path}")
def spa(path: str):
    if path.startswith("api/"):
        raise HTTPException(404)
    root = os.path.realpath(_static)
    f = os.path.realpath(os.path.join(root, path))
    if path and f.startswith(root + os.sep) and os.path.isfile(f):
        return FileResponse(f)
    index = os.path.join(_static, "index.html")
    if os.path.exists(index):
        return FileResponse(index)
    return Response("Pitcom web app not built. Run: cd web && npm install && npm run build", media_type="text/plain")
