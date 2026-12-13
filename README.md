<div align="center">

# Pitcom

**Replay any Formula 1 session in your browser, with an AI race engineer, a pit-strategy simulator and ghost-lap comparisons.**

![Python](https://img.shields.io/badge/Python-3.10+-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-TypeScript-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![macOS](https://img.shields.io/badge/macOS-app%20%2B%20dmg-000000?style=flat-square&logo=apple&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square)
![Tests](https://img.shields.io/badge/tests-76%20passed-2ea44f?style=flat-square)

[What it does](#what-it-does) · [How it works](#how-it-works) · [Mac app](#mac-app) · [Run from source](#setup-run-from-source) · [Developing](#developing)

</div>

Pitcom reads real timing data with [FastF1](https://docs.fastf1.dev), turns each session into a compact replay file, and serves a web app on your own computer.

## Results at a glance

| | |
|---|---|
| **Backend tests** | **76 passed, 3 skipped** (`python -m pytest`, about 27 s) covering the replay engine, strategy simulator, standings, race radio, sharing and the API |
| **Runs on** | Your own computer: a FastAPI back end and a React/TypeScript front end, as a macOS app or from source |
| **Data** | Real timing data through FastF1, compiled into compact replay files |

Counts are from a run on the author's Mac. See [Developing](#developing) to run them yourself.

## How it works

```mermaid
flowchart LR
    F["FastF1<br/>timing data"] --> E["Engine<br/>replay builder, events,<br/>strategy model, ghost laps"]
    E --> R[("Replay files<br/>data/")]
    R --> S["FastAPI server"]
    AI["AI race engineer<br/>(Claude)"] <--> S
    S --> W["React + TypeScript<br/>web app"]
```

## What it does

- **Replay** races, sprints, qualifying and practice. You get a live track map, a timing tower with gaps, intervals and tyres, flags and Safety Cars, weather, race control messages, and playback from 0.5× to 64×. Click any car to follow it.
- **Driver telemetry**: speed, gear, throttle, brake, RPM and DRS for the car you follow.
- **AI race engineer** (Claude): live radio calls as you watch, answers to questions such as "who should pit next?", and a race recap. Without a Claude sign-in it still answers from the data.
- **Laps & tyres**: lap time chart, position chart, tyre stints for the whole field, and a best-lap and sector table for qualifying and practice.
- **Strategy lab**: change any driver's pit stops and tyres, then see the time gained or lost and where they would have finished. The tyre model is fitted on that race's own laps, and it also lists the best 1-stop and 2-stop plans it found.
- **Ghost lap**: put any two laps head to head. You get both cars driving the lap, the running gap, speed, throttle and gear traces, and mini-sectors coloured by who was faster.
- **Key moments, battle view, share cards and highlight videos**: jump to the overtakes and pit stops, watch two cars fight, and save a picture or video.
- **Standings and schedule** for every season since 2018.
- **Correct leaderboard**: it uses the grid order at the start and the official order at the finish. Retired cars are ranked by distance covered, and gaps are timed the way the timing loops time them.

## Mac app

Build a double-click **Pitcom.app** (and a `.dmg` installer) on your Mac:

```bash
git clone https://github.com/MacharlaNagamanojreddy/pitcom.git
cd pitcom
./scripts/build_mac.sh
```

It takes a few minutes and puts `Pitcom.app` and `Pitcom-1.2.1.dmg` in `dist/`. Drag the app to Applications. To send it to friends, see [docs/SHARING.md](docs/SHARING.md).

The app keeps its data in `~/Library/Application Support/Pitcom` and comes with two sample sessions. Sign in to F1 TV and add a Claude API key under **Settings** inside the app; no terminal needed.

## Setup (run from source)

Needs Python 3.10 or newer.

```bash
git clone https://github.com/MacharlaNagamanojreddy/pitcom.git
cd pitcom
python3 -m venv .venv && source .venv/bin/activate
pip install -e .
```

The web front end is already built into `pitwall/static`, so you don't need Node.

### Timing data (F1TV)

FastF1 needs an F1TV account for live-timing telemetry. Sign in under **Settings** in the app, or once from the terminal:

```bash
pitwall login
```

### AI engineer (optional)

Paste a Claude API key under **Settings**, or:

```bash
ant auth login        # or: export ANTHROPIC_API_KEY=...
```

It uses `claude-opus-5-5` by default. Set `PITWALL_MODEL` to change that.

## Run

```bash
pitwall
```

This opens http://localhost:8765. Pick any session from the season calendar and Pitcom downloads and processes it. A race takes a minute or two the first time and opens instantly after that.

You can also process sessions ahead of time:

```bash
pitwall prepare 2026 7 R      # year, round, session (R, S, Q, SQ, FP1, FP2, FP3)
```

To work only from data you've already downloaded, run `pitwall --offline`.

Settings (environment variables): `PITWALL_DATA_DIR` (processed sessions, default `./data`), `PITWALL_FASTF1_CACHE` (default `./.fastf1-cache`), `PITWALL_OFFLINE=1`, `PITWALL_MODEL`.

## Keyboard

| Key | Action |
| --- | --- |
| Space | Play / pause |
| ← / → | Back / forward 10 s (Shift: 60 s) |
| ↑ / ↓ | Faster / slower |
| Esc | Stop following a car |

## Developing

```bash
pip install -e ".[dev]"
pytest                       # engine and API tests (use the processed 2026 Barcelona race when present)

cd web
npm install
npm run dev                  # front end with hot reload, proxies /api to port 8765
npm run build                # writes to pitwall/static
```

Layout:

- `pitwall/engine/`: session loading, the replay builder (positions, gaps, classification), event detection, the strategy model and ghost laps.
- `pitwall/ai/`: the AI race engineer.
- `pitwall/server.py`: the FastAPI app.
- `web/`: the React and TypeScript front end.

## Credits

Pitcom uses FastF1 for data. It is unofficial and not associated with Formula 1 companies. F1, FORMULA ONE and related marks are trademarks of Formula One Licensing B.V.

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Macharla Naga Manoj Reddy.
