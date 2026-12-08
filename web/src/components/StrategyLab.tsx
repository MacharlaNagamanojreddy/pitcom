import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { tyre } from "../lib/replay";
import type { SessionData, SimResult, Strategy, StrategyInfo } from "../lib/types";
import { cn } from "../lib/cn";
import { Loading, Notice, TABLE } from "./ui";
import { Avatar, Pic, TeamLogo, teamBackdrop } from "./Pic";
import { driverPic } from "../lib/teams";
import { cardStrategy } from "../lib/paint";
import { ShareCard, ShareIcon, type CardSpec } from "./Share";
import Tyre, { StintBar } from "./Tyre";
import LineChart from "./LineChart";

const COMPOUNDS = ["SOFT", "MEDIUM", "HARD"];

function StrategyBar({ s, total, height }: { s: Strategy; total: number; height?: number }) {
  const edges = [0, ...s.stops.map((x) => x.lap), total];
  return <StintBar height={height} total={total} stints={[s.start, ...s.stops.map((x) => x.compound)].map((c, i) => ({ c, from: edges[i], to: edges[i + 1] }))} />;
}

const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}s`;
const describe = (s: Strategy) =>
  [tyre(s.start).short, ...s.stops.map((x) => `L${x.lap} ${tyre(x.compound).short}`)].join(" → ");

export default function StrategyLab({ data, slug }: { data: SessionData; slug: string }) {
  const codes = useMemo(
    () => Object.keys(data.drivers).sort((a, b) => (data.drivers[a].result ?? 99) - (data.drivers[b].result ?? 99)),
    [data],
  );
  const [code, setCode] = useState(codes[0]);
  const [info, setInfo] = useState<StrategyInfo | null>(null);
  const [plan, setPlan] = useState<Strategy | null>(null);
  const [res, setRes] = useState<SimResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState<CardSpec | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const total = Math.max(2, data.laps[code]?.[data.laps[code].length - 1]?.lap ?? data.meta.total_laps);   // laps this driver completed
  const seq = useRef(0);

  useEffect(() => {
    setInfo(null); setPlan(null); setRes(null); setErr(null);
    let stale = false;
    api.strategy(slug, code).then((i) => {
      if (stale) return;
      setInfo(i);
      setPlan(structuredClone(i.actual));
      setRes(i.baseline);
    }).catch((e) => { if (!stale) setErr(e.message); });
    return () => { stale = true; };
  }, [slug, code]);

  // Re-simulate shortly after each edit.
  useEffect(() => {
    if (!plan || !info) return;
    const id = ++seq.current;
    const h = setTimeout(() => {
      setBusy(true);
      api.simulate(slug, code, plan)
        .then((r) => { if (id === seq.current) { setRes(r); setErr(null); } })
        .catch((e) => { if (id === seq.current) setErr(e.message); })
        .finally(() => { if (id === seq.current) setBusy(false); });
    }, 250);
    return () => clearTimeout(h);
  }, [plan, info, slug, code]);

  const d = data.drivers[code];
  const retired = !(code in data.finish_t);

  const edit = (fn: (s: Strategy) => void) => setPlan((p) => {
    if (!p) return p;
    const n = structuredClone(p);
    fn(n);
    n.stops.sort((a, b) => a.lap - b.lap);
    return n;
  });

  const delta = res?.delta_s ?? 0;
  const posChange = res?.projected_position != null && res.actual_position != null ? res.actual_position - res.projected_position : 0;

  return (
    <div className="mx-auto w-full max-w-[1500px] p-4">
      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-2">
        {codes.map((c) => (
          <button key={c} onClick={() => setCode(c)} title={data.drivers[c].name} className={cn("flex min-w-[50px] flex-1 flex-col items-center gap-1 rounded-xl py-2 text-xs font-semibold transition-colors", c === code ? "bg-white text-black" : "text-white/70 hover:bg-white/[0.07]")}>
            <Avatar first={data.drivers[c].first} last={data.drivers[c].last} team={data.drivers[c].team} year={data.meta.year} label={c.slice(0, 2)} size={40} />{c}
          </button>
        ))}
      </div>
      {err && <Notice>{err}</Notice>}
      {!info && !err && <Loading>Fitting the tyre model…</Loading>}

      {info && plan && (
        <>
        <section className="relative mb-4 h-[190px] overflow-hidden rounded-2xl ring-1 ring-white/10" style={teamBackdrop(d.color, 115)}>
          <div className="carbon absolute inset-0" />
          <Pic src={driverPic(d.first, d.last, d.team, data.meta.year)} className="absolute top-3 right-[4%] w-[230px] max-w-none" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/65 via-black/25 to-transparent" />
          <div className="relative flex h-full items-center gap-14 px-7">
            <div className="w-[230px]">
              <TeamLogo team={d.team} year={data.meta.year} size={28} />
              <div className="mt-3 text-[15px] text-white/75">{d.first}</div>
              <div className="font-display text-4xl leading-none font-bold">{d.last}</div>
            </div>
            {res && (
              <>
                <div>
                  <div className={cn("font-display text-[56px] leading-none font-bold tabular-nums", delta < -0.05 ? "text-good" : delta > 0.05 && "text-[#ff8a80]")}>{delta > 0.05 ? "+" : ""}{Math.abs(delta) < 0.05 ? "0.0" : delta.toFixed(1)}s</div>
                  <div className="mt-1 text-sm text-white/70">{Math.abs(delta) < 0.05 ? "same as the real race" : delta < 0 ? "faster than the real race" : "slower than the real race"}</div>
                </div>
                {res.projected_position != null && (
                  <div>
                    <div className="font-display text-[56px] leading-none font-bold">P{res.projected_position}</div>
                    <div className="mt-1 text-sm text-white/70">{posChange > 0 ? `up ${posChange} from P${res.actual_position}` : posChange < 0 ? `down ${-posChange} from P${res.actual_position}` : "same position"}</div>
                  </div>
                )}
                <button className="btn-glass gap-2" disabled={busy} onClick={() => setCard({ name: `${data.meta.event} ${data.meta.year} ${d.last} strategy`, draw: (g) => cardStrategy(g, data, code, info.actual, res.strategy, res, total) })}><ShareIcon />Share</button>
                {busy && <span className="spinner size-6" />}
              </>
            )}
          </div>
        </section>
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="panel">
            <h3 className="section-title">What {d.first} actually did</h3>
            <StrategyBar s={info.actual} total={total} />
            <div className="text-xs text-dim">{describe(info.actual)} · {/^\d+$/.test(d.classified) ? `P${d.classified}` : d.status || "not classified"}</div>

            <h3 className="section-title mt-6">Your plan</h3>
            <StrategyBar s={plan} total={total} />
            <div className="mt-2.5 flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="w-16 text-xs font-semibold text-muted">Start on</span>
                <CompoundPick value={plan.start} onChange={(c) => edit((s) => { s.start = c; })} />
              </div>
              {plan.stops.map((st, i) => (
                <div className="flex flex-wrap items-center gap-2.5" key={i}>
                  <span className="w-16 text-xs font-semibold text-muted">Stop {i + 1}</span>
                  <span className="inline-flex items-center gap-2 text-xs text-muted">
                    Lap
                    <input className="w-32 xl:w-52" type="range" min={1} max={total} value={st.lap} aria-label={`Lap of stop ${i + 1}`}
                      onChange={(e) => { const v = Math.min(Math.min(total, plan.stops[i + 1]?.lap ?? total) - 1, Math.max((plan.stops[i - 1]?.lap ?? 1) + 1, +e.target.value)); edit((s) => { s.stops[i].lap = v; }); }} />
                    <b className="num min-w-6 text-text">{st.lap}</b>
                  </span>
                  <CompoundPick value={st.compound} onChange={(c) => edit((s) => { s.stops[i].compound = c; })} />
                  <button className="rounded-lg px-2 py-1 text-dim transition hover:bg-white/5 hover:text-bad" title="Remove stop" onClick={() => edit((s) => { s.stops.splice(i, 1); })}>✕</button>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-2.5">
                {plan.stops.length < 4 && (plan.stops[plan.stops.length - 1]?.lap ?? 0) < total - 2 && (
                  <button className="btn" onClick={() => edit((s) => {
                    const last = s.stops[s.stops.length - 1]?.lap ?? 0;
                    s.stops.push({ lap: Math.min(total - 2, Math.round((last + total) / 2)), compound: "HARD" });
                  })}>+ Add a stop</button>
                )}
                <button className="btn-ghost" onClick={() => setPlan(structuredClone(info.actual))}>Reset to actual</button>
              </div>
            </div>

            {info.best.length > 0 && (
              <>
                <h3 className="section-title mt-6">Best strategies the model found</h3>
                <div className="flex flex-col gap-1.5">
                  {info.best.map((b, i) => (
                    <button key={i} className="grid grid-cols-[1fr_auto] gap-x-3 rounded-xl bg-white/[0.03] px-3 py-2 text-left transition hover:bg-white/[0.07] [&>div:first-child]:col-span-2 [&>div:first-child]:mb-1" onClick={() => setPlan(structuredClone(b.strategy))}>
                      <StrategyBar s={b.strategy} total={total} height={26} />
                      <span className="num text-xs">{describe(b.strategy)}</span>
                      <span className={cn("num font-semibold", b.delta_s < 0 ? "text-good" : "text-bad")}>{b.delta_s > 0 ? "+" : ""}{b.delta_s.toFixed(1)}s</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>

          <section className="panel">
            <h3 className="section-title">Race time against reality</h3>
            {res && (
              <>
                {!res.legal && !retired && <Notice>Dry races need at least two different dry compounds. This plan would be penalised.</Notice>}
                {retired && <Notice>{code} didn't finish, so this only covers the laps they completed.</Notice>}
                {(res.ahead || res.behind) && (
                  <div className="flex gap-5 text-[13px] text-muted [&_b]:text-text">
                    {res.ahead && <div>Car ahead: <b>{res.ahead.driver}</b>, {Math.abs(res.ahead.gap_s).toFixed(1)}s up the road</div>}
                    {res.behind && <div>Car behind: <b>{res.behind.driver}</b>, {Math.abs(res.behind.gap_s).toFixed(1)}s back</div>}
                  </div>
                )}
                <div className="mt-4 mb-1 text-xs text-muted">Time gained (below zero) or lost against the real race, lap by lap</div>
                <LineChart
                  height={200}
                  zeroLine
                  series={[{ name: "Δ", color: delta <= 0 ? "#21d07a" : "#ff5a5a", xs: res.cumulative_delta.map((_, i) => i + 1), ys: res.cumulative_delta, width: 2.2 }]}
                  yFmt={(v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}s`}
                  xFmt={(v) => `L${Math.round(v)}`}
                />
                {res.projected_order && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {res.projected_order.slice(0, 20).map((c, i) => (
                      <span key={c} className={cn("rounded px-1.5 py-0.5 text-[11px]", c === code ? "bg-accent text-white" : "bg-bg2 text-muted")}><b className={cn("mr-1", c === code ? "text-white" : "text-dim")}>{i + 1}</b>{c}</span>
                    ))}
                  </div>
                )}
              </>
            )}

            <h3 className="section-title mt-6">What the model learned from this race</h3>
            <table className={TABLE}>
              <thead><tr><th>Compound</th><th className="text-right!">Pace vs medium</th><th className="text-right!">Wear per lap</th></tr></thead>
              <tbody>
                {Object.keys(info.model.compound_base_s).map((c) => (
                  <tr key={c}>
                    <td><span className="flex items-center gap-2"><Tyre c={c} size={22} />{c.toLowerCase()}{info.model.laps_seen?.[c] < 15 && <span className="text-xs text-dim">(hardly used here, so a rough guess)</span>}</span></td>
                    <td className="num text-right">{c === "MEDIUM" ? "–" : signed(info.model.compound_base_s[c] - info.model.compound_base_s.MEDIUM)}</td>
                    <td className="num text-right">+{(info.model.deg_s_per_lap[c] * 1000).toFixed(0)} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2.5 text-xs text-dim">
              Pit stop costs {info.model.pit_loss_s.toFixed(1)}s (about half under a Safety Car). Fuel burn is worth {(-info.model.fuel_s_per_lap * 1000).toFixed(0)} ms a lap.
              The model fits clean laps to within ±{info.model.fit_error_s.toFixed(2)}s. Traffic and overtaking aren't simulated, so treat close results as a toss-up.
            </div>
          </section>
        </div>
        </>
      )}
      {card && <ShareCard card={card} onClose={() => setCard(null)} />}
    </div>
  );
}

function CompoundPick({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <span className="inline-flex gap-1.5">
      {COMPOUNDS.map((c) => (
        <button key={c} title={c.toLowerCase()} aria-pressed={value === c} onClick={() => onChange(c)} className={cn("rounded-full transition", value === c ? "ring-2 ring-white ring-offset-2 ring-offset-[#141419]" : "opacity-45 hover:opacity-100")}>
          <Tyre c={c} size={32} />
        </button>
      ))}
    </span>
  );
}
