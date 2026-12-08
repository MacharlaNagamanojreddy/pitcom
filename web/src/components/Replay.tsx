import { cn } from "../lib/cn";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { carStates, type CarState, endTime, fmtClock, leaderLap, startTime, STATUS, statusAt, weatherAt } from "../lib/replay";
import type { Moment, SessionData } from "../lib/types";
import { api } from "../lib/api";
import { cardMoment, cardResult } from "../lib/paint";
import Moments from "./Moments";
import { ClipDialog, ShareCard, type CardSpec } from "./Share";
import { undercuts } from "../lib/insights";
import { lessonFor } from "../lib/lessons";
import { Subtitle, useCommentary } from "./Commentary";
import { LearnChip, wasSeen } from "./Learn";
import Broadcast from "./Broadcast";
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

export default function Replay({ data, slug, ai, active, watch, at }: { data: SessionData; slug: string; ai: boolean; active: boolean; watch: Watch | null; at: number | null }) {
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
  const [speed, setSpeed] = useState(4);
  const [focus, setFocus] = useState<string | null>(null);
  const [side, setSide] = useState<"moments" | "engineer" | "driver" | "control">("moments");
  const tRef = useRef(t);
  tRef.current = t;
  const t1 = endTime(data);

  const play = (on: boolean) => {
    if (on && tRef.current >= t1 - 0.05) setT(initialTime(data));   // at the end: start again
    setPlaying(on);
  };
  useEffect(() => { if (!active) setPlaying(false); }, [active]);
  useEffect(() => {
    if (!watch) return;
    setPair(watch.pair); setFocus(null); setSpeed(2); setT(Math.min(t1, watch.t)); setPlaying(true);
  }, [watch, t1]);
  useEffect(() => { if (at != null) { setT(Math.max(startTime(data), Math.min(t1, at))); setSpeed(1); setPlaying(true); } }, [at, data, t1]);
  const [talk, setTalk] = useState(false);
  const com = useCommentary({ data, slug, moments, t, playing: playing && active, speed, ai, on: talk });
  const cuts = useMemo(() => undercuts(data), [data]);
  const lesson = useMemo(() => {
    const u = cuts.find((x) => t >= x.t && t < x.t + 14);
    if (u && !wasSeen("undercut")) return "undercut";
    const m = (moments ?? []).find((x) => x.score >= 3 && t >= x.t + 1 && t < x.t + 14 && lessonFor(x) && !wasSeen(lessonFor(x)!));
    return m ? lessonFor(m) : null;
  }, [cuts, moments, Math.floor(t)]);
  const jump = (m: Moment) => { setSpeed(2); setT(Math.max(startTime(data), m.t - 6)); setPlaying(true); };
  const name = (what: string) => `${data.meta.event} ${data.meta.year} ${what}`;
  const shareResult = () => { setPlaying(false); setCard({ name: name("result"), draw: (g) => cardResult(g, data) }); };
  const openClip = (moment: Moment | null) => { setPlaying(false); setClip({ moment }); };

  // Playback clock.
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      // The start-light sequence always plays in real time so it feels like the real thing.
      const inStart = data.meta.race && tRef.current >= -7 && tRef.current < 1.5;
      const next = Math.min(t1, tRef.current + dt * (inStart ? 1 : speed));
      setT(next);
      if (next >= t1) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, t1, data]);

  // Keyboard shortcuts.
  useEffect(() => {
    if (!active) return;
    const on = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement).tagName)) return;
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.code === "Space") play(!playing);
      else if (e.code === "ArrowRight") setT((x) => Math.min(t1, x + (e.shiftKey ? 60 : 10)));
      else if (e.code === "ArrowLeft") setT((x) => Math.max(startTime(data), x - (e.shiftKey ? 60 : 10)));
      else if (e.code === "ArrowUp") setSpeed((s) => SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(s) + 1)]);
      else if (e.code === "ArrowDown") setSpeed((s) => SPEEDS[Math.max(0, SPEEDS.indexOf(s) - 1)]);
      else if (e.code === "Escape") { setFocus(null); setPair(null); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [data, t1, active, playing]);

  const closeCard = useCallback(() => setCard(null), []);
  const closeClip = useCallback(() => setClip(null), []);
  const cars = useMemo(() => carStates(data, t), [data, t]);
  const status = statusAt(data, t);
  const st = STATUS[status] ?? STATUS["1"];
  const w = weatherAt(data, t);
  const m = data.meta;
  const seg = m.segments.find((s) => t >= s.start - 60 && t <= s.end + 60);

  const pickFocus = (c: string | null) => {
    setPair(null);
    setFocus((f) => (f === c ? null : c));
    if (c) setSide("driver");
  };

  const sideTab = (id: typeof side, label: string) => (
    <button
      onClick={() => setSide(id)}
      className={cn(
        "flex-1 border-b-2 px-1.5 py-2.5 text-[13px] font-semibold transition-colors",
        side === id ? "border-accent text-text" : "border-transparent text-muted hover:text-text",
      )}
    >{label}</button>
  );

  return (
    <div className="flex h-[calc(100vh-128px)] min-h-[560px] flex-col gap-2.5 px-3.5 pt-2.5 pb-3 max-lg:h-auto">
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
        <button aria-pressed={talk} onClick={() => setTalk(!talk)} className={cn("ml-2 rounded-full px-4 py-1.5 text-[13px] font-semibold transition-colors", talk ? "bg-white text-black" : "bg-white/10 hover:bg-white/20")}>{talk ? "Commentary on" : "Commentary"}</button>
        {talk && (
          <select aria-label="Commentary voice" className="field py-1 text-xs" value={com.voice} onChange={(e) => com.setVoice(e.target.value)}>
            {com.list.map((v) => <option key={v.name} value={v.name}>{v.name.replace(/\s*\(English.*?\)/, "")}</option>)}
            <option value="off">Subtitles only</option>
          </select>
        )}
        <div className="flex-1" />
        {w && (
          <div className="flex gap-3 text-xs text-muted max-md:hidden">
            <span title="Air temperature">Air <b className="font-semibold text-text">{w.air}°</b></span>
            {w.track > 0 && <span title="Track temperature">Track <b className="font-semibold text-text">{w.track}°</b></span>}
            <span title="Humidity">Humidity <b className="font-semibold text-text">{w.humidity}%</b></span>
            <span title="Wind">Wind <b className="font-semibold text-text">{w.wind} m/s</b></span>
            {w.rain && <span className="font-extrabold text-sky-400">RAIN</span>}
          </div>
        )}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[322px_1fr_360px] gap-2.5 max-xl:grid-cols-[300px_1fr_300px] max-lg:grid-cols-1">
        <Tower data={data} cars={cars} focus={focus} onPick={pickFocus} />
        <div className="relative min-h-0 overflow-hidden rounded-2xl bg-[radial-gradient(90%_80%_at_50%_40%,#22222b,#121217_60%,#0d0d11)] ring-1 ring-white/[0.07] max-lg:h-[420px]">
          <TrackMap data={data} cars={cars} t={t} focus={focus} pair={pair} onPick={pickFocus} status={status} />
          <Subtitle line={com.now} lift={!!pair} />
          <LearnChip id={lesson} />
          {pair && <PairBar data={data} cars={cars} pair={pair} onClose={() => setPair(null)} />}
          <Broadcast data={data} t={t} cars={cars} status={status} onShare={shareResult} />
        </div>
        <aside className="flex min-h-0 flex-col overflow-hidden rounded-2xl bg-panel ring-1 ring-white/[0.07] max-lg:h-[520px]">
          <div className="flex border-b border-line">
            {sideTab("moments", "Moments")}
            {sideTab("engineer", "Engineer")}
            {sideTab("driver", "Driver")}
            {sideTab("control", "Control")}
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            {side === "moments" && <Moments data={data} moments={moments} err={momentsErr} t={t} onJump={jump} onShareResult={shareResult} onHighlights={() => openClip(null)} onClip={openClip} onShare={(m) => { setPlaying(false); setCard({ name: name(m.title), draw: (g) => cardMoment(g, data, m) }); }} />}
            <Engineer data={data} slug={slug} t={t} playing={playing} focus={focus} ai={ai} hidden={side !== "engineer"} />
            {side === "driver" && <DriverPanel data={data} slug={slug} t={t} cars={cars} focus={focus} onPick={pickFocus} />}
            {side === "control" && <RaceControl data={data} t={t} />}
          </div>
        </aside>
      </div>

      <Transport data={data} t={t} setT={setT} playing={playing} setPlaying={play} speed={speed} setSpeed={setSpeed} moments={moments} />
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
