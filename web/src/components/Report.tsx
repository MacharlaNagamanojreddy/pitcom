import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { cardResult } from "../lib/paint";
import { tyre } from "../lib/replay";
import type { RaceReport, SessionData, StintPace, Strategy } from "../lib/types";
import { RangeChart, XYChart } from "./charts";
import { MOMENT_COLOURS } from "./Moments";
import { Avatar } from "./Pic";
import { ShareCard, ShareIcon, type CardSpec } from "./Share";
import Tyre, { StintBar } from "./Tyre";

const plus = (v: number, n = 2) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(n)}s`;
const TH = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

export default function Report({ data, slug }: { data: SessionData; slug: string }) {
  const [r, setR] = useState<RaceReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [card, setCard] = useState<CardSpec | null>(null);
  useEffect(() => {
    let live = true;
    api.report(slug).then((x) => live && setR(x)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [slug]);
  const colour = useMemo(() => distinct(data, r?.top ?? []), [data, r]);
  if (err) return <div className="mx-auto max-w-5xl p-10 text-muted">{err}</div>;
  if (!r) return <div className="p-10 text-muted"><span className="spinner mr-2" />Analysing the race…</div>;

  const D = data.drivers, win = r.top[0], N = (c: string) => D[c]?.last ?? c;
  const rank = r.pace?.ranking ?? [], quick = rank[0]?.driver, winRank = rank.findIndex((p) => p.driver === win) + 1;
  const ledByWin = r.led.find(([c]) => c === win)?.[1] ?? 0, most = r.led[0];
  const second = r.top[1], margin = second && data.finish_t[second] != null ? data.finish_t[second] - data.finish_t[win] : null;
  const stintsOf = (c: string) => (r.pace?.stints ?? []).filter((x) => x.driver === c);
  return (
    <div className="mx-auto w-full max-w-[1280px] px-6 pt-9 pb-20">
      <header className="reveal flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-[820px]">
          <h2 className="font-display text-[46px] leading-[1.04] font-bold">{headline(N, win, quick, rank.find((p) => p.driver === win)?.low ?? null, winRank, D[win]?.grid ?? null)}</h2>
          <p className="mt-4 text-[17px] leading-relaxed text-white/75">
            {N(win)} won from {TH[D[win].grid ?? 0] ?? `P${D[win].grid}`} on the grid{margin != null && margin >= 0 ? `, ${margin.toFixed(1)} seconds ahead of ${N(second)}` : ""}, after leading {ledByWin} of {data.meta.total_laps} laps.
            {most && most[0] !== win ? ` ${N(most[0])} led the most, with ${most[1]}.` : ""}{r.climbed && r.climbed.places >= 3 ? ` ${N(r.climbed.driver)} made up the most places, from P${r.climbed.grid} to P${r.climbed.result}.` : ""}
          </p>
        </div>
        <button className="btn-glass gap-2" onClick={() => setCard({ name: `${data.meta.event} ${data.meta.year} result`, draw: (g) => cardResult(g, data) })}><ShareIcon />Share the result</button>
      </header>

      <Section title="How the race unfolded" text="Each car's gap to the leader. Flat means keeping up; a drop is usually a pit stop.">
        <XYChart label="Gap to the leader by lap" height={400} width={1180} flip y0={0} yFmt={(v) => `${v}s`} xFmt={(v) => `Lap ${v}`} series={r.top.map((c) => ({ name: N(c), color: colour[c], points: (r.gaps[c] ?? []).filter((p) => p[1] < 120) as [number, number][], width: c === win ? 3.6 : 2 }))} />
        <div className="mt-7 grid gap-x-10 border-t border-white/[0.07] pt-5 md:grid-cols-2">
          {r.moments.map((m) => <a key={`${m.t}${m.title}`} href={`#/s/${slug}/replay/${Math.round(m.t - 6)}`} className="group flex items-center gap-3 rounded-lg px-2 py-1.5 no-underline hover:bg-white/[0.05]"><i className="size-2 shrink-0 rounded-full" style={{ background: MOMENT_COLOURS[m.kind] ?? "#888" }} /><span className="w-14 shrink-0 text-sm text-white/55">{m.lap ? `Lap ${m.lap}` : ""}</span><span className="text-[15px]">{m.title}</span></a>)}
        </div>
      </Section>

      {r.note && <Section title="Pace and strategy" text={r.note}><p className="text-muted">The rest of this report needs a dry race with enough clean laps.</p></Section>}

      {rank.length > 0 && (
        <Section title="Who was really quickest?" text="Everyone's pace with fuel and tyres evened out, in seconds a lap behind the best. The line is the likely range: where two overlap a lot, it's too close to call.">
          <RangeChart label="Race pace ranking" fmt={(v) => plus(v)} rows={rank.slice(0, 12).map((p) => ({ key: p.driver, text: N(p.driver), color: D[p.driver].color, v: p.gap, low: p.low, high: p.high, name: <span className="flex items-center gap-3"><Avatar {...D[p.driver]} year={data.meta.year} label={p.driver} size={30} /><span className="truncate">{N(p.driver)}</span></span> }))} />
        </Section>
      )}

      {r.strategies.length > 0 && (
        <Section title="Strategy" text="What the leaders did, and the quickest plan the model can find now the race is over. That's hindsight: nobody knew about the flags in advance, and traffic isn't counted.">
          <div className="flex flex-col gap-7">
            {r.strategies.map((x) => {
              const total = Math.max(...(data.laps[x.driver] ?? []).map((l) => l.lap), 1);
              return (
                <div key={x.driver} className="grid items-center gap-x-6 gap-y-2 md:grid-cols-[170px_1fr_150px]">
                  <span className="flex items-center gap-3"><Avatar {...D[x.driver]} year={data.meta.year} label={x.driver} size={38} /><b>{N(x.driver)}</b></span>
                  <div className="flex flex-col gap-1.5"><Bar s={x.actual} total={total} />{x.best && <div className="opacity-70" title="The model's plan, with hindsight"><Bar s={x.best.strategy} total={total} h={20} /></div>}</div>
                  <span className="text-sm text-white/65">{x.best && x.best.delta_s < -1 ? <><b className="num text-base text-text">{Math.abs(x.best.delta_s).toFixed(0)}s</b> quicker with hindsight</> : "Got it about right"}</span>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {r.model && (
        <Section title="How the tyres behaved" text="What this race's laps say about each tyre, then how each leader's tyres held up. A loss of 0.10s means every lap was a tenth slower than the one before, with fuel taken out.">
          <div className="grid gap-4 sm:grid-cols-3">
            {(["SOFT", "MEDIUM", "HARD"] as const).map((c) => {
              const few = (r.model!.laps_seen?.[c] ?? 0) < 15;
              return <div key={c} className={cn("flex items-center gap-5 rounded-2xl bg-white/[0.04] p-5", few && "opacity-50")}><Tyre c={c} size={60} /><div><div className="font-display text-xl font-bold capitalize">{c.toLowerCase()}</div>{few ? <div className="text-sm text-muted">Hardly used</div> : <><div className="text-sm text-white/75">{c === "MEDIUM" ? "The baseline" : `${plus(r.model!.compound_base_s[c] - r.model!.compound_base_s.MEDIUM)} when new`}</div><div className="text-sm text-white/75">loses {r.model!.deg_s_per_lap[c].toFixed(2)}s a lap</div></>}</div></div>;
            })}
          </div>
          <table className="mt-7 w-full text-[15px]">
            <thead><tr className="text-left text-[13px] text-muted"><th className="pb-2 font-medium">Driver</th><th className="pb-2 font-medium">Stint</th><th className="pb-2 font-medium">Laps</th><th className="pb-2 text-right font-medium">Average lap</th><th className="pb-2 text-right font-medium">Lost per lap</th></tr></thead>
            <tbody>{r.top.slice(0, 3).flatMap((c) => stintsOf(c).map((x, i) => <StintRow key={`${c}${x.stint}`} x={x} name={i === 0 ? N(c) : ""} />))}</tbody>
          </table>
        </Section>
      )}

      {r.check && (
        <Section title="Did the model see it coming?" text={`At half distance, lap ${r.check.from_lap}, Pitcom predicted the next 15 laps for every car without seeing them. Its typical miss was ${r.check.error.model.toFixed(2)} seconds, against ${r.check.error.average.toFixed(2)} for a driver's recent average.${r.check.error.model > r.check.error.average ? " So this time, the simple method won." : ""}`}>
          <XYChart label={`Predicted and actual lap times for ${N(r.check.driver)}`} height={320} width={1180} yFmt={(v) => `${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, "0")}`} xFmt={(v) => `Lap ${v}`}
            series={[{ name: `${N(r.check.driver)}, for real`, color: "#fff", points: r.check.example.map((e) => [e.lap, e.actual]), width: 3 }, { name: "Pitcom's prediction", color: "#4ea3ff", points: r.check.example.map((e) => [e.lap, e.model]), dash: true, width: 3 }, { name: "Recent average", color: "#7d7d90", points: r.check.example.map((e) => [e.lap, e.average]), dash: true }]} />
          <p className="mt-4 text-sm text-muted">One race proves little. <a href="#/model" className="text-text">See how it did over every race</a>.</p>
        </Section>
      )}
      {card && <ShareCard card={card} onClose={() => setCard(null)} />}
    </div>
  );
}

/** Says only what the pace numbers support: `low` is the bottom of the winner's likely range. */
function headline(N: (c: string) => string, win: string, quick: string | undefined, low: number | null, winRank: number, grid: number | null) {
  if (!quick || !winRank || low == null) return `${N(win)} wins`;
  if (winRank === 1) return grid === 1 ? `${N(win)} had the pace, and used it` : `${N(win)} came through with the quickest car`;
  if (low > 0) return `${N(win)} won without the quickest car`;
  return `${N(win)} won a race too close to call on pace`;
}

/** Team-mates share a colour, so the second gets a lighter one. */
function distinct(d: SessionData, codes: string[]): Record<string, string> {
  const used = new Set<string>(), out: Record<string, string> = {};
  for (const c of codes) { const col = d.drivers[c].color; out[c] = used.has(col) ? `color-mix(in srgb, ${col} 45%, white)` : col; used.add(col); }
  return out;
}

function Bar({ s, total, h = 30 }: { s: Strategy; total: number; h?: number }) {
  const e = [0, ...s.stops.map((x) => x.lap), total];
  return <StintBar height={h} total={total} stints={[s.start, ...s.stops.map((x) => x.compound)].map((c, i) => ({ c, from: e[i], to: e[i + 1] }))} />;
}

function StintRow({ x, name }: { x: StintPace; name: string }) {
  return (
    <tr className={name ? "border-t border-white/10" : ""}>
      <td className="py-2 font-semibold">{name}</td>
      <td className="py-2"><span className="inline-flex items-center gap-2.5"><Tyre c={x.compound} size={22} /><span className="capitalize">{x.compound.toLowerCase()}</span></span></td>
      <td className="num py-2 text-white/75">{x.start}–{x.end}</td>
      <td className="num py-2 text-right">{Math.floor(x.pace / 60)}:{(x.pace % 60).toFixed(3).padStart(6, "0")}</td>
      <td className="num py-2 text-right" style={{ color: x.slope != null && x.slope > 0.15 ? tyre("SOFT").color : undefined }} title={x.slope_low != null ? `Likely between ${plus(x.slope_low)} and ${plus(x.slope_high!)}` : undefined}>{x.slope == null ? "–" : plus(x.slope)}</td>
    </tr>
  );
}

function Section({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return <section className="mt-14"><h3 className="font-display text-[30px] font-bold">{title}</h3><p className="mt-2 mb-6 max-w-[760px] text-[16px] leading-relaxed text-white/70">{text}</p><div className="surface p-7">{children}</div></section>;
}
