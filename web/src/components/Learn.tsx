import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { LESSONS, type Lesson, type RealMoment } from "../lib/lessons";
import { drawMap, drawTower, loadFonts } from "../lib/paint";
import type { SessionData } from "../lib/types";
import Diagram from "./Diagram";
import { teamBackdrop } from "./Pic";

export function markSeen(id: string) { try { localStorage.setItem(`pitcom.learn.${id}`, "1"); } catch { /* fine */ } }
export function wasSeen(id: string) { try { return !!localStorage.getItem(`pitcom.learn.${id}`); } catch { return false; } }

export default function Learn({ id }: { id: string | null }) {
  const l = LESSONS.find((x) => x.id === id);
  if (l) return <LessonPage key={l.id} l={l} />;
  return (
    <main className="mx-auto w-full max-w-[1520px] px-8 pt-10 pb-16">
      <div className="reveal mb-8 max-w-2xl">
        <h1 className="page-title">New to racing?</h1>
        <p className="mt-3 text-[16px] text-white/65">Eight short lessons, with real moments from real races. Start anywhere.</p>
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {LESSONS.map((x, i) => (
          <a key={x.id} href={`#/learn/${x.id}`} className="reveal group relative flex h-[270px] flex-col justify-end overflow-hidden rounded-[22px] p-6 no-underline ring-1 ring-white/10" style={{ ...teamBackdrop(x.color, 150), animationDelay: `${i * 50}ms` }}>
            <div className="carbon absolute inset-0" />
            <div className="absolute inset-x-5 top-5 h-[130px] opacity-90"><Diagram id={x.id} step={1} still /></div>
            <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/85 to-transparent" />
            <h2 className="relative font-display text-2xl leading-tight font-bold">{x.title}</h2>
            <div className="relative mt-1 text-sm text-white/65">{x.mins} {x.mins === 1 ? "minute" : "minutes"}</div>
          </a>
        ))}
      </div>
    </main>
  );
}

function LessonPage({ l }: { l: Lesson }) {
  const [step, setStep] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const total = l.steps.length + (l.real ? 1 : 0) + 1;
  const real = !!l.real && step === l.steps.length, quiz = step === total - 1;
  const next = LESSONS[(LESSONS.indexOf(l) + 1) % LESSONS.length];
  useEffect(() => { markSeen(l.id); }, [l.id]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (["INPUT", "SELECT"].includes((e.target as HTMLElement).tagName)) return;
      if (e.key === "ArrowRight") setStep((s) => Math.min(total - 1, s + 1));
      else if (e.key === "ArrowLeft") setStep((s) => Math.max(0, s - 1));
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [total]);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-70px)] w-full max-w-[1240px] flex-col px-8 pt-8 pb-10">
      <div className="flex items-center gap-5">
        <a href="#/learn" className="text-sm text-white/65 no-underline hover:text-white">‹ All lessons</a>
        <div className="flex flex-1 gap-1.5">{Array.from({ length: total }, (_, i) => <button key={i} aria-label={`Step ${i + 1}`} onClick={() => setStep(i)} className="h-1.5 flex-1 rounded-full transition-colors" style={{ background: i <= step ? l.color : "rgba(255,255,255,.14)" }} />)}</div>
      </div>

      <div className="flex flex-1 items-center py-8">
        {quiz ? (
          <section key="quiz" className="reveal mx-auto w-full max-w-2xl">
            <h1 className="font-display text-[44px] leading-tight font-bold">{l.quiz.q}</h1>
            <div className="mt-8 flex flex-col gap-3">
              {l.quiz.options.map((o, i) => {
                const right = i === l.quiz.right, chosen = pick === i;
                return (
                  <button key={o} disabled={pick != null} onClick={() => setPick(i)} className={cn("flex items-center justify-between rounded-2xl px-6 py-5 text-left text-xl font-semibold transition-colors disabled:cursor-default", pick == null ? "bg-white/[0.07] hover:bg-white/[0.14]" : right ? "bg-good text-black" : chosen ? "bg-white/[0.14] text-white/80" : "bg-white/[0.04] text-white/40")}>
                    {o}{pick != null && right && <span className="text-base">Correct</span>}{chosen && !right && <span className="text-base font-normal">Not quite</span>}
                  </button>
                );
              })}
            </div>
            <p className="mt-6 min-h-14 text-lg text-white/75">{pick != null && l.quiz.why}</p>
          </section>
        ) : real && l.real ? <RealOne l={l} /> : (
          <section key={step} className="reveal grid w-full items-center gap-12 lg:grid-cols-[1fr_1.15fr]">
            <div>
              <div className="text-[15px] text-white/60">{l.title}</div>
              <h1 className="mt-2 font-display text-[50px] leading-[1.02] font-bold">{l.steps[step].head}</h1>
              <p className="mt-5 text-[20px] leading-relaxed text-white/80">{l.steps[step].text}</p>
            </div>
            <div className="surface h-[400px] p-8"><Diagram id={l.id} step={step} /></div>
          </section>
        )}
      </div>

      <div className="flex items-center justify-between">
        <button className="btn-glass disabled:invisible" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
        {quiz ? <a className="btn-solid" href={`#/learn/${next.id}`}>Next lesson: {next.title}</a> : <button className="btn-solid" onClick={() => setStep(step + 1)}>{step === l.steps.length - 1 && l.real ? "See a real one" : step === total - 2 ? "Quick question" : "Next"}</button>}
      </div>
    </main>
  );
}

/** A real moment from a real race, looping. */
function RealOne({ l }: { l: Lesson }) {
  const [data, setData] = useState<SessionData | null>(null);
  const [m, setM] = useState<RealMoment | null>(null);
  const [gone, setGone] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    Promise.all([api.session(l.real!.slug), api.moments(l.real!.slug)]).then(([d, r]) => {
      if (!live) return;
      const f = l.real!.find(d, r.moments);
      if (f) { setData(d); setM(f); } else setGone(true);
    }).catch(() => live && setGone(true));
    return () => { live = false; };
  }, [l]);
  useEffect(() => {
    const g = cv.current?.getContext("2d");
    if (!g || !data || !m) return;
    let raf = 0, t0 = 0, live = true;
    const tick = (now: number) => {
      if (!live) return;
      t0 ||= now;
      const t = m.t + (((now - t0) / 1000) * 1.5) % m.len;
      g.fillStyle = "#121217"; g.fillRect(0, 0, 1400, 760);
      drawMap(g, data, t, { x: 20, y: 40, w: 880, h: 680 }, m.drivers);
      drawTower(g, data, t, { x: 930, y: 130, w: 440, h: 500 }, 7, m.drivers);
      raf = requestAnimationFrame(tick);
    };
    loadFonts().then(() => { if (live) raf = requestAnimationFrame(tick); });
    return () => { live = false; cancelAnimationFrame(raf); };
  }, [data, m]);
  if (gone) return <p className="mx-auto text-lg text-white/65">The race for this one isn't on your Mac any more. You can download it again from the schedule.</p>;
  return (
    <section className="reveal w-full">
      <div className="mb-5 flex items-end justify-between gap-8">
        <div><div className="text-[15px] text-white/60">{data ? `For real: ${data.meta.event} ${data.meta.year}` : "Finding a real one…"}</div><h1 className="mt-1 max-w-3xl font-display text-[32px] leading-tight font-bold">{m?.text}</h1></div>
        {m && <a className="btn-glass shrink-0" href={`#/s/${l.real!.slug}/replay/${Math.round(m.t)}`}>Open in the replay</a>}
      </div>
      <canvas ref={cv} width={1400} height={760} className="mx-auto max-h-[calc(100vh-330px)] max-w-full rounded-[22px] ring-1 ring-white/10" />
    </section>
  );
}

/** A nudge in the replay towards the lesson that explains what just happened. */
export function LearnChip({ id }: { id: string | null }) {
  const l = useMemo(() => LESSONS.find((x) => x.id === id), [id]);
  if (!l) return null;
  return <a href={`#/learn/${l.id}`} className="absolute top-4 left-4 z-10 animate-[fade-up_.3s_ease-out] rounded-full bg-white px-4 py-2 text-sm font-semibold text-black no-underline shadow-lg hover:bg-white/85">{l.ask}</a>;
}
