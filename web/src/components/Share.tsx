import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { exportClip, highlights, plainClip, type Segment } from "../lib/clip";
import { CARD, CLIP, loadFonts, toFile, type G } from "../lib/paint";
import { endTime, fmtClock, startTime } from "../lib/replay";
import type { Moment, SessionData } from "../lib/types";

export interface CardSpec { name: string; draw: (g: G) => void }

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      e.stopPropagation();        // keys shouldn't drive the replay behind
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6 animate-[fade-up_.15s_ease-out]" onClick={onClose}>
      <div role="dialog" aria-label={title} className="flex max-h-full gap-7 overflow-auto rounded-[22px] bg-[#141419] p-7 shadow-2xl ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

const reveal = (path: string) => api.reveal(path).catch(() => {});
const fileName = (p: string) => p.split("/").pop();

export function ShareCard({ card, onClose }: { card: CardSpec; onClose: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<{ busy?: boolean; saved?: string; copied?: boolean; err?: string }>({});
  useEffect(() => {
    let live = true;
    loadFonts().then(() => { const g = live && cv.current?.getContext("2d"); if (g) card.draw(g); });
    return () => { live = false; };
  }, [card]);
  const run = async (f: (b: Blob) => Promise<Partial<typeof state>>) => {
    setState({ busy: true });
    try { setState(await f(toFile(cv.current!, "image/png"))); } catch (e) { setState({ err: (e as Error).message }); }
  };
  return (
    <Dialog title="Share" onClose={onClose}>
      <canvas ref={cv} width={CARD.w} height={CARD.h} className="h-[min(640px,74vh)] rounded-2xl" />
      <div className="flex w-60 flex-col gap-3">
        <h2 className="font-display text-2xl font-bold">Share this card</h2>
        <p className="text-sm text-muted">Sized for Instagram. Works on WhatsApp too.</p>
        <button className="btn-solid mt-3 justify-center" disabled={state.busy} onClick={() => run(async (b) => ({ saved: (await api.savePng(card.name, b)).path }))}>Save to Downloads</button>
        <button className="btn-glass justify-center" disabled={state.busy} onClick={() => run(async (b) => { await api.copyPng(b); return { copied: true }; })}>Copy picture</button>
        <div className="min-h-12 text-sm" role="status">
          {state.saved && <>Saved as {fileName(state.saved)}. <button className="underline" onClick={() => reveal(state.saved!)}>Show in Finder</button></>}
          {state.copied && "Copied. Paste it anywhere."}
          {state.err && <span className="text-bad">{state.err}</span>}
        </div>
        <button className="mt-auto text-sm text-muted hover:text-text" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  );
}

const clock = (d: SessionData, t: number) => fmtClock(d.meta.race ? t : t - startTime(d));
function parseClock(d: SessionData, s: string): number | null {
  const p = s.trim().split(":").map(Number);
  if (!p.length || p.length > 3 || p.some((n) => !Number.isFinite(n) || n < 0)) return null;
  const v = p.reduce((a, n) => a * 60 + n, 0);
  return d.meta.race ? v : v + startTime(d);
}

export function ClipDialog({ data, moments, at, moment, onClose }: { data: SessionData; moments: Moment[]; at: number; moment: Moment | null; onClose: () => void }) {
  const mid = Math.max(startTime(data) + 10, Math.min(endTime(data) - 10, moment?.t ?? at));
  const [mode, setMode] = useState<"highlights" | "part">(moment ? "part" : "highlights");
  const [from, setFrom] = useState(clock(data, Math.max(0, mid - 12)));
  const [to, setTo] = useState(clock(data, Math.max(0, mid - 12) + 20));
  const [speed, setSpeed] = useState(1);
  const [progress, setProgress] = useState<number | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const a = parseClock(data, from), b = parseClock(data, to);
  const bad = mode === "highlights" ? null : a == null || b == null ? "Write times like 1:05:30."
    : b <= a ? "The end has to come after the start."
    : a < startTime(data) || b > endTime(data) ? "That's outside the session."
    : (b - a) / speed > 120 ? "Keep it under two minutes, or speed it up." : null;
  const segs: Segment[] | null = useMemo(() => bad ? null : mode === "highlights" ? highlights(data, moments)
    : plainClip(data, a!, b!, speed, moment?.title, moment?.drivers.slice(0, 2)), [mode, data, moments, a, b, speed, bad, moment]);
  const secs = segs?.reduce((s, x) => s + x.secs, 0) ?? 0;

  // Moving preview.
  useEffect(() => {
    const g = cv.current?.getContext("2d");
    if (!segs || !g || progress != null) return;
    let raf = 0, t0 = 0, live = true;
    const tick = (now: number) => {
      t0 ||= now;
      let s = ((now - t0) / 1000) % secs;
      for (const seg of segs) {
        if (s <= seg.secs) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; seg.draw(g, s / seg.secs); break; }
        s -= seg.secs;
      }
      raf = requestAnimationFrame(tick);
    };
    loadFonts().then(() => { if (live) raf = requestAnimationFrame(tick); });
    return () => { live = false; cancelAnimationFrame(raf); };
  }, [segs, secs, progress]);

  const go = async () => {
    if (!segs) return;
    const ctl = (abort.current = new AbortController());
    setErr(null); setSaved(null); setProgress(0);
    try {
      const what = mode === "highlights" ? "highlights" : moment?.title ?? `clip ${from.replace(/:/g, ".")}`;
      setSaved(await exportClip(`${data.meta.event} ${data.meta.year} ${what}`, segs, setProgress, ctl.signal));
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErr((e as Error).message);
    }
    setProgress(null);
  };
  const busy = progress != null;

  return (
    <Dialog title="Make a video" onClose={busy ? () => {} : onClose}>
      <canvas ref={cv} width={CLIP.w} height={CLIP.h} className="h-[min(680px,78vh)] rounded-2xl" />
      <div className="flex w-72 flex-col gap-4">
        <h2 className="font-display text-2xl font-bold">Make a video</h2>
        <div className="grid grid-cols-2 rounded-full bg-white/[0.08] p-1 text-sm font-semibold">
          {([["highlights", "Highlights"], ["part", moment ? "This moment" : "Choose a part"]] as const).map(([v, l]) => (
            <button key={v} disabled={busy} onClick={() => setMode(v)} className={cn("rounded-full px-2 py-1.5", mode === v ? "bg-white text-black" : "text-white/65")}>{l}</button>
          ))}
        </div>
        {mode === "highlights" ? <p className="text-sm text-muted">The start, the biggest moments and the {data.meta.race ? "podium" : "top three"}, picked for you.</p> : (
          <div className="grid grid-cols-2 gap-3 text-sm">
            <label className="flex flex-col gap-1 text-muted">From<input className="field num text-text" value={from} disabled={busy} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="flex flex-col gap-1 text-muted">To<input className="field num text-text" value={to} disabled={busy} onChange={(e) => setTo(e.target.value)} /></label>
            <label className="col-span-2 flex flex-col gap-1 text-muted">Speed
              <select className="field text-text" value={speed} disabled={busy} onChange={(e) => setSpeed(+e.target.value)}>{[1, 2, 4, 8].map((s) => <option key={s} value={s}>{s === 1 ? "Real time" : `${s} times faster`}</option>)}</select>
            </label>
          </div>
        )}
        <p className="text-sm text-muted">{bad ? <span className="text-bad">{bad}</span> : `${Math.round(secs)} seconds, upright for Reels and Status. No sound.`}</p>
        {busy ? (
          <>
            <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.round(progress * 100)}><div className="h-full rounded-full bg-accent" style={{ width: `${progress * 100}%` }} /></div>
            <div className="flex items-center justify-between text-sm text-muted"><span>{progress < 1 ? `Making your video, ${Math.round(progress * 100)}%` : "Finishing…"}</span><button className="underline" onClick={() => abort.current?.abort()}>Cancel</button></div>
          </>
        ) : <button className="btn-solid justify-center disabled:opacity-40" disabled={!segs} onClick={go}>Save to Downloads</button>}
        <div className="min-h-12 text-sm" role="status">
          {saved && <>Saved as {fileName(saved)}. <button className="underline" onClick={() => reveal(saved)}>Show in Finder</button></>}
          {err && <span className="text-bad">{err}</span>}
        </div>
        {!busy && <button className="mt-auto text-sm text-muted hover:text-text" onClick={onClose}>Close</button>}
      </div>
    </Dialog>
  );
}

export function ShareIcon() {
  return <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 15V3m-4.5 4L12 3l4.5 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></svg>;
}
export function VideoIcon() {
  return <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="6" width="12" height="12" rx="2.5" /><path d="m15 10.5 6-3.5v10l-6-3.5" /></svg>;
}
