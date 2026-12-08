"""Rewrite the after-the-flag gaps in an already processed race file.

Older builds showed wrong gaps once cars took the chequered flag. New builds
are correct; this patches existing files in place:  python scripts/fix_finish_gaps.py data/2026-07-R.json
"""
import json
import sys


def fix(path):
    d = json.load(open(path))
    m, fin = d["meta"], d["finish_t"]
    if not m.get("race") or not fin:
        return
    laps_done = {c: sum(1 for r in d["laps"].get(c, []) if r.get("end_t") is not None) for c in d["drivers"]}
    n = len(next(iter(d["samples"].values()))["gap"])
    t_at = lambda i: m["t0"] + i / m["hz"]
    for i in range(n):
        t = t_at(i)
        order = sorted(d["samples"], key=lambda c: d["samples"][c]["pos"][i])
        leader = order[0]
        if leader not in fin:
            continue
        for c in order[1:]:
            if c in fin and t >= fin[c]:
                down = laps_done[leader] - laps_done[c]
                d["samples"][c]["gap"][i] = -down if down >= 1 else int(round(max(fin[c] - fin[leader], 0.0) * 10))
    json.dump(d, open(path, "w"), separators=(",", ":"))


if __name__ == "__main__":
    for p in sys.argv[1:]:
        fix(p)
        print("fixed", p)
