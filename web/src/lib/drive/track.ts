/** A circuit as an evenly spaced loop, in metres. Distance s runs from the start line. */
export interface Track { n: number; ds: number; length: number; x: Float64Array; y: Float64Array; h: Float64Array; k: Float64Array }

export const HALF_WIDTH = 7.5;      // painted edge
export const WALL = 17;             // barrier

function smooth(a: Float64Array, sigma: number): Float64Array {
  const n = a.length, r = Math.ceil(sigma * 3), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const sum = w.reduce((p, q) => p + q, 0), out = new Float64Array(n);
  for (let i = 0; i < n; i++) { let v = 0; for (let j = -r; j <= r; j++) v += a[(i + j + n * 2) % n] * w[j + r]; out[i] = v / sum; }
  return out;
}

export const wrapAngle = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export function makeTrack(xs: number[], ys: number[], lengthM: number): Track {
  const m = xs.length, d = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) d[i + 1] = d[i] + Math.hypot(xs[(i + 1) % m] - xs[i], ys[(i + 1) % m] - ys[i]);
  const scale = lengthM / d[m], n = Math.round(lengthM / 3), ds = lengthM / n;
  let x = new Float64Array(n), y = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const at = (i * ds) / scale;
    while (j < m - 1 && d[j + 1] <= at) j++;
    const f = (at - d[j]) / Math.max(1e-9, d[j + 1] - d[j]);
    const p = (a: number[]) => {           // Catmull-Rom through the outline
      const a0 = a[(j - 1 + m) % m], a1 = a[j], a2 = a[(j + 1) % m], a3 = a[(j + 2) % m];
      return 0.5 * (2 * a1 + (a2 - a0) * f + (2 * a0 - 5 * a1 + 4 * a2 - a3) * f * f + (3 * a1 - a0 - 3 * a2 + a3) * f * f * f);
    };
    x[i] = p(xs) * scale; y[i] = p(ys) * scale;
  }
  x = smooth(x, 2.5) as Float64Array<ArrayBuffer>; y = smooth(y, 2.5) as Float64Array<ArrayBuffer>;
  const h = new Float64Array(n), k0 = new Float64Array(n);
  for (let i = 0; i < n; i++) h[i] = Math.atan2(y[(i + 1) % n] - y[(i - 1 + n) % n], x[(i + 1) % n] - x[(i - 1 + n) % n]);
  for (let i = 0; i < n; i++) k0[i] = wrapAngle(h[(i + 1) % n] - h[(i - 1 + n) % n]) / (2 * ds);
  return { n, ds, length: lengthM, x, y, h, k: smooth(k0, 3) };
}

export const mod = (a: number, b: number) => ((a % b) + b) % b;

export interface Place { x: number; y: number; h: number; k: number }
export function at(t: Track, s: number, lat = 0): Place {
  const f = mod(s, t.length) / t.ds, i = Math.floor(f) % t.n, j = (i + 1) % t.n, u = f - Math.floor(f);
  const h = t.h[i] + wrapAngle(t.h[j] - t.h[i]) * u;
  return { x: t.x[i] + (t.x[j] - t.x[i]) * u - Math.sin(h) * lat, y: t.y[i] + (t.y[j] - t.y[i]) * u + Math.cos(h) * lat, h, k: t.k[i] + (t.k[j] - t.k[i]) * u };
}

/** Where a point is on the circuit. `near` is the last known s, so parallel straights don't confuse it. */
export function locate(t: Track, x: number, y: number, near: number | null, reach = 60): { s: number; lat: number } {
  let best = 0, bd = Infinity;
  const c = near == null ? 0 : Math.round(mod(near, t.length) / t.ds), span = near == null ? t.n : Math.ceil(reach / t.ds);
  for (let q = near == null ? 0 : -span; q < (near == null ? t.n : span); q++) {
    const i = mod(c + q, t.n), dd = (t.x[i] - x) ** 2 + (t.y[i] - y) ** 2;
    if (dd < bd) { bd = dd; best = i; }
  }
  const h = t.h[best], dx = x - t.x[best], dy = y - t.y[best];
  return { s: mod(best * t.ds + dx * Math.cos(h) + dy * Math.sin(h), t.length), lat: -dx * Math.sin(h) + dy * Math.cos(h) };
}
