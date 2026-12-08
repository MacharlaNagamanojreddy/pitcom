"""Loading F1 sessions through FastF1, with a local cache."""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass

import fastf1

from pitwall import config

log = logging.getLogger(__name__)

SESSION_NAMES = {"R": "Race", "S": "Sprint"}


@dataclass(frozen=True)
class RaceId:
    year: int
    round: int
    kind: str = "R"   # R = Grand Prix, S = Sprint

    @property
    def slug(self) -> str:
        return f"{self.year}-{self.round:02d}-{self.kind}"

    @classmethod
    def parse(cls, slug: str) -> "RaceId":
        year, rnd, kind = slug.split("-")
        return cls(int(year), int(rnd), kind)


def setup_cache(offline: bool = False):
    os.makedirs(config.fastf1_cache_dir(), exist_ok=True)
    fastf1.Cache.configure(cache_dir=config.fastf1_cache_dir()) if hasattr(fastf1.Cache, "configure") \
        else fastf1.Cache.enable_cache(config.fastf1_cache_dir())
    logging.getLogger("fastf1").setLevel(logging.WARNING)
    if offline or config.offline():
        fastf1.Cache.offline_mode(True)


def load(race: RaceId, offline: bool = False):
    """Load a race or sprint with laps, telemetry, weather and messages."""
    setup_cache(offline)
    session = fastf1.get_session(race.year, race.round, race.kind)
    session.load(laps=True, telemetry=True, weather=True, messages=True)
    return session


NAME_TO_CODE = {"Practice 1": "FP1", "Practice 2": "FP2", "Practice 3": "FP3", "Qualifying": "Q",
                "Sprint Qualifying": "SQ", "Sprint Shootout": "SQ", "Sprint": "S", "Race": "R"}


def schedule(year: int):
    """A season's events and their sessions, as plain dicts."""
    import pandas as pd
    setup_cache()
    sched = fastf1.get_event_schedule(year, include_testing=False)
    now = pd.Timestamp.now(tz="UTC")
    out = []
    for _, ev in sched.iterrows():
        sessions = []
        for k in range(1, 6):
            name = ev.get(f"Session{k}")
            code = NAME_TO_CODE.get(str(name))
            if not code:
                continue
            when = ev.get(f"Session{k}DateUtc")
            done = False
            if when is not None and not pd.isna(when):
                done = pd.Timestamp(when).tz_localize("UTC") + pd.Timedelta(hours=2) < now
            sessions.append({"code": code, "name": str(name), "done": bool(done),
                             "date": None if when is None or pd.isna(when) else pd.Timestamp(when).isoformat()})
        out.append({
            "round": int(ev["RoundNumber"]),
            "event": str(ev["EventName"]),
            "country": str(ev.get("Country", "")),
            "location": str(ev.get("Location", "")),
            "date": ev["EventDate"].date().isoformat() if not pd.isna(ev.get("EventDate")) else None,
            "sessions": sessions,
        })
    return out
