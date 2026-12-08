import type { SessionData } from "../types";
import { calibrate, type Level } from "./physics";
import { locate, makeTrack, mod, type Track } from "./track";

export type Mode = "finish" | "start" | "fight";
export interface Challenge { mode: Mode; title: string; line: string; from: number; to: number }   // laps, inclusive

export interface Ghost { code: string; t0: number; dt: number; p: Float64Array; lat: Float64Array; end: number; lapped: boolean; gone: number }
export interface Scene { data: SessionData; track: Track; grip: Record<Level, number>; ghosts: Ghost[]; start: number; goal: number; laps: number; at: number; speed: number; lat: number; startPos: number; challenge: Challenge; rivals: string[] }

const lapEnd = (d: SessionData, c: string, lap: number) => (lap === 0 ? 0 : d.laps[c]?.find((l) => l.lap === lap)?.end_t ?? null);
const green = (d: SessionData, a: number, b: number) => !d.track_status.some((s) => "4567".includes(s.status) && s.start < b && (s.end ?? 1e9) > a);

/** The cars in order as they complete a lap, with gaps to the first. */
function order(d: SessionData, lap: number) {
  return Object.keys(d.laps).map((c) => ({ c, t: lapEnd(d, c, lap) })).filter((x): x is { c: string; t: number } => x.t != null).sort((a, b) => a.t - b.t);
}

/** Two-lap stretches of this race worth driving in. */
export function challenges(d: SessionData): Challenge[] {
  const T = d.meta.total_laps, out: Challenge[] = [];
  const last = (c: string) => d.drivers[c].last;
  const fine = (from: number) => { const o = order(d, from - 1), z = order(d, from + 1); return o.length > 5 && z.length > 5 && green(d, o[0].t, z[4].t); };
  if (T >= 6 && fine(T - 1)) {
    const o = order(d, T - 2);
    if (o[2].t - o[0].t < 14) out.push({ mode: "finish", title: "The final two laps", line: `${last(o[0].c)}, ${last(o[1].c)} and ${last(o[2].c)} are just ahead of you. Can you win it?`, from: T - 1, to: T });
  }
  if (T >= 6) {
    const z = order(d, 2);
    if (z.length > 8 && green(d, 0, z[5].t)) out.push({ mode: "start", title: "Lights out", line: "Start in the middle of the pack and see how far up you can get in two laps.", from: 1, to: 2 });
  }
  let best: { lap: number; score: number } | null = null;
  for (let lap = 4; lap < T - 3; lap++) {
    if (!fine(lap)) continue;
    const o = order(d, lap - 1), z = order(d, lap + 1);
    const calm = o.slice(0, 5).every(({ c }) => !d.laps[c].some((l) => l.lap >= lap - 1 && l.lap <= lap + 1 && (l.pit_in || l.pit_out)));
    if (!calm) continue;
    const swaps = o.slice(0, 6).filter(({ c }, i) => z.findIndex((q) => q.c === c) !== i).length;
    const score = (o[4].t - o[0].t) - swaps * 1.5;
    if (!best || score < best.score) best = { lap, score };
  }
  if (best && best.score < 16) {
    const o = order(d, best.lap - 1);
    out.push({ mode: "fight", title: "The closest fight", line: `Laps ${best.lap} and ${best.lap + 1}, right behind ${last(o[0].c)}, ${last(o[1].c)} and ${last(o[2].c)}.`, from: best.lap, to: best.lap + 1 });
  }
  return out;
}

/** Everything needed to race: the circuit, and each real car's distance covered, minute by minute. */
export function makeScene(d: SessionData, ch: Challenge): Scene {
  const m = d.meta, track = makeTrack(d.track.x, d.track.y, m.lap_length_m), L = track.length;
  const raw = d.track.x.reduce((s, _, i) => { const j = (i + 1) % d.track.x.length; return s + Math.hypot(d.track.x[j] - d.track.x[i], d.track.y[j] - d.track.y[i]); }, 0);
  const scale = L / raw;
  const first = order(d, ch.from - 1);
  const start = ch.mode === "start" ? 0 : first[0].t;
  const lead = Object.keys(d.laps).map((c) => lapEnd(d, c, ch.to)).filter((x): x is number => x != null);
  const stopT = Math.min(...lead) + 75;
  const startP = (ch.from - 1) * L, goal = ch.to * L;

  const ghosts: Ghost[] = [];
  for (const [code, s] of Object.entries(d.samples)) {
    const gone = d.retire_t[code] ?? Infinity;
    if (gone < start) continue;
    const i0 = Math.max(0, Math.floor((start - 4 - m.t0) * m.hz)), i1 = Math.min(m.n - 1, Math.ceil((Math.min(stopT, gone) - m.t0) * m.hz));
    const rows = d.laps[code] ?? [];
    const ts: number[] = [], ps: number[] = [], ls: number[] = [];
    let near: number | null = null;
    for (let i = i0; i <= i1; i++) {
      const t = m.t0 + i / m.hz;
      const q = locate(track, s.x[i] * scale, s.y[i] * scale, near, 220);
      near = q.s;
      const row = rows.find((r) => (r.start_t ?? -1e9) <= t && (r.end_t == null || t < r.end_t));
      let p: number;
      if (t <= 0.2 && ch.mode === "start") p = q.s > L / 2 ? q.s - L : q.s;
      else if (row) {
        p = (row.lap - 1) * L + q.s;
        const since = row.start_t != null ? t - row.start_t : 99, left = row.end_t != null ? row.end_t - t : 99;
        if (row.lap === 1 && t < 25 && q.s > L * 0.7) p -= L;
        else if (since < 6 && q.s > L * 0.7) p -= L;
        else if (left < 6 && q.s < L * 0.3) p += L;
      } else {
        const done = rows.length ? rows[rows.length - 1].lap : 0;      // slowing down after the flag
        p = done * L + q.s;
      }
      const prev = ps.length ? ps[ps.length - 1] : null;
      if (prev != null) { while (p - prev > L / 2) p -= L; while (prev - p > L / 2) p += L; }
      ts.push(t); ps.push(p); ls.push(Math.max(-6, Math.min(6, q.lat)));
    }
    if (ps.length < 8) continue;
    // Never faster than a car can go, gently smoothed, and exactly on the line when the timing says so.
    for (let i = 1; i < ps.length; i++) ps[i] = Math.max(ps[i - 1], Math.min(ps[i], ps[i - 1] + 97 / m.hz));
    for (let r = 0; r < 2; r++) for (let i = 1; i < ps.length - 1; i++) ps[i] = (ps[i - 1] + 2 * ps[i] + ps[i + 1]) / 4;
    const fix: [number, number][] = [];
    for (const r of rows) {
      if (r.end_t == null || r.end_t < ts[0] + 1 || r.end_t > ts[ts.length - 1] - 1) continue;
      const f = (r.end_t - ts[0]) * m.hz, k = Math.floor(f);
      const e = r.lap * L - (ps[k] + (ps[k + 1] - ps[k]) * (f - k));
      if (Math.abs(e) < 400) fix.push([r.end_t, e]);
    }
    if (fix.length) for (let i = 0; i < ps.length; i++) {
      const j = fix.findIndex(([t]) => t >= ts[i]);
      if (j === 0) ps[i] += ch.mode === "start" ? fix[0][1] * Math.max(0, Math.min(1, ts[i] / fix[0][0])) : fix[0][1];
      else if (j < 0) ps[i] += fix[fix.length - 1][1];
      else { const [ta, ea] = fix[j - 1], [tb, eb] = fix[j]; ps[i] += ea + ((eb - ea) * (ts[i] - ta)) / (tb - ta); }
    }
    // Resample at 20 a second, through a curve that never goes backwards, so cars glide.
    const dt = 0.05, N = Math.floor((ts[ts.length - 1] - ts[0]) / dt), P = new Float64Array(N), Q = new Float64Array(N);
    const h = 1 / m.hz, sl = ps.map((_, i) => (i + 1 < ps.length ? (ps[i + 1] - ps[i]) / h : 0));
    const tan = ps.map((_, i) => (i === 0 || i >= ps.length - 1 ? sl[Math.max(0, Math.min(i, ps.length - 2))] : sl[i - 1] * sl[i] <= 0 ? 0 : (2 * sl[i - 1] * sl[i]) / (sl[i - 1] + sl[i])));
    const lat = ls.map((_, i) => { let a = 0, w = 0; for (let j = -2; j <= 2; j++) if (ls[i + j] != null) { a += ls[i + j]; w++; } return a / w; });
    for (let i = 0; i < N; i++) {
      const f = (i * dt) / h, k = Math.min(ps.length - 2, Math.floor(f)), u = f - k, u2 = u * u, u3 = u2 * u;
      P[i] = (2 * u3 - 3 * u2 + 1) * ps[k] + (u3 - 2 * u2 + u) * h * tan[k] + (-2 * u3 + 3 * u2) * ps[k + 1] + (u3 - u2) * h * tan[k + 1];
      Q[i] = lat[k] + (lat[k + 1] - lat[k]) * (u * u * (3 - 2 * u));
    }
    const at0 = P[Math.max(0, Math.min(N - 1, Math.round((start - ts[0]) / dt)))];
    const official = lapEnd(d, code, ch.to);
    ghosts.push({ code, t0: ts[0], dt, p: P, lat: Q, end: official ?? Infinity, lapped: startP - at0 > L * 0.9, gone });
  }

  if (ch.mode === "start") {           // anyone not on the grid (starting from the pits) is traffic
    const slot = (g: Ghost) => progressAt(g, 0) + 8 * (d.drivers[g.code].grid || 22);
    const mid = ghosts.map(slot).sort((a, b) => a - b)[Math.floor(ghosts.length / 2)];
    for (const g of ghosts) if (Math.abs(slot(g) - mid) > 60) g.lapped = true;
  }
  const on = ghosts.filter((g) => !g.lapped).map((g) => ({ g, p: progressAt(g, start) })).sort((a, b) => b.p - a.p);
  let at: number, speed: number, startPos: number, side = 0;
  if (ch.mode === "start") {
    const k = Math.min(9, on.length - 1);                  // tenth on the grid, alongside the real car there
    at = on[k].p - 4; speed = 0; startPos = k + 2; side = on[k].g.lat[0] > 0 ? -3.5 : 3.5;
  } else {
    at = on[2].p - 22; startPos = 4;
    speed = Math.max(25, (progressAt(on[2].g, start + 0.5) - progressAt(on[2].g, start - 0.5)));
  }
  // How quick to make the player's car: a perfect lap a little faster than the real ones.
  const times = on.slice(0, 6).flatMap(({ g }) => (d.laps[g.code] ?? []).filter((l) => l.time_ms && !l.pit_in && !l.pit_out && (ch.mode === "start" ? l.lap >= 2 && l.lap <= 5 : l.lap >= ch.from && l.lap <= ch.to)).map((l) => l.time_ms! / 1000)).sort((a, b) => a - b);
  const real = times[Math.floor(times.length / 2)] ?? 90;
  return { data: d, track, grip: { easy: calibrate(track, real * 0.965), normal: calibrate(track, real * 0.945), pro: calibrate(track, real * 0.925) }, ghosts, start, goal, laps: ch.to - ch.from + 1, at, speed, lat: side, startPos, challenge: ch, rivals: on.slice(0, 3).map((x) => x.g.code) };
}

const read = (a: Float64Array, f: number) => { const n = a.length, k = Math.max(0, Math.min(n - 2, Math.floor(f))), u = Math.max(0, Math.min(1, f - k)); return a[k] + (a[k + 1] - a[k]) * u; };
export const progressAt = (g: Ghost, t: number) => read(g.p, (t - g.t0) / g.dt);
export const latAt = (g: Ghost, t: number) => read(g.lat, (t - g.t0) / g.dt);

export interface Standing { code: string; gap: number }        // seconds behind the car in front of the list; "YOU" is the player

/** Race order at time t, the player included. Cars a lap down are traffic, not rivals. */
export function standings(sc: Scene, t: number, mine: number, myEnd: number | null): { code: string; p: number }[] {
  const list = sc.ghosts.filter((g) => !g.lapped && g.gone > t).map((g) => ({ code: g.code, p: t >= g.end ? sc.goal + 1e6 - g.end : Math.min(progressAt(g, t), sc.goal - 0.01) }));
  list.push({ code: "YOU", p: myEnd != null ? sc.goal + 1e6 - myEnd : mine });
  return list.sort((a, b) => b.p - a.p);
}

/** Final order once the player has finished: everyone's time at the line. */
export function result(sc: Scene, myEnd: number): { code: string; t: number }[] {
  return [...sc.ghosts.filter((g) => !g.lapped && Number.isFinite(g.end)).map((g) => ({ code: g.code, t: g.end })), { code: "YOU", t: myEnd }].sort((a, b) => a.t - b.t);
}

export { mod };
