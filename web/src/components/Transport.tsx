import { cn } from "../lib/cn";
import { useEffect, useRef } from "react";
import { useSize } from "../lib/useSize";
import { endTime, startTime } from "../lib/replay";
import type { Moment, SessionData } from "../lib/types";
import { SPEEDS } from "./Replay";
import { MOMENT_COLOURS } from "./Moments";

const STATUS_COLOURS: Record<string, string> = { "2": "#d8b20055", "4": "#ff9d00", "5": "#ff2442", "6": "#ff9d00aa", "7": "#ff9d0077" };
export default function Transport({ data, t, setT, playing, setPlaying, speed, setSpeed, moments }: {
  data: SessionData; t: number; setT: (t: number) => void; playing: boolean; setPlaying: (p: boolean) => void;
  speed: number; setSpeed: (s: number) => void; moments: Moment[] | null;
}) {
  const t0 = startTime(data), t1 = endTime(data);
  const bar = useRef<HTMLCanvasElement>(null);
  const size = useSize(bar);
  const dragging = useRef(false);

  useEffect(() => {
    const cv = bar.current;
    if (!cv) return;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      cv.width = cv.clientWidth * dpr;
      cv.height = cv.clientHeight * dpr;
      const ctx = cv.getContext("2d")!;
      const W = cv.width, H = cv.height;
      const X = (s: number) => ((s - t0) / (t1 - t0)) * W;
      ctx.fillStyle = "#1a1a26";
      ctx.fillRect(0, 0, W, H);
      for (const s of data.track_status) {
        const c = STATUS_COLOURS[s.status];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(X(s.start), 0, Math.max(2 * dpr, X(s.end ?? t1) - X(s.start)), H * 0.55);
      }
      for (const seg of data.meta.segments) {
        ctx.fillStyle = "#ffffff10";
        ctx.fillRect(X(seg.start), 0, X(seg.end) - X(seg.start), H);
        ctx.fillStyle = "#9a9ab8";
        ctx.font = `700 ${10 * dpr}px Inter, system-ui`;
        ctx.fillText(seg.name, X(seg.start) + 4 * dpr, 12 * dpr);
      }
      // Lap ticks (leader's laps) for races
      if (data.meta.race) {
        const winner = Object.keys(data.drivers).find((c) => data.drivers[c].result === 1) ?? Object.keys(data.drivers)[0];
        ctx.fillStyle = "#ffffff22";
        for (const l of data.laps[winner] ?? []) {
          if (l.start_t == null) continue;
          const big = l.lap % 10 === 0;
          ctx.fillRect(X(l.start_t), H - (big ? 10 : 5) * dpr, 1 * dpr, (big ? 10 : 5) * dpr);
          if (big) {
            ctx.fillStyle = "#77779a";
            ctx.font = `${9 * dpr}px Inter, system-ui`;
            ctx.fillText(`L${l.lap}`, X(l.start_t) + 3 * dpr, H - 2 * dpr);
            ctx.fillStyle = "#ffffff22";
          }
        }
      }
      for (const m of moments ?? []) {
        if (m.score < 3) continue;
        ctx.fillStyle = MOMENT_COLOURS[m.kind] ?? "#888";
        ctx.beginPath();
        ctx.arc(X(m.t), H * 0.36, (m.score >= 8 ? 5 : m.score >= 5 ? 3.6 : 2.6) * dpr, 0, 7);
        ctx.fill();
      }
    };
    draw();
  }, [data, t0, t1, size, moments]);

  const seek = (clientX: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setT(t0 + Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * (t1 - t0));
  };

  const pct = ((t - t0) / (t1 - t0)) * 100;
  return (
    <div className="flex items-center gap-3 rounded-lg border border-line bg-panel px-3 py-2">
      <button className="inline-flex size-[38px] shrink-0 items-center justify-center rounded-full bg-accent text-sm font-black transition hover:bg-accent2" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"}>
        {playing ? "❚❚" : "▶"}
      </button>
      <div className="flex gap-0.5 rounded-lg bg-bg2 p-0.5 max-md:hidden">
        {SPEEDS.map((s) => (
          <button key={s} className={cn("rounded-lg px-2 py-1 text-xs font-bold transition-colors", s === speed ? "bg-panel2 text-text" : "text-muted hover:text-text")} onClick={() => setSpeed(s)}>{s}×</button>
        ))}
      </div>
      <div
        className="relative h-[34px] flex-1 cursor-pointer overflow-hidden rounded-lg bg-bg2"
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); seek(e.clientX, e.currentTarget); }}
        onPointerMove={(e) => dragging.current && seek(e.clientX, e.currentTarget)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <canvas ref={bar} className="absolute inset-0 size-full" />
        <div className="pointer-events-none absolute inset-y-0 left-0 bg-accent/15" style={{ width: `${pct}%` }} />
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent2" style={{ left: `${pct}%` }} />
      </div>
    </div>
  );
}
