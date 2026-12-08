"""The moments that made a session, for the timeline, share cards and highlight clips.

Worked out from a processed session, so it covers ones downloaded by older versions too.
Each has a time, lap, kind, headline, drivers and a score (how big it was).
"""

from __future__ import annotations

from bisect import bisect_right

LEAD_HOLD_S = 8.0
CALM = ("1", "2")


def _laps(data, code):
    return {r["lap"]: r for r in data["laps"].get(code, [])}


def _lap_at(data, code, t):
    rows = data["laps"].get(code) or []
    i = bisect_right([r["start_t"] if r["start_t"] is not None else -1e9 for r in rows], t) - 1
    return rows[max(i, 0)] if rows else None


def _status(data, t):
    now = "1"
    for s in data["track_status"]:
        if s["start"] <= t and (s["end"] is None or t < s["end"]):
            now = s["status"]
    return now


def _pitting(data, code, t, pad=30.0):
    m, p = data["meta"], data["samples"][code]["pit"]
    a, b = (int((x - m["t0"]) * m["hz"]) for x in (t - pad, t + pad))
    return any(p[max(0, a): max(0, b)])


def _m(t, lap, kind, title, drivers, score):
    return {"t": round(float(t), 1), "lap": lap, "kind": kind, "title": title, "drivers": list(drivers), "score": score}


def moments(data: dict) -> list:
    out = _race(data) if data["meta"].get("race") else _timed(data)
    out.sort(key=lambda m: m["t"])
    return out


def _timed(data):
    out = []
    for e in data["events"]:
        if e["kind"] == "fastest_lap":
            out.append(_m(e["t"], None, "fastest", e["text"].rstrip("."), e["drivers"], 3))
    if out:
        out[-1]["score"] = 9
    return out + _flags(data)


def _race(data):
    m, D, S = data["meta"], data["drivers"], data["samples"]
    end = m.get("finish_t") or 1e12
    name = lambda c: D[c]["last"]
    out = _flags(data)

    # Who leads, ignoring flickers.
    hz = m["hz"]
    hold = int(LEAD_HOLD_S * hz)
    n = m["n"]
    lead_at = [None] * n
    for c, s in S.items():
        for i, p in enumerate(s["pos"]):
            if p == 1:
                lead_at[i] = c
    leader = None
    lead_times = []
    # Lap one is a scrum, and car positions are least certain there: start counting once it's over.
    lap1 = min((r["end_t"] for rows in data["laps"].values() for r in rows if r["lap"] == 1 and r["end_t"] is not None), default=90)
    for i in range(int(max(0, (lap1 - m["t0"]) * hz)), n - hold):
        t = m["t0"] + i / hz
        if t >= end:
            break
        c = lead_at[i]
        if c is None or c == leader or any(x != c for x in lead_at[i:i + hold]):
            continue
        if leader is not None:
            lap = S[c]["lap"][i]
            if _pitting(data, leader, t):
                out.append(_m(t, lap, "lead", f"{name(c)} leads as {name(leader)} pits", [c, leader], 6))
            elif data["retire_t"].get(leader, 1e12) <= t + 30:
                out.append(_m(t, lap, "lead", f"{name(c)} inherits the lead", [c, leader], 9))
            else:
                out.append(_m(t, lap, "lead", f"{name(c)} takes the lead from {name(leader)}", [c, leader], 10))
            lead_times.append(t)
        leader = c

    # The start: who made up the most places on lap 1.
    gains = []
    for c in D:
        r = _laps(data, c).get(1)
        if r and r["pos"] and D[c].get("grid"):
            gains.append((D[c]["grid"] - r["pos"], -r["pos"], c, r))
    if gains:
        g, _, c, r = max(gains, key=lambda x: x[:2])
        if g >= 2:
            out.append(_m(6, 1, "start", f"{name(c)} gains {g} places on lap 1", [c], 6))
        else:
            out.append(_m(0, 1, "start", "Lights out", [], 4))

    # Overtakes that stuck: official positions at the end of the lap must agree.
    for e in data["events"]:
        if e["kind"] != "overtake" or e["t"] >= end or e["lap"] is None or e["lap"] <= 1:
            continue
        c, v = e["drivers"]
        t = e["t"]
        if _status(data, t) not in CALM or any(abs(t - x) < 10 for x in lead_times):
            continue
        if data["retire_t"].get(v, 1e12) < t + 240 or data["retire_t"].get(c, 1e12) < t + 30:
            continue             # limping to the pits isn't a battle
        if _pitting(data, c, t) or _pitting(data, v, t):
            continue
        rc, rv = _lap_at(data, c, t), _lap_at(data, v, t)
        if not rc or not rv or rc["pit_in"] or rv["pit_in"] or not rc["pos"] or not rv["pos"] or rc["pos"] > rv["pos"]:
            continue
        before_c, before_v = _laps(data, c).get(rc["lap"] - 1), _laps(data, v).get(rv["lap"] - 1)
        if not before_c or not before_v or not before_c["pos"] or not before_v["pos"] or before_c["pos"] < before_v["pos"]:
            continue             # the lap before, they were officially the other way round
        i = int(round((t - m["t0"]) * hz))
        p = S[c]["pos"][min(i + 2, n - 1)]
        out.append(_m(t, rc["lap"], "overtake", f"{name(c)} passes {name(v)} for P{p}", [c, v],
                      8 if p <= 3 else 5 if p <= 6 else 3 if p <= 10 else 1))

    # Pit stops.
    for c in D:
        rows = data["laps"].get(c, [])
        for r, nxt in zip(rows, rows[1:]):
            if r["pit_in"] and r["end_t"] is not None and r["end_t"] < end:
                cheap = _status(data, r["end_t"]) not in CALM
                tyre = f" for {nxt['compound'].lower()}s" if nxt["compound"] else ""
                out.append(_m(r["end_t"] - 15, r["lap"], "pit", f"{name(c)} pits from P{r['pos']}{tyre}" if r["pos"] else f"{name(c)} pits{tyre}",
                              [c], (3 if cheap else 2) if r["pos"] and r["pos"] <= 5 else 1))

    for c, t in data["retire_t"].items():
        if t >= end:
            continue
        # Where they were running before the trouble started, a couple of laps earlier.
        before = [r["pos"] for r in data["laps"].get(c, []) if r["pos"] and r["end_t"] is not None and r["end_t"] < t - 90][-1:]
        p = before[0] if before else 20
        out.append(_m(t, _lap_of(data, t), "retire", f"{name(c)} is out" + (f" from P{p}" if p <= 10 else ""), [c], 9 if p <= 3 else 6 if p <= 10 else 2))

    fl = [e for e in data["events"] if e["kind"] == "fastest_lap"]
    if fl:
        e = fl[-1]
        c = e["drivers"][0]
        best = min((r for r in data["laps"][c] if r["time_ms"]), key=lambda r: r["time_ms"])
        ms = best["time_ms"]
        out.append(_m(best["start_t"] or e["t"], best["lap"], "fastest", f"{name(c)} sets the fastest lap, {ms // 60000}:{ms % 60000 / 1000:06.3f}", [c], 3))

    top = sorted((c for c in data["finish_t"] if D[c].get("result")), key=lambda c: D[c]["result"])[:3]
    if top:
        for m_ in out:           # passes on the way to victory matter more
            if m_["kind"] == "overtake" and m_["drivers"][0] == top[0]:
                m_["score"] += 2
        out.append(_m(data["finish_t"][top[0]], m["total_laps"], "finish", f"{name(top[0])} wins the {m['event']}", top, 12))
    return out


def _lap_of(data, t):
    m = data["meta"]
    i = int(max(0, min(m["n"] - 1, round((t - m["t0"]) * m["hz"]))))
    return next((s["lap"][i] for s in data["samples"].values() if s["pos"][i] == 1), None)


def _flags(data):
    out, prev = [], "1"
    race = data["meta"].get("race")
    text = {"4": ("Safety Car", 6), "5": ("Red flag", 8), "6": ("Virtual Safety Car", 4)}
    for s in data["track_status"]:
        if s["status"] in text and s["status"] != prev and s["start"] > data["meta"]["t0"] and s["start"] < (data["meta"].get("finish_t") or 1e12):
            title, score = text[s["status"]]
            out.append(_m(s["start"], _lap_of(data, s["start"]) if race else None, "flag", title, [], score))
        prev = s["status"]
    return out
