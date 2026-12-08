# Pitcom

Formula 1 race analysis for the Mac, built on a strategy model that's tested against real races.

After a Grand Prix, the result tells you who won. Pitcom tells you why: who was really quickest once fuel and tyres are evened out, where the strategy was won or lost, and where each driver gained time.

![The race report for Abu Dhabi 2026](docs/images/report.png)

## Case study

**The problem.** Lap times mislead. A car gets faster as it burns fuel and slower as its tyres wear, so the quickest lap rarely belongs to the quickest car. Teams also have to decide when to stop for tyres before they know how the race will go.

**The approach.** Each lap time is split into four parts:

```
lap time = car + tyre + wear × tyre age + fuel × lap
```

One robust, bounded least-squares fit covers the whole field, with weak priors. Physics is built in as constraints: a softer tyre can't be slower when new, and wear can't make a car faster. Laps spoiled by traffic are down-weighted.

**Does it work?** It was tested on 42 dry races from 2025 and 2026. At 30%, 50% and 70% of each race, it sees every lap so far and nothing after, then predicts the next 15.

| Average error, in seconds | Pitcom | Average of last 3 laps | Repeat the last lap |
|---|---|---|---|
| After a pit stop (7,639 laps) | **0.68** | 1.35 | 1.40 |
| On the same tyres (22,495 laps) | **0.58** | 0.60 | 0.58 |
| All 30,134 laps | **0.60** | 0.79 | 0.79 |

That's 23.6% less error than the recent average (95% range: 19.1% to 27.7%, resampling whole races). Its 80% prediction range holds 78.5% of laps.

![Model accuracy](docs/images/model.png)

**What I learned**

- *The model earns its keep after a pit stop.* On unchanged tyres, testing showed the formula didn't improve on recent laps, so the forecast uses those instead.
- *Choosing the pit lap is harder than predicting lap times.* The model lands within three laps of the real stop 34% of the time, and within five 55% of the time. It plans each car alone, while teams react to rivals.
- *It's easy to fool yourself.* Settings are tuned on 2024 only, and a test proves that changing the future doesn't change a forecast.

**Limits.** Only three 2024 races were available for tuning. The same-tyre forecast was revised after seeing early test results, so expect slightly worse numbers on future races. Rain, traffic and rivals aren't modelled.

## What's in it

- **Report:** what decided the race, pace rankings with ranges, strategy, and a check on the model's own forecast
- **Model:** the full accuracy results, with method and limits
- **Strategy lab:** change any driver's stops and see what would have happened
- **Telemetry:** two laps compared, with a corner-by-corner table
- **Battle:** the gap between any two drivers, lap by lap
- **Replay:** the whole race on a live map, with key moments and an AI engineer
- Share cards and highlight videos

![The strategy lab](docs/images/strategy.png)

## How it's built

```mermaid
flowchart LR
    F1[F1 live timing] --> FF[FastF1]
    FF --> P[Processing<br/>pitwall/engine]
    P --> J[(Session files)]
    J --> A[Analysis<br/>pitwall/analytics]
    J --> S[Strategy model<br/>engine/strategy.py]
    S --> A
    A --> API[FastAPI server]
    API --> UI[React and TypeScript]
    UI --> W[Mac window]
    API --> C[Claude, optional]
```

| Where | What |
|---|---|
| `pitwall/engine` | Turns raw timing into a race: positions, gaps, events, strategy |
| `pitwall/analytics` | Pace, forecasts, backtest, corner comparison, reports |
| `pitwall/server.py` | The API. Run it and open `/docs` for interactive documentation |
| `web/src` | The interface |
| `tests` | Tests, including the model's maths on made-up races with known answers |

**Trade-offs.** Everything runs on your Mac: no accounts, hosting or running costs, at the price of a 75 MB app. Sessions are plain JSON files rather than a database, because each is written once and only read after that.

## Run it

Needs Python 3.10+ and Node 22+.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
(cd web && npm ci && npm run build)
pitwall
```

Build the Mac app (Apple silicon, macOS 14+, Xcode tools):

```bash
./scripts/build_mac.sh
```

Run the checks:

```bash
ruff check pitwall tests scripts && mypy && pytest -q
```

Downloading new sessions needs an F1 TV account. The AI engineer needs a Claude API key. Both go in the app's Settings, and both are optional.

## Credits

Timing data through [FastF1](https://docs.fastf1.dev). Circuit outlines from [f1-circuits](https://github.com/bacinger/f1-circuits) (MIT).

Pitcom is an unofficial fan project. It isn't associated with Formula 1 or the FIA. F1 and related marks belong to Formula One Licensing B.V.
