import { useEffect, useRef } from "react";
import { useSize } from "../lib/useSize";
import { fitter, type CarState } from "../lib/replay";
import type { SessionData } from "../lib/types";

/** Live track map drawn on a canvas. Click a car to focus it. */
export default function TrackMap({ data, cars, t, focus, pair, onPick, status }: {
  data: SessionData; cars: CarState[]; t: number; focus: string | null; pair?: [string, string] | null; onPick: (c: string) => void; status: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useSize(canvas);
  const screen = useRef<Record<string, [number, number]>>({});
  const trails = useRef<Record<string, [number, number][]>>({});

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth * dpr, h = cv.clientHeight * dpr;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);
    const { x, y, corners } = data.track;
    const P = fitter(x, y, w, h, 40 * dpr);

    // Track
    const path = new Path2D();
    for (let k = 0; k < x.length; k += 1) {
      const [px, py] = P(x[k], y[k]);
      if (k === 0) path.moveTo(px, py); else path.lineTo(px, py);
    }
    path.closePath();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const neutral = status === "4" || status === "6" || status === "7";
    // Flat broadcast-style circuit: a light outline with a darker core.
    ctx.strokeStyle = neutral ? "#c9a400" : status === "5" ? "#b3121b" : "#5a5a66";
    ctx.lineWidth = 14 * dpr;
    ctx.stroke(path);
    ctx.strokeStyle = "#1c1c23";
    ctx.lineWidth = 10 * dpr;
    ctx.stroke(path);

    // Start / finish line
    const [sx, sy] = P(x[0], y[0]);
    const [nx, ny] = P(x[3] ?? x[1], y[3] ?? y[1]);
    const ang = Math.atan2(ny - sy, nx - sx) + Math.PI / 2;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ang);
    for (let k = -4; k < 4; k++) {
      ctx.fillStyle = k % 2 === 0 ? "#fff" : "#111";
      ctx.fillRect(k * 2.5 * dpr, -3 * dpr, 2.5 * dpr, 6 * dpr);
    }
    ctx.restore();

    // Corner numbers
    ctx.font = `600 ${9 * dpr}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = "#6c6c88";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const cx = x.reduce((s, v) => s + v, 0) / x.length, cy = y.reduce((s, v) => s + v, 0) / y.length;
    for (const c of corners) {
      // push labels outward from the track centre
      const dx = c.x - cx, dy = c.y - cy, len = Math.hypot(dx, dy) || 1;
      const [px, py] = P(c.x + (dx / len) * 450, c.y + (dy / len) * 450);
      ctx.fillText(c.n, px, py);
    }

    // Short trail behind the followed car only
    const T = trails.current;
    for (const c of cars) {
      const tr = (T[c.code] ??= []);
      const lastPt = tr[tr.length - 1];
      if (lastPt && Math.hypot(lastPt[0] - c.x, lastPt[1] - c.y) > 900) tr.length = 0;
      if (!lastPt || lastPt[0] !== c.x || lastPt[1] !== c.y) tr.push([c.x, c.y]);
      while (tr.length > 30) tr.shift();
    }
    const hi: string[] = pair ?? (focus ? [focus] : []);
    for (const code of hi) {
      const tr = T[code];
      if (!(tr?.length > 1)) continue;
      ctx.beginPath();
      tr.forEach(([wx, wy], k) => { const [px, py] = P(wx, wy); if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
      ctx.strokeStyle = data.drivers[code].color + "80";
      ctx.lineWidth = 3 * dpr;
      ctx.stroke();
    }

    // Cars, leader on top
    const map: Record<string, [number, number]> = {};
    for (const c of [...cars].reverse()) {
      if (c.out && t - (data.retire_t[c.code] ?? 0) > 20) continue;
      const [px, py] = P(c.x, c.y);
      map[c.code] = [px, py];
      const col = data.drivers[c.code].color;
      const isF = hi.includes(c.code);
      const r = (isF ? 7 : 5.5) * dpr;
      ctx.globalAlpha = c.out ? 0.3 : c.pit ? 0.5 : hi.length && !isF ? (pair ? 0.35 : 0.7) : 1;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = (isF ? 2.5 : 1.5) * dpr;
      ctx.strokeStyle = isF ? "#ffffff" : "#0e0e13";
      ctx.stroke();
      if (isF || (!pair && c.pos <= 3)) {
        ctx.font = `800 ${10.5 * dpr}px Inter, system-ui, sans-serif`;
        ctx.textAlign = "left";
        const posW = ctx.measureText(String(c.pos)).width + 8 * dpr;
        const codeW = ctx.measureText(c.code).width + 9 * dpr;
        const lx = px + r + 4 * dpr, ly = py - r - 14 * dpr, lh = 16 * dpr;
        ctx.fillStyle = col;
        ctx.fillRect(lx, ly, posW, lh);
        ctx.fillStyle = "#0b0b12e6";
        ctx.fillRect(lx + posW, ly, codeW, lh);
        ctx.fillStyle = "#000";
        ctx.fillText(String(c.pos), lx + 4 * dpr, ly + lh / 2 + 0.5 * dpr);
        ctx.fillStyle = "#fff";
        ctx.fillText(c.code, lx + posW + 4.5 * dpr, ly + lh / 2 + 0.5 * dpr);
      }
      ctx.globalAlpha = 1;
    }
    screen.current = map;
  }, [data, cars, t, focus, pair, status, size]);

  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const dpr = window.devicePixelRatio || 1;
    const r = e.currentTarget.getBoundingClientRect();
    const mx = (e.clientX - r.left) * dpr, my = (e.clientY - r.top) * dpr;
    let best: string | null = null, bd = 18 * dpr;
    for (const [code, [px, py]] of Object.entries(screen.current)) {
      const d = Math.hypot(px - mx, py - my);
      if (d < bd) { bd = d; best = code; }
    }
    if (best) onPick(best);
  };

  return <canvas ref={canvas} className="block size-full cursor-crosshair" onClick={click} />;
}
