import type { Lap, SessionData } from "./types";

export const TYRES: Record<string, { short: string; color: string }> = {
  SOFT: { short: "S", color: "#ff3b3b" },
  MEDIUM: { short: "M", color: "#ffd21f" },
  HARD: { short: "H", color: "#f2f2f2" },
  INTERMEDIATE: { short: "I", color: "#3dd05c" },
  WET: { short: "W", color: "#2f8cff" },
};

export const STATUS: Record<string, { label: string; cls: string }> = {
  "1": { label: "GREEN", cls: "green" },
  "2": { label: "YELLOW", cls: "yellow" },
  "4": { label: "SAFETY CAR", cls: "sc" },
  "5": { label: "RED FLAG", cls: "red" },
  "6": { label: "VIRTUAL SC", cls: "sc" },
  "7": { label: "VSC ENDING", cls: "sc" },
};

export function tyre(c: string | null | undefined) {
  return TYRES[c ?? ""] ?? { short: "?", color: "#777" };
}

export function startTime(d: SessionData) {
  return d.meta.t0;
}

export function endTime(d: SessionData) {
  return d.meta.t0 + (d.meta.n - 1) / d.meta.hz;
}

export function index(d: SessionData, t: number) {
  const f = (t - d.meta.t0) * d.meta.hz;
  const i = Math.max(0, Math.min(d.meta.n - 1, Math.floor(f)));
  const a = Math.max(0, Math.min(1, f - i));
  return { i, a };
}

export function lapAt(laps: Lap[], t: number): Lap | null {
  let lo = 0, hi = laps.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = laps[mid].start_t;
    if (s == null || s <= t) { best = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return best >= 0 ? laps[best] : laps[0] ?? null;
}

export interface CarState {
  code: string;
  x: number;
  y: number;
  pos: number;
  gap: number | null;       // seconds (race) or ms (timed sessions); negative = laps down (race)
  interval: number | null;
  lap: number;
  speed: number;
  pit: boolean;
  out: boolean;
  finished: boolean;
  compound: string | null;
  tyreAge: number | null;
  stops: number;
  best: number | null;      // best lap so far, ms
  last: number | null;      // last lap time, ms
}

export function carStates(d: SessionData, t: number): CarState[] {
  const { i, a } = index(d, t);
  const j = Math.min(i + 1, d.meta.n - 1);
  const out: CarState[] = [];
  for (const code of Object.keys(d.samples)) {
    const s = d.samples[code];
    const laps = d.laps[code];
    const lr = lapAt(laps, t);
    const g = s.gap[i];
    const raceGap = g == null ? null : g < 0 ? g : g / 10;
    let best: number | null = null, last: number | null = null, stops = 0;
    for (const l of laps) {
      if (l.end_t == null || l.end_t > t) continue;
      if (l.time_ms) { last = l.time_ms; if (best == null || l.time_ms < best) best = l.time_ms; }
      if (l.pit_in) stops++;
    }
    const finished = (d.finish_t[code] ?? Infinity) <= t;
    out.push({
      code,
      x: s.x[i] + (s.x[j] - s.x[i]) * a,
      y: s.y[i] + (s.y[j] - s.y[i]) * a,
      pos: s.pos[i],
      gap: d.meta.race ? raceGap : g,
      interval: null,
      lap: s.lap[i],
      speed: s.speed[i],
      pit: !!s.pit[i],
      out: (d.retire_t[code] ?? Infinity) <= t,
      finished,
      compound: lr?.compound ?? null,
      tyreAge: lr && lr.tyre_life != null ? lr.tyre_life : null,
      stops,
      best,
      last,
    });
  }
  out.sort((p, q) => p.pos - q.pos);
  for (let k = 1; k < out.length; k++) {
    const p = out[k - 1], q = out[k];
    if (q.gap != null && q.gap >= 0 && p.gap != null && p.gap >= 0) q.interval = Math.max(0, q.gap - p.gap);
  }
  return out;
}

export function statusAt(d: SessionData, t: number) {
  let s = "1";
  for (const st of d.track_status) if (st.start <= t && (st.end == null || t < st.end)) s = st.status;
  return s;
}

export function leaderLap(d: SessionData, cars: CarState[]) {
  const l = cars[0]?.lap ?? 0;
  return Math.max(1, Math.min(l, d.meta.total_laps));
}

export function weatherAt(d: SessionData, t: number) {
  let w = d.weather[0];
  for (const x of d.weather) if (x.t <= t) w = x; else break;
  return w;
}

export function raceStart(d: SessionData) {
  return d.meta.race ? 0 : startTime(d);
}

export function fmtClock(s: number) {
  const neg = s < 0;
  s = Math.abs(Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${neg ? "-" : ""}${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function fmtLap(ms: number | null | undefined) {
  if (ms == null) return "—";
  const m = Math.floor(ms / 60000);
  const s = (ms % 60000) / 1000;
  return `${m}:${s.toFixed(3).padStart(6, "0")}`;
}

export function fmtGap(c: CarState, race: boolean) {
  if (c.out) return "OUT";
  if (c.pos === 1) return race ? (c.finished ? "WINNER" : "LEADER") : fmtLap(c.best);
  if (c.gap == null) return race ? "—" : "NO TIME";
  if (race) return c.gap < 0 ? `+${-c.gap} LAP${c.gap < -1 ? "S" : ""}` : `+${c.gap.toFixed(1)}`;
  return `+${(c.gap / 1000).toFixed(3)}`;
}

/** World → screen transform that fits a track outline into a box. */
export function fitter(xs: number[], ys: number[], w: number, h: number, pad: number) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let k = 0; k < xs.length; k++) {
    if (xs[k] < minX) minX = xs[k];
    if (xs[k] > maxX) maxX = xs[k];
    if (ys[k] < minY) minY = ys[k];
    if (ys[k] > maxY) maxY = ys[k];
  }
  const s = Math.min((w - pad * 2) / (maxX - minX || 1), (h - pad * 2) / (maxY - minY || 1));
  const ox = (w - (maxX - minX) * s) / 2, oy = (h - (maxY - minY) * s) / 2;
  return (x: number, y: number): [number, number] => [ox + (x - minX) * s, h - (oy + (y - minY) * s)];
}

/** Where a car is at any instant: a smooth curve through the samples, so it moves at the screen's frame rate. */
export function posAt(d: SessionData, code: string, t: number): [number, number] {
  const s = d.samples[code], n = d.meta.n, { i, a } = index(d, t);
  const k = (v: number) => Math.max(0, Math.min(n - 1, v));
  const A = k(i - 1), C = k(i + 1), D = k(i + 2);
  const curve = (v: number[]) => {
    const p0 = v[A], p1 = v[i], p2 = v[C], p3 = v[D];
    return p1 + 0.5 * a * (p2 - p0 + a * (2 * p0 - 5 * p1 + 4 * p2 - p3 + a * (3 * (p1 - p2) + p3 - p0)));
  };
  return [curve(s.x), curve(s.y)];
}

export interface Fight { ahead: string; behind: string; gap: number; pos: number }

/** Cars racing within a second of each other, best position first. */
export function fights(d: SessionData, cars: CarState[], t: number, within = 1): Fight[] {
  if (!d.meta.race || t < 100 || !["1", "2"].includes(statusAt(d, t))) return [];
  const out: Fight[] = [];
  for (let k = 1; k < cars.length; k++) {
    const p = cars[k - 1], q = cars[k];
    if ([p, q].some((c) => c.pit || c.out || c.finished) || q.interval == null || q.interval >= within) continue;
    out.push({ ahead: p.code, behind: q.code, gap: q.interval, pos: p.pos });
  }
  return out;
}
