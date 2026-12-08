import type { SessionData } from "./types";

export interface Battle {
  a: string; b: string;
  laps: { lap: number; gap: number }[];           // seconds; above zero A is ahead
  swaps: { lap: number; ahead: string; pit: boolean }[];
  pitsA: number[]; pitsB: number[];
  aheadA: number; aheadB: number;
  closest: { lap: number; gap: number };
}

export function battle(d: SessionData, a: string, b: string): Battle {
  const end = (c: string) => new Map((d.laps[c] ?? []).filter((l) => l.end_t != null).map((l) => [l.lap, l.end_t!]));
  const A = end(a), B = end(b);
  const laps = [...A.keys()].filter((l) => B.has(l)).sort((x, y) => x - y).map((lap) => ({ lap, gap: B.get(lap)! - A.get(lap)! }));
  const pits = (c: string) => (d.laps[c] ?? []).filter((l) => l.pit_in).map((l) => l.lap);
  const pitsA = pits(a), pitsB = pits(b);
  const near = (l: number) => [...pitsA, ...pitsB].some((p) => l - p === 0 || l - p === 1);
  const swaps = laps.slice(1).flatMap((l, i) => (Math.sign(l.gap) !== Math.sign(laps[i].gap) && l.gap !== 0 ? [{ lap: l.lap, ahead: l.gap > 0 ? a : b, pit: near(l.lap) }] : []));
  const closest = laps.reduce((m, l) => (l.lap > 1 && Math.abs(l.gap) < m.gap ? { lap: l.lap, gap: Math.abs(l.gap) } : m), { lap: laps[0]?.lap ?? 0, gap: laps.length > 1 ? Infinity : Math.abs(laps[0]?.gap ?? 0) });
  return { a, b, laps, swaps, pitsA, pitsB, aheadA: laps.filter((l) => l.gap > 0).length, aheadB: laps.filter((l) => l.gap < 0).length, closest };
}

/** The pair that spent longest within two seconds of each other: a good one to show first. */
export function bestPair(d: SessionData): [string, string] {
  const codes = Object.keys(d.drivers).filter((c) => d.finish_t[c] != null).sort((x, y) => (d.drivers[x].result ?? 99) - (d.drivers[y].result ?? 99)).slice(0, 8);
  let best: [string, string] = [codes[0], codes[1]], most = -1;
  for (let i = 0; i < codes.length; i++) for (let j = i + 1; j < codes.length; j++) {
    const b = battle(d, codes[i], codes[j]);
    const n = b.laps.filter((l) => l.lap > 1 && Math.abs(l.gap) < 2).length + b.swaps.filter((s) => !s.pit).length * 4 - (i + j) * 0.5;
    if (n > most) { most = n; best = [codes[i], codes[j]]; }
  }
  return best;
}
