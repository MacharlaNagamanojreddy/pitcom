import { api } from "./api";
import { CLIP, framePodium, frameRace, frameTitle, loadFonts, toFile, type G } from "./paint";
import { endTime, startTime } from "./replay";
import type { Moment, SessionData } from "./types";

export interface Segment { secs: number; draw: (g: G, p: number) => void }

const race = (d: SessionData, from: number, to: number, secs: number, caption?: string, hi: string[] = []): Segment => ({
  secs, draw: (g, p) => frameRace(g, d, Math.max(startTime(d), Math.min(endTime(d), from + (to - from) * p)), { caption, hi, p }),
});

/** One stretch of the race, at `speed` times real pace. */
export function plainClip(d: SessionData, from: number, to: number, speed: number, caption?: string, hi: string[] = []): Segment[] {
  return [race(d, from, to, (to - from) / speed, caption, hi)];
}

export function biggest(ms: Moment[], n: number): Moment[] {
  const out: Moment[] = [];
  for (const m of [...ms].filter((x) => x.kind !== "finish" && x.kind !== "start" && x.kind !== "pit").sort((a, b) => b.score - a.score || b.t - a.t)) {
    if (out.length < n && out.every((o) => Math.abs(o.t - m.t) > 45)) out.push(m);
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Thirty seconds: title, the start, the biggest moments, then the podium. */
export function highlights(d: SessionData, ms: Moment[]): Segment[] {
  if (!d.meta.race) {
    const top = biggest(ms, 4);
    return [{ secs: 2.5, draw: (g, p) => frameTitle(g, d, p, `${d.meta.kind} in 30 seconds`) },
      ...top.map((m) => race(d, m.t - 12, m.t + 4, 5.5, m.title, m.drivers.slice(0, 2))), { secs: 5.5, draw: (g, p) => framePodium(g, d, p) }];
  }
  const start = ms.find((m) => m.kind === "start"), top = biggest(ms, 5);
  const each = (30 - 2.5 - 4 - 4.5) / Math.max(1, top.length);
  return [
    { secs: 2.5, draw: (g, p) => frameTitle(g, d, p, "The race in 30 seconds") },
    race(d, 0, 20, 4, start?.title ?? "Lights out", start?.drivers.slice(0, 2)),
    ...top.map((m) => race(d, m.t - 9, m.t + 5, Math.min(5, each), m.title, m.drivers.slice(0, 2))),
    { secs: 4.5, draw: (g, p) => framePodium(g, d, p) },
  ];
}

/** Renders every frame and hands them to the Mac's video encoder. Resolves to the saved file's path. */
export async function exportClip(name: string, segs: Segment[], onProgress: (f: number) => void, signal: AbortSignal): Promise<string> {
  await loadFonts();
  const cv = document.createElement("canvas");
  cv.width = CLIP.w; cv.height = CLIP.h;
  const g = cv.getContext("2d", { alpha: false })!;
  const counts = segs.map((s) => Math.max(1, Math.round(s.secs * CLIP.fps)));
  const total = counts.reduce((a, b) => a + b, 0);
  const { id } = await api.clipStart(name, CLIP.w, CLIP.h, CLIP.fps);
  try {
    let done = 0, sending: Promise<unknown> = Promise.resolve();
    for (let s = 0; s < segs.length; s++) for (let i = 0; i < counts[s]; i++) {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
      segs[s].draw(g, counts[s] > 1 ? i / (counts[s] - 1) : 1);
      const jpeg = toFile(cv, "image/jpeg", 0.92);
      await sending;                     // frames must arrive in order, but draw the next while one is sent
      sending = api.clipFrame(id, jpeg);
      sending.catch(() => {});
      onProgress(++done / total);
    }
    await sending;
    return (await api.clipFinish(id)).path;
  } catch (e) {
    await api.clipCancel(id).catch(() => {});
    throw e;
  }
}
