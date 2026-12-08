import { at, HALF_WIDTH, locate, mod, wrapAngle, WALL, type Track } from "./track";

export interface Car { x: number; y: number; h: number; v: number; s: number; lat: number; laps: number; steer: number; off: boolean; tow: number; braking: boolean }
export interface Input { throttle: number; brake: number; steer: number }       // steer: left is +1
export type Level = "easy" | "normal" | "pro";

/** How much the car helps: following the road, straightening up, and braking for corners. */
const HELP: Record<Level, { follow: number; align: number; center: number; brake: boolean }> = {
  easy: { follow: 0.84, align: 1.0, center: 0.002, brake: true },
  normal: { follow: 0.66, align: 0.7, center: 0, brake: false },
  pro: { follow: 0, align: 0, center: 0, brake: false },
};

const lateral = (v: number, g: number) => g * Math.min(48, 16 + 0.0042 * v * v);
const push = (v: number) => Math.min(13.5, 960 / Math.max(v, 20));
const drag = (v: number) => 0.0012 * v * v;
const stop = (v: number, g: number) => g * (19 + 0.0042 * v * v);

/** The fastest speed possible at each point of the lap. */
export function profile(t: Track, g: number): Float64Array {
  const v = new Float64Array(t.n);
  for (let i = 0; i < t.n; i++) {
    const k = Math.abs(t.k[i]), low = k - g * 0.0042;
    v[i] = Math.min(94, low > 1e-6 ? Math.sqrt((g * 16) / low) : 94);
    if (k > 1e-5) v[i] = Math.min(v[i], Math.sqrt((g * 48) / k));
  }
  for (let r = 0; r < 2; r++) {
    for (let i = t.n * 2; i >= 0; i--) { const a = i % t.n, b = (i + 1) % t.n; v[a] = Math.min(v[a], Math.sqrt(v[b] ** 2 + 2 * stop(v[b], g) * 0.92 * t.ds)); }
    for (let i = 0; i < t.n * 2; i++) { const a = i % t.n, b = (i + 1) % t.n; v[b] = Math.min(v[b], Math.sqrt(Math.max(1, v[a] ** 2 + 2 * (push(v[a]) - drag(v[a])) * t.ds))); }
  }
  return v;
}

export const lapTime = (t: Track, v: Float64Array) => v.reduce((s, q) => s + t.ds / q, 0);

/** Grip that makes a perfect lap take `target` seconds, so every circuit races against its real field. */
export function calibrate(t: Track, target: number): number {
  let lo = 0.4, hi = 3;
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (lapTime(t, profile(t, mid)) > target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

export function placeCar(t: Track, progress: number, v: number, lat = 0): Car {
  const p = at(t, progress, lat);
  return { x: p.x, y: p.y, h: p.h, v, s: mod(progress, t.length), lat, laps: Math.floor(progress / t.length), steer: 0, off: false, tow: 0, braking: false };
}

export const progress = (t: Track, c: Car) => c.laps * t.length + c.s;

export function step(c: Car, input: Input, dt: number, t: Track, g0: number, ideal: Float64Array, level: Level) {
  const help = HELP[level];
  c.off = Math.abs(c.lat) > HALF_WIDTH + 0.8;
  const g = c.off ? g0 * 0.62 : g0;
  let { throttle, brake } = input;
  if (help.brake) {
    const look = ideal[Math.floor(mod(c.s + 2 + c.v * 0.05, t.length) / t.ds) % t.n] * 0.985;
    if (c.v > look) { throttle = 0; brake = Math.max(brake, Math.min(1, (c.v - look) / 1.5)); }
  }
  c.braking = brake > 0.1;
  c.steer += (input.steer - c.steer) * Math.min(1, dt * (Math.abs(input.steer) > Math.abs(c.steer) ? 7 : 11));
  const here = at(t, c.s + c.v * 0.04);
  const most = Math.min(c.v / 6, (lateral(c.v, g) * 1.06) / Math.max(c.v, 5));
  const free = 1 - Math.min(1, Math.abs(input.steer));
  const want = help.follow * here.k * c.v
    + help.align * wrapAngle(here.h - c.h) * (0.35 + 0.65 * free)
    - help.center * c.lat * free * Math.min(1, c.v / 30)
    + c.steer * Math.min(most, level === "pro" ? most : 0.16 + 9 / Math.max(c.v, 12));
  const yaw = Math.max(-most, Math.min(most, want));
  c.h = wrapAngle(c.h + yaw * dt);
  const used = most > 0 ? Math.abs(yaw) / most : 0;
  let a = throttle * push(c.v) * (c.off ? 0.6 : 1) - drag(c.v) * (1 - 0.3 * c.tow) - brake * stop(c.v, g);
  if (throttle < 0.05 && brake < 0.05) a -= 3.5;
  if (level !== "easy") a -= 2.2 * used ** 4;
  if (c.off && c.v > 32) a -= 9 + (c.v - 32) * 0.35;
  c.v = Math.max(0, c.v + a * dt);
  c.x += Math.cos(c.h) * c.v * dt;
  c.y += Math.sin(c.h) * c.v * dt;
  const p = locate(t, c.x, c.y, c.s);
  if (p.s < t.length * 0.2 && c.s > t.length * 0.8) c.laps++;
  else if (p.s > t.length * 0.8 && c.s < t.length * 0.2) c.laps--;
  c.s = p.s; c.lat = p.lat;
  if (Math.abs(c.lat) > WALL) {                     // along the barrier, losing speed
    const q = at(t, c.s, Math.sign(c.lat) * WALL);
    c.x = q.x; c.y = q.y; c.lat = Math.sign(c.lat) * WALL;
    const d = wrapAngle(c.h - q.h);
    if (Math.sign(d) === Math.sign(c.lat)) { c.v *= 1 - Math.min(0.5, Math.abs(Math.sin(d)) * 0.8); c.h = q.h - Math.sign(c.lat) * 0.03; }
  }
}
