import type { SessionData, SimResult, Strategy } from "./types";
import { posAt } from "./replay";

const dry = (c: string | null) => (c === "SOFT" || c === "HARD" ? c : "MEDIUM");

/** The stops a driver really made (the same rule as the simulator's actual_strategy). */
export function realStrategy(d: SessionData, code: string): Strategy {
  const laps = d.laps[code] ?? [], stops: Strategy["stops"] = [];
  for (let i = 0; i < laps.length - 1; i++) {
    const r = laps[i], n = laps[i + 1];
    if (r.pit_in || (n.stint !== r.stint && n.stint != null && r.stint != null)) stops.push({ lap: r.lap, compound: dry(n.compound) });
  }
  return { start: dry(laps.find((l) => l.compound)?.compound ?? null), stops };
}

/** Pit on `lap`: stops already made stay. The next real one is replaced, or kept as well when `extra`. */
export function changed(real: Strategy, lap: number, compound: string, extra: boolean): Strategy {
  const before = real.stops.filter((s) => s.lap < lap), after = real.stops.filter((s) => s.lap >= lap);
  const kept = (extra ? after : after.slice(1)).filter((s) => s.lap > lap);
  return { start: real.start, stops: [...before, { lap, compound }, ...kept] };
}

export interface WhatIf { code: string; lap: number; compound: string; from: number; res: SimResult; ends: Map<number, number>; gap: Map<number, number>; last: number; ref: [number, number] }

export function buildWhatIf(d: SessionData, code: string, lap: number, compound: string, res: SimResult): WhatIf {
  const rows = (d.laps[code] ?? []).filter((l) => l.end_t != null && l.lap >= 1);
  const ends = new Map<number, number>(), gap = new Map<number, number>();
  let prev = -Infinity;
  for (const r of rows) {
    const g = res.cumulative_delta[r.lap - 1] ?? 0;
    prev = Math.max(prev + 40, r.end_t! + g);
    ends.set(r.lap, prev); gap.set(r.lap, prev - r.end_t!);
  }
  // A clean lap gives the ghost a real line and speed round the circuit.
  const clean = rows.filter((r) => r.time_ms && r.start_t != null && !r.pit_in && !r.pit_out && r.lap > 1).sort((a, b) => a.time_ms! - b.time_ms!)[0];
  const row = rows.find((r) => r.lap === lap);
  return { code, lap, compound, from: row?.start_t ?? 0, res, ends, gap, last: rows[rows.length - 1]?.lap ?? 0, ref: clean ? [clean.start_t!, clean.end_t!] : [row?.start_t ?? 0, row?.end_t ?? 90] };
}

/** The simulated car at time t: where it is, whether it's stopped, and seconds lost (+) or gained (-) on the real one. */
export function ghostAt(d: SessionData, w: WhatIf, t: number): { x: number; y: number; pit: boolean; delta: number; lap: number } | null {
  const start = w.ends.get(w.lap - 1) ?? w.from;
  if (t < start) return null;
  let lap = w.lap;
  while (lap < w.last && (w.ends.get(lap) ?? Infinity) <= t) lap++;
  const a = w.ends.get(lap - 1) ?? w.from, b = w.ends.get(lap);
  if (b == null || t > b) return null;
  const stop = w.res.strategy.stops.some((s) => s.lap === lap) ? Math.min(w.res.model?.pit_loss_s ?? 22, (b - a) * 0.4) : 0;
  const f = Math.min(1, (t - a) / (b - a - stop));
  const [x, y] = posAt(d, w.code, w.ref[0] + f * (w.ref[1] - w.ref[0]));
  const g0 = w.gap.get(lap - 1) ?? 0, g1 = w.gap.get(lap) ?? g0;
  return { x, y, pit: stop > 0 && f >= 1, delta: g0 + (g1 - g0) * Math.min(1, (t - a) / (b - a)), lap };
}

/** "What if Norris pits on lap 20 for softs?" */
export function parseWhatIf(q: string, d: SessionData, focus: string | null, lapOf: (c: string) => number): { code: string; lap: number; compound: string } | null {
  const plain = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const s = plain(q);
  if (!/what if/.test(s) || !/\b(pits?|pitted|box(es|ed)?|stops?|stopped)\b/.test(s)) return null;
  const words = new Set(s.split(/[^a-z0-9]+/));
  const code = Object.keys(d.drivers).find((c) => words.has(c.toLowerCase()) || words.has(plain(d.drivers[c].last))) ?? focus;
  if (!code) return null;
  const compound = /\bsofts?\b/.test(s) ? "SOFT" : /\bmediums?\b/.test(s) ? "MEDIUM" : "HARD";
  return { code, lap: +(/lap (\d+)/.exec(s)?.[1] ?? lapOf(code)), compound };
}
