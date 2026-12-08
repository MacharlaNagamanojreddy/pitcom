"""
Race event detection on a built race (see ``race.build_race``).

Produces a time-ordered list of plain-English events that drive the timeline
markers, the engineer feed and the AI commentary:
overtake, pit, track_status, fastest_lap, battle, retirement, finish.
"""

from __future__ import annotations

import math

STATUS_TEXT = {
    "1": ("GREEN", "Green flag. Racing resumes.", 2),
    "2": ("YELLOW", "Yellow flag out on track.", 1),
    "4": ("SAFETY CAR", "Safety Car deployed. Cheap pit stop window is open.", 3),
    "5": ("RED FLAG", "Red flag. The session is suspended.", 3),
    "6": ("VSC", "Virtual Safety Car. A stop now costs less time.", 3),
    "7": ("VSC ENDING", "VSC ending. Get ready to go.", 2),
}
PASS_HOLD_S = 3.0
PASS_MAX_GAP_S = 1.5
PAIR_COOLDOWN_S = 30.0
BATTLE_GAP_S = 1.0
BATTLE_MIN_S = 30.0
BATTLE_COOLDOWN_S = 600.0
PIT_WINDOW_PAD_S = 20.0


def _t(race, i):
    return race["meta"]["t0"] + i / race["meta"]["hz"]


def _leader_lap(race, i):
    if not race["meta"].get("race", True):
        return None
    best = 0
    for s in race["samples"].values():
        if s["pos"][i] == 1:
            return s["lap"][i]
        best = max(best, s["lap"][i])
    return best


def _ev(race, i_or_t, kind, text, drivers=(), priority=1, by_time=False):
    if by_time:
        t = i_or_t
        i = int(max(0, min(race["meta"]["n"] - 1, round((t - race["meta"]["t0"]) * race["meta"]["hz"]))))
    else:
        i, t = i_or_t, _t(race, i_or_t)
    return {"t": round(t, 1), "lap": _leader_lap(race, i), "kind": kind, "text": text,
            "drivers": list(drivers), "priority": priority}


def detect(race: dict) -> list:
    out = []
    out += _track_status(race)
    out += _pits(race)
    out += _overtakes(race)
    out += _battles(race)
    out += _fastest_laps(race)
    out += _retirements(race)
    out += _finish(race)
    out.sort(key=lambda e: (e["t"], -e["priority"]))
    return out


def _track_status(race):
    out, prev = [], "1"
    for st in race["track_status"]:
        s = st["status"]
        if s == prev or st["start"] < 0:
            prev = s
            continue
        name, text, prio = STATUS_TEXT.get(s, (s, f"Track status {s}.", 1))
        if s == "1":
            text = f"Green flag. {STATUS_TEXT.get(prev, ('', '', 0))[0].title() or 'Caution'} is over, racing resumes."
        out.append(_ev(race, st["start"], "track_status", text, priority=prio, by_time=True))
        prev = s
    return out


def _pits(race):
    out = []
    for code, rows in race["laps"].items():
        for i, r in enumerate(rows):
            if not r["pit_in"] or r["end_t"] is None:
                continue
            nxt = rows[i + 1] if i + 1 < len(rows) else None
            old = (r["compound"] or "?").lower()
            new = (nxt["compound"] or "?").lower() if nxt else None
            stop_n = sum(1 for q in rows[: i + 1] if q["pit_in"])
            pos = r["pos"]
            text = f"{code} pits from P{pos} (stop {stop_n})" if pos else f"{code} pits (stop {stop_n})"
            text += f", {old}s off after {r['tyre_life']} laps" if r["tyre_life"] else ""
            text += f", {new}s on." if new and new != "?" else "."
            out.append(_ev(race, r["end_t"] - 18.0, "pit", text, [code], priority=2, by_time=True))
    return out


def _pit_near(race, code, i):
    hz = race["meta"]["hz"]
    pad = int(PIT_WINDOW_PAD_S * hz)
    p = race["samples"][code]["pit"]
    return any(p[max(0, i - pad): i + pad])


def _gap_s(race, code, i):
    g = race["samples"][code]["gap"][i]
    return None if g is None or g < 0 else g / 10.0


def _overtakes(race):
    """Position swaps between two cars that were close on track and not pitting."""
    hz = race["meta"]["hz"]
    n = race["meta"]["n"]
    hold = int(PASS_HOLD_S * hz)
    codes = list(race["samples"])
    pos = {c: race["samples"][c]["pos"] for c in codes}
    finish = race["finish_t"]
    retire = race["retire_t"]
    out, last_pair = [], {}
    start_i = int((8.0 - race["meta"]["t0"]) * hz)
    first_flag = race["meta"]["finish_t"] or math.inf
    for i in range(max(start_i, 1), n - hold):
        t = _t(race, i)
        if t >= first_flag:
            break
        for c in codes:
            p_now, p_before = pos[c][i], pos[c][i - 1]
            if p_now >= p_before:
                continue
            # Who did c pass? The car(s) now directly behind that were ahead before.
            for v in codes:
                if v == c or not (pos[v][i - 1] < p_before and pos[v][i] > p_now):
                    continue
                if pos[v][i] - p_now > 2:
                    continue
                if retire.get(v, math.inf) <= t or finish.get(v, math.inf) <= t:
                    continue
                # Must hold for a few seconds (no flicker).
                if any(pos[c][j] > pos[v][j] for j in range(i, i + hold)):
                    continue
                if _pit_near(race, c, i) or _pit_near(race, v, i):
                    continue
                gc, gv = _gap_s(race, c, i), _gap_s(race, v, i)
                if gc is not None and gv is not None and abs(gc - gv) > PASS_MAX_GAP_S:
                    continue
                key = frozenset((c, v))
                if t - last_pair.get(key, -1e9) < PAIR_COOLDOWN_S:
                    continue
                last_pair[key] = t
                prio = 3 if p_now == 1 else 2 if p_now <= 3 else 2 if p_now <= 10 else 1
                lead = " for the lead" if p_now == 1 else f" for P{p_now}"
                out.append(_ev(race, i, "overtake", f"{c} passes {v}{lead}.", [c, v], priority=prio))
    return out


def _battles(race):
    hz = race["meta"]["hz"]
    n = race["meta"]["n"]
    codes = list(race["samples"])
    out, since, last = [], {}, {}
    step = max(1, int(hz))       # check once a second
    for i in range(0, n, step):
        t = _t(race, i)
        if t < 60:
            continue
        by_pos = sorted((race["samples"][c]["pos"][i], c) for c in codes)
        active = set()
        for (pa, a), (pb, b) in zip(by_pos, by_pos[1:]):
            ga, gb = _gap_s(race, a, i), _gap_s(race, b, i)
            if ga is None or gb is None or gb - ga > BATTLE_GAP_S or gb - ga < 0:
                continue
            if race["samples"][a]["pit"][i] or race["samples"][b]["pit"][i]:
                continue
            key = (a, b)
            active.add(key)
            since.setdefault(key, t)
            if t - since[key] >= BATTLE_MIN_S and t - last.get(key, -1e9) >= BATTLE_COOLDOWN_S:
                last[key] = t
                out.append(_ev(race, i, "battle", f"{b} is all over {a} for P{pa}, gap {gb - ga:.1f}s.",
                               [b, a], priority=2 if pa <= 5 else 1))
        for k in list(since):
            if k not in active:
                del since[k]
    return out


def _fastest_laps(race):
    best, out = math.inf, []
    rows = []
    for code, laps in race["laps"].items():
        for r in laps:
            if r["time_ms"] and r["end_t"] is not None and r["lap"] > 1:
                rows.append((r["end_t"], r["time_ms"], code, r["lap"]))
    rows.sort()
    for end_t, ms, code, lap in rows:
        if ms < best:
            best = ms
            m, s = divmod(ms / 1000.0, 60)
            out.append(_ev(race, end_t, "fastest_lap", f"Fastest lap: {code}, {int(m)}:{s:06.3f} on lap {lap}.",
                           [code], priority=1, by_time=True))
    if out:
        out[-1]["priority"] = 2
    return out


def _retirements(race):
    out = []
    for code, t in race["retire_t"].items():
        status = race["drivers"][code]["status"]
        why = "" if status in ("Retired", "Lapped", "") else f" ({status.lower()})"
        out.append(_ev(race, t, "retirement", f"{code} is out of the race{why}.", [code], priority=3, by_time=True))
    return out


def _finish(race):
    out = []
    order = sorted(race["finish_t"], key=lambda c: race["drivers"][c]["result"] or 99)
    for k, code in enumerate(order):
        t = race["finish_t"][code]
        if k == 0:
            text, prio = f"Chequered flag! {code} wins the {race['meta']['event']}.", 3
        elif k < 3:
            text, prio = f"{code} finishes P{k + 1}, on the podium.", 3
        else:
            text, prio = f"{code} takes the flag in P{k + 1}.", 1
        out.append(_ev(race, t, "finish", text, [code], priority=prio, by_time=True))
    return out


def detect_timed(session_data: dict) -> list:
    """Qualifying / practice: flags, new session-best laps and segment calls."""
    out = _track_status(session_data)
    best, rows = math.inf, []
    for code, laps in session_data["laps"].items():
        for r in laps:
            if r["time_ms"] and r["end_t"] is not None:
                rows.append((r["end_t"], r["time_ms"], code))
    rows.sort()
    for end_t, ms, code in rows:
        if ms < best:
            best = ms
            m, s = divmod(ms / 1000.0, 60)
            out.append(_ev(session_data, end_t, "fastest_lap", f"{code} goes fastest: {int(m)}:{s:06.3f}.",
                           [code], priority=2, by_time=True))
    for seg in session_data["meta"].get("segments", []):
        out.append(_ev(session_data, seg["start"], "track_status", f"{seg['name']} is underway.", priority=2, by_time=True))
    out.sort(key=lambda e: (e["t"], -e["priority"]))
    return out
