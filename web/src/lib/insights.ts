import type { SessionData } from "./types";

export interface Undercut { t: number; lap: number; a: string; b: string; kind: "undercut" | "overcut" }

/** Places won through the pit stops: stopping first (undercut) or staying out longer (overcut). */
export function undercuts(d: SessionData): Undercut[] {
  if (!d.meta.race) return [];
  const end = (c: string, lap: number) => d.laps[c]?.find((l) => l.lap === lap)?.end_t ?? null;
  const pos = (c: string, lap: number) => d.laps[c]?.find((l) => l.lap === lap)?.pos ?? 99;
  const calm = (t: number) => !d.track_status.some((s) => "4567".includes(s.status) && s.start - 20 <= t && t <= (s.end ?? 1e9) + 20);
  const stops = Object.keys(d.laps).flatMap((c) => d.laps[c].filter((l) => l.pit_in && l.end_t != null).map((l) => ({ c, lap: l.lap })));
  const out: Undercut[] = [];
  for (const first of stops) for (const second of stops) {
    const gap = second.lap - first.lap;
    if (first.c === second.c || gap < 1 || gap > 6) continue;
    const before = first.lap - 1, after = second.lap + 2;
    const fa = end(first.c, before), fb = end(second.c, before), ga = end(first.c, after), gb = end(second.c, after);
    if (fa == null || fb == null || ga == null || gb == null || Math.abs(fa - fb) > 6 || Math.min(pos(first.c, before), pos(second.c, before)) > 10) continue;
    if (!calm(end(first.c, first.lap)!) || !calm(end(second.c, second.lap)!)) continue;
    const other = stops.some((s) => (s.c === first.c || s.c === second.c) && s !== first && s !== second && s.lap >= before && s.lap <= after);
    if (other) continue;
    const t = (end(second.c, second.lap) ?? 0) + 20;
    if (fa > fb && ga < gb) out.push({ t, lap: second.lap + 1, a: first.c, b: second.c, kind: "undercut" });
    if (fb > fa && gb < ga) out.push({ t, lap: second.lap + 1, a: second.c, b: first.c, kind: "overcut" });
  }
  return out.sort((x, y) => x.t - y.t).filter((u, i, l) => l.findIndex((v) => v.a === u.a && Math.abs(v.lap - u.lap) < 3) === i);
}
