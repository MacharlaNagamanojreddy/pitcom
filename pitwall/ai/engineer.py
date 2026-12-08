"""
The AI Race Engineer, powered by Claude.

Everything the model sees is built server-side from the session file for the
moment the user is watching (``race_state``), so the browser only sends a time,
an optional driver to focus on, and the question.

Without Claude credentials every feature still answers, from the data alone.
Credentials: ``ant auth login`` once, or ``ANTHROPIC_API_KEY``.
Model: Claude Opus 5.5 by default, override with ``PITWALL_MODEL``.
"""

from __future__ import annotations

import json
import os
import re
import threading
import unicodedata
from bisect import bisect_right
from typing import Optional

from pitwall import config

PERSONAS = {
    "engineer": ("You are the race engineer on an F1 pit wall, talking on team radio. Calm, terse, tactical: "
                 "gaps, tyres, threats and what to do next. Radio style where it fits ('Copy.', 'Gap is 1.2.')."),
    "commentator": ("You are an energetic F1 TV commentator. Vivid and fun, but strictly accurate to the data."),
    "analyst": ("You are an F1 strategy analyst. Explain the why: tyre offsets, undercut and overcut windows, "
                "Safety Car timing. Plain, precise language."),
}
RULES = ("Use only the data provided. Never invent incidents, penalties or radio quotes. "
         "Gaps are timing gaps in seconds. Refer to drivers by three-letter code. Plain text, no markdown.")
COMPOUND_SHORT = {"SOFT": "S", "MEDIUM": "M", "HARD": "H", "INTERMEDIATE": "I", "WET": "W"}


def _has_credentials() -> bool:
    keys = ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_PROFILE", "ANTHROPIC_FEDERATION_RULE_ID")
    if any(os.environ.get(k) for k in keys):
        return True
    cfg = os.environ.get("XDG_CONFIG_HOME") or os.path.join(os.path.expanduser("~"), ".config")
    return os.path.isdir(os.path.join(cfg, "anthropic"))


# --------------------------------------------------------------------------- state

def sample_index(data: dict, t: float) -> int:
    m = data["meta"]
    return int(max(0, min(m["n"] - 1, round((t - m["t0"]) * m["hz"]))))


def lap_row_at(rows: list, t: float) -> Optional[dict]:
    starts = [r["start_t"] if r["start_t"] is not None else -1e9 for r in rows]
    i = bisect_right(starts, t) - 1
    return rows[i] if 0 <= i < len(rows) else (rows[0] if rows else None)


def _fastest(data: dict, t: float) -> Optional[dict]:
    best = min(((r["time_ms"], c, r["lap"]) for c, ls in data["laps"].items() for r in ls
                if r["time_ms"] and r["end_t"] is not None and r["end_t"] <= t), default=None)
    if not best:
        return None
    ms = best[0]
    return {"driver": best[1], "lap": best[2], "time": f"{ms // 60000}:{ms % 60000 / 1000:06.3f}"}


def race_state(data: dict, t: float, focus: Optional[str] = None, n_events: int = 12) -> dict:
    """Compact JSON-friendly picture of the session at time t."""
    i = sample_index(data, t)
    m = data["meta"]
    race = m.get("race", True)
    rows = []
    for code, s in data["samples"].items():
        lr = lap_row_at(data["laps"][code], t) or {}
        g = s["gap"][i]
        if race:
            gap = "LEADER" if s["pos"][i] == 1 else (None if g is None else (f"+{-g} LAP" if g < 0 else round(g / 10, 1)))
        else:
            gap = None if g is None else round(g / 1000, 3)
        stops = sum(1 for r in data["laps"][code] if r["pit_in"] and r["end_t"] is not None and r["end_t"] <= t)
        status = ("OUT" if data["retire_t"].get(code, 1e9) <= t else
                  "FINISHED" if data["finish_t"].get(code, 1e9) <= t else
                  "PIT" if s["pit"][i] else "")
        rows.append({"pos": s["pos"][i], "driver": code, "team": data["drivers"][code]["team"],
                     "last": unicodedata.normalize("NFKD", data["drivers"][code]["last"]).encode("ascii", "ignore").decode().upper(),
                     "gap": gap, "tyre": lr.get("compound"), "tyre_age": lr.get("tyre_life"),
                     "stops": stops, "status": status})
    rows.sort(key=lambda r: r["pos"])
    if race:
        for k in range(1, len(rows)):
            a, b = rows[k - 1]["gap"], rows[k]["gap"]
            rows[k]["interval"] = round(b - (0 if a == "LEADER" else a), 1) \
                if isinstance(b, float) and (a == "LEADER" or isinstance(a, float)) else None
    status = "GREEN"
    for st in data["track_status"]:
        if st["start"] <= t and (st["end"] is None or t < st["end"]):
            status = {"1": "GREEN", "2": "YELLOW", "4": "SAFETY CAR", "5": "RED FLAG", "6": "VSC",
                      "7": "VSC ENDING"}.get(st["status"], st["status"])
    leader_lap = next((data["samples"][r["driver"]]["lap"][i] for r in rows[:1]), None)
    events = [e for e in data["events"] if e["t"] <= t]
    if focus:
        mine = [e for e in events if focus in e["drivers"]][-5:]
        events = sorted({id(e): e for e in events[-n_events:] + mine}.values(), key=lambda e: e["t"])
    return {
        "weather": next((w for w in reversed(data.get("weather") or []) if w["t"] <= t), None),
        "fastest": _fastest(data, t),
        "session": f"{m['year']} {m['event']} {m['kind']}",
        "lap": leader_lap, "total_laps": m["total_laps"] if race else None,
        "elapsed_s": round(t), "track_status": status, "focus_driver": focus,
        "order": rows, "recent_events": [f"[lap {e['lap']}] {e['text']}" if e.get("lap") else e["text"]
                                         for e in events[-n_events:]],
    }


# --------------------------------------------------------------------------- offline answers

def offline_answer(state: dict, question: str) -> str:
    q = question.upper()
    rows = state["order"]
    words = set(re.findall(r"[A-Z]+", unicodedata.normalize("NFKD", q).encode("ascii", "ignore").decode()))
    for r in rows:
        if r["driver"] in words or r.get("last") in words:          # whole words only: "strategy" isn't a question about STR
            gap = r["gap"]
            where = "leading" if gap in ("LEADER", 0) else "with no time yet" if gap is None else (f"{gap} behind the leader" if isinstance(gap, str)
                                                            else f"{gap}s behind the leader")
            tyre = f" on {r['tyre'].lower()}s ({r['tyre_age']} laps old)" if r.get("tyre") else ""
            return f"{r['driver']} is P{r['pos']}, {where}{tyre}, {r['stops']} stop(s) so far."
    race = state.get("total_laps") is not None
    if words & {"RETIRED", "RETIREMENTS", "OUT", "DNF"}:
        out = [r["driver"] for r in rows if r["status"] == "OUT"]
        return "Out of the race: " + ", ".join(out) + "." if out else "Nobody has retired so far."
    if words & {"RAIN", "RAINING", "WEATHER", "TEMPERATURE", "WET", "DRY"} and state.get("weather"):
        w = state["weather"]
        return f"{'It is raining' if w.get('rain') else 'It is dry'}. Air {w.get('air')}°, track {w.get('track')}°, wind {w.get('wind')} m/s."
    if words & {"FASTEST", "QUICKEST"} and state.get("fastest"):
        f = state["fastest"]
        return f"{f['driver']} has the fastest lap: {f['time']} on lap {f['lap']}."
    if race and "LAPS" in words and words & {"LEFT", "REMAINING", "GO"}:
        left = max(0, state["total_laps"] - (state["lap"] or 0))
        return f"{left} {'lap' if left == 1 else 'laps'} left after this one." if left else "This is the last lap."
    if words & {"FLAG", "STATUS", "SAFETY"}:
        return f"Track status: {state['track_status'].lower()}."
    if "BATTLE" in q or "CLOSE" in q:
        close = [(r["interval"], rows[k], r) for k, r in enumerate(rows[1:])
                 if r.get("interval") is not None and not r["status"] and not rows[k]["status"]]
        if close:
            gap, ahead, behind = min(close, key=lambda c: c[0])
            return f"{behind['driver']} is {gap}s behind {ahead['driver']} for P{ahead['pos']}."
    if any(w in q for w in ("TYRE", "TIRE")) and any(w in q for w in ("BEST", "FRESH", "NEW", "SOFTEST")):
        running = [r for r in rows if not r["status"] and r.get("tyre_age") is not None]
        if "SOFTEST" in q:
            soft = [r["driver"] for r in running if r.get("tyre") == "SOFT"]
            return "On softs: " + ", ".join(soft) + "." if soft else "Nobody is on softs right now."
        fresh = sorted(running, key=lambda r: r["tyre_age"])[:3]
        if fresh:
            return "Freshest tyres: " + ", ".join(f"{r['driver']} ({(r.get('tyre') or '?').lower()}, {r['tyre_age']} laps)" for r in fresh) + "."
    if words & {"PIT", "PITS", "STOP", "STOPS", "TYRE", "TYRES", "TIRE", "TIRES", "BOX", "STRATEGY"}:
        running = [r for r in rows if not r["status"] and r.get("tyre_age")]
        old = sorted(running, key=lambda r: -(r["tyre_age"] or 0))[:3]
        if old:
            return "Oldest tyres out there: " + ", ".join(f"{r['driver']} ({r['tyre_age']} laps)" for r in old) + \
                ". Expect them to box first."
    if "WIN" in q or "LEAD" in q:
        return f"{rows[0]['driver']} leads on lap {state['lap']}." if race else f"{rows[0]['driver']} is fastest so far."
    top = ", ".join(f"P{r['pos']} {r['driver']}" for r in rows[:5])
    lap = f"Lap {state['lap']}/{state['total_laps']}. " if state.get("total_laps") else ""
    return f"{lap}{state['track_status'].title()}. Top 5: {top}."


# --------------------------------------------------------------------------- Claude

class Engineer:
    def __init__(self):
        self.model = config.ai_model()
        self.available = False
        self.reason = ""
        self._client = None
        self._lock = threading.Lock()
        try:
            import anthropic
        except ImportError:
            self.reason = "Install the 'anthropic' package to enable Claude."
            return
        key = config.settings().get("anthropic_api_key")   # saved in the app's Settings
        if not key and not _has_credentials():
            self.reason = "Answered from the timing data. Add a Claude API key in Settings for full answers."
            return
        try:
            kwargs = {"api_key": key} if key else {}
            self._client = anthropic.Anthropic(max_retries=1, timeout=60.0, **kwargs)
            self.available = True
        except Exception as e:
            self.reason = f"Claude unavailable: {e}"

    def status(self) -> dict:
        return {"ai": self.available, "model": self.model if self.available else None, "reason": self.reason or None}

    def _system(self, persona: str, focus: Optional[str]) -> str:
        s = PERSONAS.get(persona, PERSONAS["engineer"]) + "\n" + RULES
        if focus:
            s += f"\nYou work for {focus}. Frame everything from their point of view."
        return s

    def _call(self, system: str, messages: list, max_tokens: int, effort: str = "low") -> Optional[str]:
        if not self.available:
            return None
        import anthropic
        try:
            resp = self._client.beta.messages.create(
                model=self.model, max_tokens=max_tokens, system=system, messages=messages,
                output_config={"effort": effort},
                betas=["server-side-fallback-2026-07-01"], fallbacks="default",
            )
        except anthropic.AuthenticationError:
            self.available = False
            self.reason = "Claude rejected the API key. Check it in Settings."
            return None
        except anthropic.RateLimitError:
            return None
        except anthropic.APIStatusError as e:
            self.reason = f"Claude API error {e.status_code}"
            return None
        except anthropic.APIConnectionError:
            self.reason = "Can't reach the Claude API."
            return None
        except Exception as e:   # never let the AI break the app: fall back to the data
            self.reason = f"Claude unavailable: {e}"
            return None
        if resp.stop_reason == "refusal":
            return None
        return "".join(b.text for b in resp.content if getattr(b, "type", "") == "text").strip() or None

    # -- features -------------------------------------------------------------

    def radio(self, data: dict, t: float, events: list, focus=None, persona="engineer") -> Optional[str]:
        state = race_state(data, t, focus, n_events=5)
        prompt = ("These events just happened. Give ONE radio call, at most 2 sentences and 40 words, "
                  "about the most important one, with a tactical angle if there is one.\n"
                  + json.dumps({"new_events": [e["text"] for e in events][:6], "race": state}, separators=(",", ":")))
        return self._call(self._system(persona, focus), [{"role": "user", "content": prompt}], 2000)

    def ask(self, data: dict, t: float, question: str, focus=None, persona="engineer", history=None) -> dict:
        state = race_state(data, t, focus)
        user = (f"Session state right now:\n{json.dumps(state, separators=(',', ':'))}\n\n"
                f"Question: {question}\nAnswer in at most 4 sentences.")
        msgs = [m for m in (history or [])[-6:] if m.get("role") in ("user", "assistant") and m.get("content")]
        text = self._call(self._system(persona, focus), msgs + [{"role": "user", "content": user}], 4000)
        if text is None:
            return {"answer": offline_answer(state, question), "ai": False, "note": self.reason or None}
        return {"answer": text, "ai": True}

    def commentary(self, data: dict, lines: list) -> Optional[list]:
        """The plain commentary lines, rewritten the way a TV commentator would say them."""
        out = []
        for k in range(0, len(lines), 40):
            part = lines[k:k + 40]
            prompt = ("Rewrite each line as a TV commentator would say it live: vivid, natural to hear aloud, varied, at most 25 words. "
                      "Keep every fact, name and number exactly, add none, and keep the order. Use driver surnames, not codes. Never use he, she, him, her or his. "
                      f"Reply with only a JSON array of exactly {len(part)} strings.\n" + json.dumps(part, ensure_ascii=False))
            text = self._call(PERSONAS.get("commentator", PERSONAS["engineer"]) + " Plain text inside the JSON strings.",
                              [{"role": "user", "content": prompt}], 8000)
            try:
                got = json.loads(text[text.index("["):text.rindex("]") + 1]) if text else None
            except ValueError:
                got = None
            if not isinstance(got, list) or len(got) != len(part) or not all(isinstance(g, str) and 0 < len(g) < 300 for g in got):
                return None
            out += got
        return out

    def story(self, data: dict) -> dict:
        """A short written recap of the whole session."""
        m = data["meta"]
        end_t = m["t0"] + (m["n"] - 1) / m["hz"]
        state = race_state(data, end_t, n_events=0)
        key = [f"[lap {e['lap']}] {e['text']}" if e.get("lap") else e["text"]
               for e in data["events"] if e["priority"] >= 2][:80]
        prompt = ("Write a punchy recap of this session for an F1 fan: a headline, then 3 short paragraphs "
                  "(start, middle, finish) covering the decisive moments and strategy. Under 220 words. "
                  "Plain text; put the headline on the first line.\n"
                  + json.dumps({"final_order": state["order"], "key_events": key}, separators=(",", ":")))
        text = self._call(PERSONAS["analyst"] + "\n" + RULES, [{"role": "user", "content": prompt}], 6000,
                          effort="medium")
        if text is None:
            return {"story": _data_recap(data, state, key), "ai": False, "note": self.reason or None}
        return {"story": text, "ai": True}


def _data_recap(data: dict, state: dict, key: list) -> str:
    """A recap written from the timing data alone, for when Claude isn't connected."""
    m = data["meta"]
    top = [r["driver"] for r in state["order"][:3]]
    D = data["drivers"]
    if not m.get("race"):
        return f"{m['event']} {m['kind']}\nTop 3: " + ", ".join(top) + "."
    win = top[0]
    lines = [f"{m['event']}: {D[win]['last'] or win} wins from P{D[win].get('grid') or '?'} on the grid",
             "Podium: " + ", ".join(top) + "."]
    # Who led which laps, from the timing tower itself.
    leaders, last = [], None
    # Leader as each lap is completed, so first-lap shuffles don't count as lead changes.
    S = data["samples"]
    n = len(next(iter(S.values()))["pos"])
    lap_leader = {}
    for i in range(n):
        lead = next((c for c, smp in S.items() if smp["pos"][i] == 1), None)
        if lead:
            lap_leader[S[lead]["lap"][i]] = lead
    for lap in sorted(lap_leader):
        if lap >= 1 and lap_leader[lap] != last:
            leaders.append((lap, lap_leader[lap]))
            last = lap_leader[lap]
    if leaders:
        lines.append("Leaders: " + ", ".join(f"{c} from lap {lap}" for lap, c in leaders[:10]) + ".")
    stops = {c: len([e for e in data["events"] if e["kind"] == "pit" and c in e["drivers"]]) for c in top}
    lines.append("Pit stops: " + ", ".join(f"{c} {k}" for c, k in stops.items()) + ".")
    fl = [e for e in data["events"] if e["kind"] == "fastest_lap"]
    if fl:
        lines.append(fl[-1]["text"])
    out = [c for c in D if D[c].get("status") == "Retired" or not str(D[c].get("classified", "")).isdigit()]
    if out:
        lines.append("Didn't finish: " + ", ".join(out) + ".")
    lines += [e for e in key if "Safety Car" in e or "VSC" in e or "Red flag" in e][:6]
    return "\n".join(lines)
