import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import type { CarState } from "../lib/replay";
import type { SessionData } from "../lib/types";
import { buildWhatIf, changed, ghostAt, realStrategy, type WhatIf } from "../lib/whatif";
import Tyre from "./Tyre";

export interface Ask { code: string; lap: number; compound: string; n: number }

/** Change a pit stop from here on, then watch the simulated car race the real one. */
export default function WhatIfPanel({ data, slug, cars, start, ask, current, onRun, onClear }: {
  data: SessionData; slug: string; cars: CarState[]; start: string; ask: Ask | null; current: WhatIf | null; onRun: (w: WhatIf) => void; onClear: () => void;
}) {
  const [code, setCode] = useState(ask?.code ?? current?.code ?? start);
  const lapNow = Math.max(1, cars.find((c) => c.code === code)?.lap ?? 1);
  const total = data.laps[code]?.[data.laps[code].length - 1]?.lap ?? 1;
  const clamp = (l: number) => Math.max(1, Math.min(total - 1, l));
  const [lap, setLap] = useState(() => clamp(ask?.lap ?? lapNow));
  const [compound, setCompound] = useState(ask?.compound ?? "HARD");
  const real = realStrategy(data, code), next = real.stops.find((s) => s.lap >= lap);
  const [extra, setExtra] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (c = code, l = lap, tyre = compound, more = extra) => {
    setBusy(true); setErr(null);
    try {
      const res = await api.simulate(slug, c, changed(realStrategy(data, c), l, tyre, more));
      onRun(buildWhatIf(data, c, l, tyre, res));
    } catch (e) { setErr(String((e as Error).message ?? e)); }
    setBusy(false);
  };
  useEffect(() => {      // asked in words, through the engineer
    if (!ask) return;
    const last = data.laps[ask.code]?.[data.laps[ask.code].length - 1]?.lap ?? 1, l = Math.max(1, Math.min(last - 1, ask.lap));
    setCode(ask.code); setLap(l); setCompound(ask.compound); setExtra(false);
    run(ask.code, l, ask.compound, false);
  }, [ask?.n]);

  const r = current?.res;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      <div>
        <h3 className="font-display text-lg font-bold">What if…</h3>
        <p className="mt-0.5 text-[13px] text-muted">Change a pit stop and race the result against what really happened.</p>
      </div>
      <label className="block text-[13px] text-muted">Driver
        <select className="field mt-1 w-full text-text" value={code} onChange={(e) => { setCode(e.target.value); const l = cars.find((c) => c.code === e.target.value)?.lap ?? 1; setLap(Math.max(1, Math.min((data.laps[e.target.value]?.length ?? 2) - 1, l))); }}>
          {cars.filter((c) => (data.laps[c.code]?.length ?? 0) > 1).map((c) => <option key={c.code} value={c.code}>{data.drivers[c.code].name}</option>)}
        </select>
      </label>
      <label className="block text-[13px] text-muted"><span className="flex justify-between">Pits at the end of lap <b className="num text-text">{lap}</b></span>
        <input type="range" className="mt-2.5 w-full" min={1} max={Math.max(1, total - 1)} value={lap} onChange={(e) => setLap(+e.target.value)} />
      </label>
      {lap !== clamp(lapNow) && <button className="btn -mt-2 self-start py-1" onClick={() => setLap(clamp(lapNow))}>Pit now (lap {clamp(lapNow)})</button>}
      <div className="text-[13px] text-muted">New tyres
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {["SOFT", "MEDIUM", "HARD"].map((c) => (
            <button key={c} aria-pressed={c === compound} onClick={() => setCompound(c)} className={cn("flex items-center justify-center gap-1.5 rounded-xl py-2 font-semibold ring-1 transition-colors", c === compound ? "bg-white/15 text-text ring-white/40" : "ring-white/10 hover:bg-white/5")}><Tyre c={c} size={20} />{c[0] + c.slice(1).toLowerCase()}</button>
          ))}
        </div>
      </div>
      {next && (
        <label className="flex items-center gap-2 text-[13px] text-muted"><input type="checkbox" checked={extra} onChange={(e) => setExtra(e.target.checked)} />{extra ? `Extra stop: keep the real one on lap ${next.lap} too` : `Replaces the real stop on lap ${next.lap}. Keep that too`}</label>
      )}
      <button className="btn-solid justify-center" disabled={busy} onClick={() => run()}>{busy ? <span className="spinner" /> : "Run it on track"}</button>
      {err && <div className="rounded-xl bg-white/5 p-3 text-[13px]">{err}</div>}
      {r && current && (
        <div className="rounded-xl bg-white/[0.06] p-4 ring-1 ring-white/10">
          <div className="text-[13px] text-muted">Simulated: {data.drivers[current.code].last} pits on lap {current.lap} for {current.compound.toLowerCase()}s</div>
          <div className="mt-2 flex items-end gap-6">
            {r.projected_position != null && <div><div className="font-display text-4xl leading-none font-bold">P{r.projected_position}</div><div className="mt-1 text-xs text-muted">really P{r.actual_position}</div></div>}
            <div><div className={cn("font-display text-4xl leading-none font-bold tabular-nums", r.delta_s < -0.05 ? "text-good" : r.delta_s > 0.05 ? "text-bad" : "")}>{r.delta_s > 0 ? "+" : ""}{r.delta_s.toFixed(1)}s</div><div className="mt-1 text-xs text-muted">{r.delta_s <= 0 ? "quicker" : "slower"} at the end</div></div>
          </div>
          {!r.legal && <p className="mt-3 text-[13px] text-flag">Not allowed in a dry race: it uses only one kind of tyre.</p>}
          <p className="mt-3 text-xs text-dim">An estimate from this race's own tyre wear. It leaves out traffic and how rivals would react.</p>
          <button className="btn mt-3" onClick={onClear}>Remove simulated car</button>
        </div>
      )}
    </div>
  );
}

/** The running score, over the track. */
export function WhatIfBar({ data, w, t, onClear }: { data: SessionData; w: WhatIf; t: number; onClear: () => void }) {
  const g = ghostAt(data, w, t), over = t > (w.ends.get(w.last) ?? Infinity);
  const delta = g ? g.delta : over ? w.res.delta_s : 0;
  return (
    <div className="absolute top-16 left-1/2 z-10 flex -translate-x-1/2 items-center gap-4 rounded-full bg-black/75 py-2 pr-3 pl-5 whitespace-nowrap ring-1 ring-white/15 backdrop-blur-xl">
      <span className="rounded bg-[#c9c9d6] px-1.5 text-[11px] font-extrabold text-black">SIMULATION</span>
      <span className="font-display font-bold">{data.drivers[w.code].last}</span>
      <span className={cn("num font-semibold", delta < -0.05 ? "text-good" : delta > 0.05 ? "text-bad" : "text-white/70")}>{!g && !over ? `starts lap ${w.lap}` : Math.abs(delta) < 0.05 ? "level" : `${Math.abs(delta).toFixed(1)}s ${delta < 0 ? "ahead" : "behind"}`}</span>
      {w.res.projected_position != null && <span className="text-sm text-white/75">{over ? "finishes" : "heading for"} <b className="text-white">P{w.res.projected_position}</b></span>}
      <button className="px-1.5 text-lg leading-none text-white/60 hover:text-white" onClick={onClear} aria-label="Remove simulated car">×</button>
    </div>
  );
}
