"""Save the final standings of every finished season into the app.

    python scripts/finished_seasons.py 2025     # last season to include; run once a season ends
"""
import json
import sys
import time

from pitwall import season

out: dict = {}
open(season.FINISHED, "a").close()
season.finished = lambda: {}        # fetch, rather than read what we're about to replace
season.RETRY_WAITS_S = (10, 30)
for year in range(2018, int(sys.argv[1]) + 1):
    st = season.standings(year)
    if not st or not st["drivers"] or "podiums" not in st["drivers"][0]:
        sys.exit(f"{year} didn't load: {season._errors}")
    if year == 2018:    # the source adds back the 59 points Force India lost when it changed hands mid-season
        next(c for c in st["constructors"] if c["team"] == "Force India")["points"] = 52.0
        st["constructors"].sort(key=lambda c: -c["points"])
        for i, c in enumerate(st["constructors"]):
            c["pos"] = i + 1
    out[str(year)] = st
    print(year, [(d["code"], d["points"], d["podiums"], d["poles"]) for d in st["drivers"][:3]])
    time.sleep(5)
with open(season.FINISHED, "w") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
