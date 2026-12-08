import { useEffect, useMemo, useRef, useState } from "react";
import { battle, bestPair } from "../lib/battle";
import { cn } from "../lib/cn";
import { cardBattle, drawBattle, loadFonts } from "../lib/paint";
import { driverPic } from "../lib/teams";
import type { SessionData } from "../lib/types";
import { useSize } from "../lib/useSize";
import { Avatar, Pic, teamBackdrop } from "./Pic";
import { ShareCard, ShareIcon, type CardSpec } from "./Share";

export default function BattleView({ data, onWatch }: { data: SessionData; onWatch: (pair: [string, string], t: number) => void }) {
  const codes = useMemo(() => Object.keys(data.drivers).filter((c) => (data.laps[c] ?? []).length > 1).sort((a, b) => (data.drivers[a].result ?? 99) - (data.drivers[b].result ?? 99)), [data]);
  const first = useMemo(() => bestPair(data), [data]);
  const [a, setA] = useState(first[0]);
  const [b, setB] = useState(first[1]);
  const [hover, setHover] = useState<number | null>(null);
  const [card, setCard] = useState<CardSpec | null>(null);
  const bt = useMemo(() => battle(data, a, b), [data, a, b]);
  const cv = useRef<HTMLCanvasElement>(null);
  const size = useSize(cv);
  const geo = useRef<{ L: number; R: number }>({ L: 0, R: 1 });

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    let live = true;
    loadFonts().then(() => {
      if (!live) return;
      const dpr = window.devicePixelRatio || 1;
      c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr;
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, c.width, c.height);
      geo.current = drawBattle(g, data, bt, { x: 0, y: 0, w: c.width, h: c.height }, dpr * 0.95, hover);
    });
    return () => { live = false; };
  }, [data, bt, hover, size]);

  const pick = (set: (c: string) => void, other: string, swap: () => void) => (c: string) => (c === other ? swap() : set(c));
  const swap = () => { setA(b); setB(a); };
  const lapAt = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const f = ((e.clientX - r.left) * dpr - geo.current.L) / (geo.current.R - geo.current.L);
    const l0 = bt.laps[0]?.lap ?? 1, l1 = bt.laps[bt.laps.length - 1]?.lap ?? 1;
    return Math.round(Math.max(l0, Math.min(l1, l0 + f * (l1 - l0))));
  };
  const lapStart = (lap: number) => Math.max(0, (data.laps[a]?.find((l) => l.lap === lap)?.start_t ?? 0));
  const h = hover != null ? bt.laps.find((l) => l.lap === hover) : null;
  const fights = bt.swaps.filter((s) => !s.pit);

  return (
    <div className="mx-auto w-full max-w-[1500px] p-4">
      <div className="relative mb-4 grid grid-cols-2 overflow-hidden rounded-2xl ring-1 ring-white/10">
        {([[a, setA, b, "left"], [b, setB, a, "right"]] as const).map(([code, set, other, side]) => {
          const d = data.drivers[code];
          return (
            <section key={side} className="relative h-[200px] overflow-hidden" style={teamBackdrop(d.color, side === "left" ? 120 : 240)}>
              <div className="carbon absolute inset-0" />
              <Pic src={driverPic(d.first, d.last, d.team, data.meta.year)} className={cn("absolute top-3 w-[230px] max-w-none", side === "left" ? "right-[10%]" : "left-[10%]")} />
              <div className={cn("absolute inset-0", side === "left" ? "bg-gradient-to-r" : "bg-gradient-to-l", "from-black/65 to-transparent")} />
              <div className={cn("absolute inset-y-6 flex flex-col justify-end", side === "left" ? "left-7" : "right-7 items-end text-right")}>
                <div className="text-[15px] text-white/75">{d.first}</div>
                <div className="font-display text-4xl leading-none font-bold">{d.last}</div>
                <select aria-label={side === "left" ? "First driver" : "Second driver"} className="pill-select mt-3 bg-black/40" value={code} onChange={(e) => pick(set, other, swap)(e.target.value)}>
                  {codes.map((c) => <option key={c} value={c}>{data.drivers[c].name}</option>)}
                </select>
              </div>
            </section>
          );
        })}
        <span className="pointer-events-none absolute top-1/2 left-1/2 flex size-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white font-display text-3xl font-bold text-black">v</span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <section className="panel">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="section-title mb-0">Gap, lap by lap</h3>
            <span className="num text-sm text-muted">{h ? `Lap ${h.lap}: ${h.gap >= 0 ? a : b} ahead by ${Math.abs(h.gap).toFixed(1)}s` : "Click a lap to watch it"}</span>
          </div>
          {bt.laps.length > 1 ? (
            <canvas ref={cv} className="block h-[400px] w-full cursor-pointer" onMouseMove={(e) => setHover(lapAt(e))} onMouseLeave={() => setHover(null)} onClick={(e) => onWatch([a, b], lapStart(lapAt(e)))} />
          ) : <p className="py-10 text-center text-muted">These two didn't complete enough laps to compare.</p>}
        </section>
        <section className="panel flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2.5"><Avatar {...data.drivers[a]} year={data.meta.year} label={a.slice(0, 2)} size={40} /><b className="font-display text-4xl">{bt.aheadA}</b></span>
            <span className="text-sm text-muted">laps ahead</span>
            <span className="flex items-center gap-2.5"><b className="font-display text-4xl">{bt.aheadB}</b><Avatar {...data.drivers[b]} year={data.meta.year} label={b.slice(0, 2)} size={40} /></span>
          </div>
          <div className="flex justify-between border-t border-white/[0.07] pt-3 text-sm"><span className="text-muted">Closest</span><b>{Number.isFinite(bt.closest.gap) ? `${bt.closest.gap.toFixed(1)}s on lap ${bt.closest.lap}` : "–"}</b></div>
          <div className="flex justify-between text-sm"><span className="text-muted">Swapped places</span><b>{bt.swaps.length === 0 ? "never" : `${fights.length} on track, ${bt.swaps.length - fights.length} around stops`}</b></div>
          <div className="mt-auto flex flex-col gap-2">
            <button className="btn-solid justify-center" onClick={() => onWatch([a, b], Math.max(0, lapStart(fights[0]?.lap ?? bt.closest.lap)))}>Watch them race</button>
            <button className="btn-glass justify-center gap-2" disabled={bt.laps.length < 2} onClick={() => setCard({ name: `${data.meta.event} ${data.meta.year} ${a} v ${b}`, draw: (g) => cardBattle(g, data, bt) })}><ShareIcon />Share this battle</button>
          </div>
        </section>
      </div>
      {card && <ShareCard card={card} onClose={() => setCard(null)} />}
    </div>
  );
}
