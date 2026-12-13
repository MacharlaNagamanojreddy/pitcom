import { cn } from "../lib/cn";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { carStates, type CarState, type Fight, endTime, fights, fmtClock, leaderLap, startTime, STATUS, statusAt, weatherAt } from "../lib/replay";
import type { Moment, SessionData } from "../lib/types";
import { api } from "../lib/api";
import { cardMoment, cardResult } from "../lib/paint";
import Moments from "./Moments";
import { ClipDialog, ShareCard, type CardSpec } from "./Share";
import Broadcast from "./Broadcast";
import Ghost from "./Ghost";
import Radio, { useCalls } from "./Radio";
import WhatIfPanel, { WhatIfBar, type Ask } from "./WhatIfPanel";
import { parseWhatIf, type WhatIf } from "../lib/whatif";
import DriverPanel from "./DriverPanel";
import Engineer from "./Engineer";
import RaceControl from "./RaceControl";
import Tower from "./Tower";
import TrackMap from "./TrackMap";
import Transport from "./Transport";

export const SPEEDS = [0.5, 1, 2, 4, 8, 16, 32, 64];

function initialTime(d: SessionData) {
  return d.meta.race ? -5 : startTime(d);
}

export interface Watch { pair: [string, string]; t: number; n: number }

export default function Replay({ data, slug, ai, active, watch, autoplay, ghostOpen }: { data: SessionData; slug: string; ai: boolean; active: boolean; watch: Watch | null; autoplay: boolean; ghostOpen: boolean }) {
  const [moments, setMoments] = useState<Moment[] | null>(null);
  const [momentsErr, setMomentsErr] = useState<string | null>(null);
  const [pair, setPair] = useState<[string, string] | null>(null);
  const [card, setCard] = useState<CardSpec | null>(null);
  const [clip, setClip] = useState<{ moment: Moment | null } | null>(null);
  useEffect(() => {
    let live = true;
    api.moments(slug).then((r) => live && setMoments(r.moments)).catch((e) => live && setMomentsErr(`Couldn't find the moments. ${e.message}`));
    return () => { live = false; };
  }, [slug]);
  const [t, setT] = useState(() => initialTime(data));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [focus, setFocus] = useState<string | null>(null);
  const [side, setSide] = useState<"moments" | "engineer" | "driver" | "control" | "whatif">("engineer");
  const [panel, setPanel] = useState(!data.meta.race);
  const [cam, setCam] = useState<"track" | "driver" | "battle">("track");
  const pole = useMemo(() => Object.keys(data.drivers).find((c) => data.drivers[c].grid === 1) ?? Object.keys(data.drivers)[0], [data]);
  const [radioCode, setRadioCode] = useState(pole);
  const radio = useCalls(data, slug, radioCode, ai);
  const [sim, setSim] = useState<WhatIf | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [ghost, setGhost] = useState(ghostOpen);
  useEffect(() => { if (ghostOpen) setGhost(true); }, [ghostOpen]);
  // The clock runs every frame and the track draws from it; React only hears about it ten times a second.
  const clock = useRef(t);
  const t1 = endTime(data);
  const seek = useCallback((v: number) => { clock.current = Math.max(startTime(data), Math.min(endTime(data), v)); setT(clock.current); }, [data]);

  const play = (on: boolean) => {
    if (on && clock.current >= t1 - 0.05) seek(initialTime(data));   // at the end: start again
    setPlaying(on);
  };
  useEffect(() => { if (!active) setPlaying(false); }, [active]);
  useEffect(() => { if (autoplay) setPlaying(true); }, [autoplay]);
  useEffect(() => { if (ghost) setPlaying(false); }, [ghost]);
  useEffect(() => {
    if (!watch) return;
    setPair(watch.pair); setFocus(null); setCam("battle"); setSpeed(2); seek(watch.t); setPlaying(true);
  }, [watch, seek]);
  const jump = (m: Moment) => { setSpeed(2); seek(m.t - 6); setPlaying(true); };
  const name = (what: string) => `${data.meta.event} ${data.meta.year} ${what}`;
  const shareResult = () => { setPlaying(false); setCard({ name: name("result"), draw: (g) => cardResult(g, data) }); };
  const openClip = (moment: Moment | null) => { setPlaying(false); setClip({ moment }); };

  // Playback clock.
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now(), told = 0;
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      // The start-light sequence always plays in real time so it feels like the real thing.
      const inStart = data.meta.race && clock.current >= -7 && clock.current < 1.5;
      const next = Math.min(t1, clock.current + dt * (inStart ? 1 : speed));
      clock.current = next;
      if (now - told > 95 || next >= t1) { told = now; setT(next); }
      if (next >= t1) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, t1, data]);

  // Keyboard shortcuts.
  useEffect(() => {
    if (!active || ghost) return;
    const on = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement).tagName)) return;
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.code === "Space") play(!playing);
      else if (e.code === "ArrowRight") seek(clock.current + (e.shiftKey ? 60 : 10));
      else if (e.code === "ArrowLeft") seek(clock.current - (e.shiftKey ? 60 : 10));
      else if (e.code === "ArrowUp") setSpeed((s) => SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(s) + 1)]);
      else if (e.code === "ArrowDown") setSpeed((s) => SPEEDS[Math.max(0, SPEEDS.indexOf(s) - 1)]);
      else if (e.code === "Escape") { setFocus(null); setPair(null); setCam("track"); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [data, t1, active, playing, ghost, seek]);

  const closeCard = useCallback(() => setCard(null), []);
  const closeClip = useCallback(() => setClip(null), []);
  const cars = useMemo(() => carStates(data, t), [data, t]);
  const close = useMemo(() => fights(data, cars, t), [data, cars, t]);
  const hot = useMemo(() => new Set(close.flatMap((f) => [f.ahead, f.behind])), [close]);
  const passes = useMemo(() => data.events.filter((e) => e.kind === "overtake" && e.t > 60), [data]);
  const flash = useMemo(() => {
    const out: Record<string, "up" | "down"> = {};
    for (const e of passes) if (t >= e.t && t - e.t < 2 * Math.max(1, speed)) { out[e.drivers[0]] = "up"; out[e.drivers[1]] = "down"; }
    return out;
  }, [passes, t, speed]);
  // The battle camera stays with a fight until it breaks up.
  const fight = useRef<Fight | null>(null);
  if (cam === "battle" && !pair) {
    const was = fight.current, still = was && fights(data, cars, t, 1.6).find((f) => [f.ahead, f.behind].sort().join() === [was.ahead, was.behind].sort().join());
    fight.current = still ?? close[0] ?? null;
  }
  const follow = useMemo(() => cam === "driver" ? [focus ?? radioCode] : cam === "battle" ? pair ?? (fight.current ? [fight.current.ahead, fight.current.behind] : []) : [], [cam, focus, radioCode, pair, fight.current?.ahead, fight.current?.behind]);
  const openSide = (id: typeof side) => { if (panel && side === id) setPanel(false); else { setSide(id); setPanel(true); } };
  const askWhatIf = (q: string) => {
    const w = data.meta.race ? parseWhatIf(q, data, focus ?? radioCode, (c) => cars.find((x) => x.code === c)?.lap ?? 1) : null;
    if (!w) return false;
    setPlaying(false); setSim(null); setAsk((a) => ({ ...w, n: (a?.n ?? 0) + 1 })); setSide("whatif"); setPanel(true);
    return true;
  };
  const runSim = (w: WhatIf) => {
    setSim(w); setAsk(null);
    const at = (w.ends.get(w.lap - 1) ?? w.from) - 3;
    if (clock.current > (data.laps[w.code].find((l) => l.lap === w.lap)?.end_t ?? Infinity)) seek(at);   // change is in the past: go back to it
    setPlaying(true);
  };
  const status = statusAt(data, t);
  const st = STATUS[status] ?? STATUS["1"];
  const w = weatherAt(data, t);
  const m = data.meta;
  const seg = m.segments.find((s) => t >= s.start - 60 && t <= s.end + 60);

  const pickFocus = (c: string | null) => {
    setPair(null);
    setFocus((f) => (f === c ? null : c));
    if (c && panel) setSide("driver");
  };

  const sideTab = (id: typeof side, label: string) => (
    <button
      onClick={() => openSide(id)}
      className={cn(
        "rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors",
        panel && side === id ? "bg-white text-black" : "bg-white/[0.08] text-white/80 hover:bg-white/15",
      )}
    >{label}</button>
  );

  return (
    <div className="relative flex h-[calc(100vh-128px)] min-h-[560px] flex-col gap-2.5 bg-[radial-gradient(75%_75%_at_55%_40%,#22222b,#121217_60%,#0b0b0f)] px-3.5 pt-2.5 pb-3">
      <div className="flex items-center gap-3">
        {m.race ? (
          <div className="display text-sm tracking-wider text-muted">
            LAP <b className="mx-0.5 text-[22px] text-text">{t < 0 ? 0 : leaderLap(data, cars)}</b><span className="text-dim">/{m.total_laps}</span>
          </div>
        ) : (
          <div className="display text-[22px]">{seg ? seg.name : m.kind.toUpperCase()}</div>
        )}
        <div className={cn("rounded-lg px-2.5 py-1 text-[11px] font-black tracking-[0.12em]", FLAG_STYLE[st.cls] ?? FLAG_STYLE.green)}>{st.label}</div>
        <div className="num text-[15px] text-muted">{t < 0 && m.race ? "LIGHTS OUT IN " + fmtClock(-t).slice(2) : fmtClock(m.race ? t : t - startTime(data))}</div>
        <div className="flex-1" />
        {w && (
          <div className="flex gap-3 text-xs text-muted max-2xl:hidden">
            <span title="Air temperature">Air <b className="font-semibold text-text">{w.air}°</b></span>
            {w.track > 0 && <span title="Track temperature">Track <b className="font-semibold text-text">{w.track}°</b></span>}
            <span title="Humidity">Humidity <b className="font-semibold text-text">{w.humidity}%</b></span>
            <span title="Wind">Wind <b className="font-semibold text-text">{w.wind} m/s</b></span>
            {w.rain && <span className="font-extrabold text-sky-400">RAIN</span>}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-1.5">
          {sideTab("engineer", "Ask engineer")}
          {m.race && <button aria-pressed={panel && side === "whatif"} className={cn("rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors", panel && side === "whatif" ? "bg-white text-black" : "bg-accent text-white hover:bg-accent2")} onClick={() => { if (!(panel && side === "whatif")) setPlaying(false); setAsk(null); openSide("whatif"); }}>What if?</button>}
          {sideTab("moments", "Moments")}
          {sideTab("driver", "Telemetry")}
          <button className="rounded-full bg-white/[0.08] px-3.5 py-1.5 text-[13px] font-semibold text-white/80 hover:bg-white/15" onClick={() => setGhost(true)}>Ghost lap</button>
          {sideTab("control", "Race control")}
        </div>
      </div>

      <div className={cn("grid min-h-0 flex-1 gap-2.5", panel ? "grid-cols-[306px_minmax(0,1fr)_360px] max-xl:grid-cols-[290px_minmax(0,1fr)_320px]" : "grid-cols-[306px_minmax(0,1fr)]")}>
        <Tower data={data} cars={cars} focus={focus} onPick={pickFocus} hot={hot} flash={flash} />
        <div className="relative min-h-0 overflow-hidden">
          <TrackMap data={data} cars={cars} clock={clock} focus={focus} pair={pair} follow={follow} fights={close} flash={flash} ghost={sim} active={active && !ghost} onPick={pickFocus} status={status} />
          <div className="absolute top-3 left-3 z-10 flex rounded-full bg-black/55 p-1 text-[13px] ring-1 ring-white/10 backdrop-blur-xl" role="group" aria-label="Camera">
            {([["track", "Whole track"], ["driver", `Follow ${focus ?? radioCode}`], ...(m.race ? [["battle", "Battles"]] : [])] as [typeof cam, string][]).map(([id, l]) => (
              <button key={id} aria-pressed={cam === id} className={cn("rounded-full px-3 py-1 font-semibold transition-colors", cam === id ? "bg-white text-black" : "text-white/70 hover:text-white")} onClick={() => { setCam(id); if (id !== "battle") setPair(null); }}>{l}</button>
            ))}
          </div>
          {cam === "battle" && !follow.length && <div className="absolute top-14 left-3 z-10 rounded-full bg-black/55 px-3 py-1 text-[13px] text-white/70">No cars within a second right now</div>}
          {sim && <WhatIfBar data={data} w={sim} t={t} onClear={() => setSim(null)} />}
          {m.race && <Radio data={data} list={radio} code={radioCode} setCode={setRadioCode} t={t} playing={playing && active} />}
          {pair && <PairBar data={data} cars={cars} pair={pair} onClose={() => setPair(null)} />}
          <Broadcast data={data} t={t} cars={cars} status={status} onShare={shareResult} />
        </div>
        <aside className={cn("flex min-h-0 flex-col overflow-hidden rounded-2xl bg-panel ring-1 ring-white/[0.07]", !panel && "hidden")}>
          <div className="flex min-h-0 flex-1 flex-col">
            {side === "moments" && <Moments data={data} moments={moments} err={momentsErr} t={t} onJump={jump} onShareResult={shareResult} onHighlights={() => openClip(null)} onClip={openClip} onShare={(m) => { setPlaying(false); setCard({ name: name(m.title), draw: (g) => cardMoment(g, data, m) }); }} />}
            <Engineer data={data} slug={slug} t={t} focus={focus ?? (m.race ? radioCode : null)} radio={radio} hidden={side !== "engineer"} onWhatIf={askWhatIf} />
            {side === "whatif" && <WhatIfPanel data={data} slug={slug} cars={cars} start={focus ?? radioCode} ask={ask} current={sim} onRun={runSim} onClear={() => setSim(null)} />}
            {panel && side === "driver" && <DriverPanel data={data} slug={slug} t={t} cars={cars} focus={focus} onPick={pickFocus} />}
            {side === "control" && <RaceControl data={data} t={t} />}
          </div>
        </aside>
      </div>

      <Transport data={data} t={t} setT={seek} playing={playing} setPlaying={play} speed={speed} setSpeed={setSpeed} moments={moments} />
      {ghost && (
        <div className="absolute inset-0 z-30 overflow-y-auto bg-bg/95 backdrop-blur-xl">
          <div className="sticky top-0 z-10 flex items-center justify-between bg-bg/90 px-5 py-3"><h2 className="font-display text-xl font-bold">Ghost lap</h2><button className="btn" onClick={() => { setGhost(false); if (ghostOpen) location.hash = `#/s/${slug}/replay`; }}>Back to the race</button></div>
          <Ghost data={data} slug={slug} />
        </div>
      )}
      {card && <ShareCard card={card} onClose={closeCard} />}
      {clip && <ClipDialog data={data} moments={moments ?? []} at={t} moment={clip.moment} onClose={closeClip} />}
    </div>
  );
}

const FLAG_STYLE: Record<string, string> = {
  green: "bg-emerald-950 text-emerald-300",
  yellow: "bg-yellow-950 text-flag",
  sc: "bg-flag text-black",
  red: "bg-accent text-white",
};

/** Who's ahead and by how much, while watching two drivers race. */
function PairBar({ data, cars, pair, onClose }: { data: SessionData; cars: CarState[]; pair: [string, string]; onClose: () => void }) {
  const [p, q] = pair.map((c) => cars.find((x) => x.code === c)!).sort((x, y) => x.pos - y.pos);
  const gap = p.gap != null && q.gap != null && p.gap >= 0 && q.gap >= 0 ? `${Math.max(0, q.gap - p.gap).toFixed(1)}s` : "";
  return (
    <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-4 rounded-full bg-black/70 py-2 pr-3 pl-5 ring-1 ring-white/10 backdrop-blur-xl">
      {[p, q].map((c, i) => (
        <span key={c.code} className={cn("flex items-center gap-2 font-display text-lg font-bold", i && "order-3")}><i className="h-5 w-1 rounded-full" style={{ background: data.drivers[c.code].color }} />P{c.pos} {c.code}</span>
      ))}
      <span className="num order-2 text-sm text-white/75">{gap}</span>
      <button className="order-4 px-1.5 text-lg text-white/60 hover:text-white" onClick={onClose} aria-label="Stop following these two">×</button>
    </div>
  );
}
