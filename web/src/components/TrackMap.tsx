import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useSize } from "../lib/useSize";
import { posAt, type CarState, type Fight } from "../lib/replay";
import { ghostAt, type WhatIf } from "../lib/whatif";
import type { SessionData } from "../lib/types";

interface Props {
  data: SessionData; cars: CarState[]; clock: RefObject<number>; focus: string | null; pair: [string, string] | null;
  follow: string[]; fights: Fight[]; flash: Record<string, "up" | "down">; ghost: WhatIf | null; active: boolean; onPick: (c: string) => void; status: string;
}

const FLAG: Record<string, string> = { "2": "#ffd21f", "4": "#ffb300", "5": "#e10600", "6": "#ffb300", "7": "#ffb300" };
const ROAD = 150;      // track units are tenths of a metre

/** The race on a canvas, drawn every frame straight from the playback clock. Click a car to follow it. */
export default function TrackMap(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useSize(canvas);
  const now = useRef(props);
  now.current = props;
  const screen = useRef<Record<string, [number, number]>>({});
  const { data, active } = props;

  const road = useMemo(() => {
    const { x, y } = data.track, path = new Path2D();
    x.forEach((v, k) => (k ? path.lineTo(v, y[k]) : path.moveTo(v, y[k])));
    path.closePath();
    const minX = Math.min(...x), maxX = Math.max(...x), minY = Math.min(...y), maxY = Math.max(...y);
    const cx = x.reduce((s, v) => s + v, 0) / x.length, cy = y.reduce((s, v) => s + v, 0) / y.length;
    return { path, w: maxX - minX || 1, h: maxY - minY || 1, mx: (minX + maxX) / 2, my: (minY + maxY) / 2, cx, cy };
  }, [data]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !active) return;
    const ctx = cv.getContext("2d")!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cam = { x: road.mx, y: road.my, s: 0 };
    let raf = 0, last = performance.now(), seen: Props | null = null, seenT = NaN, settled = false;

    const frame = (ms: number) => {
      raf = requestAnimationFrame(frame);
      const p = now.current, t = p.clock.current ?? 0, dt = Math.min(0.1, (ms - last) / 1000);
      last = ms;
      const dpr = window.devicePixelRatio || 1;
      const W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr);
      if (!W || !H) return;
      const resized = cv.width !== W || cv.height !== H;
      const pulsing = p.status !== "1" || Object.keys(p.flash).length > 0;
      if (p === seen && t === seenT && settled && !resized && !pulsing) return;   // nothing moved
      seen = p; seenT = t;
      if (resized) { cv.width = W; cv.height = H; }

      // Camera: the whole lap, or zoomed on the cars being followed.
      const pad = 52 * dpr, fit = Math.min((W - pad * 2) / road.w, (H - pad * 2) / road.h);
      let aim = { x: road.mx, y: road.my, s: fit };
      if (p.follow.length) {
        const at = p.follow.map((c) => posAt(data, c, t));
        const spread = Math.max(...at.map(([x, y]) => Math.hypot(x - at[0][0], y - at[0][1])));
        aim = { x: at.reduce((s, v) => s + v[0], 0) / at.length, y: at.reduce((s, v) => s + v[1], 0) / at.length, s: Math.max(fit, Math.min(fit * 4, (Math.min(W, H) * 0.5) / (spread || 1))) };
      }
      const ease = cam.s === 0 || calm ? 1 : 1 - Math.exp(-dt * 4.5);
      if (cam.s === 0) cam.s = aim.s;
      cam.x += (aim.x - cam.x) * ease; cam.y += (aim.y - cam.y) * ease; cam.s += (aim.s - cam.s) * ease;
      settled = Math.abs(aim.s - cam.s) < fit * 0.002 && Math.hypot(aim.x - cam.x, aim.y - cam.y) * cam.s < 0.3;
      const P = (x: number, y: number): [number, number] => [W / 2 + (x - cam.x) * cam.s, H / 2 - (y - cam.y) * cam.s];
      const zoom = cam.s / fit, big = Math.max(0, Math.min(1, (zoom - 1.3) / 1.2));

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // Road: edges take the colour of the flag.
      const flag = FLAG[p.status];
      ctx.setTransform(cam.s, 0, 0, -cam.s, W / 2 - cam.x * cam.s, H / 2 + cam.y * cam.s);
      ctx.lineJoin = ctx.lineCap = "round";
      const wide = Math.max(ROAD, (11 * dpr) / cam.s), px = dpr / cam.s;
      if (flag) {
        ctx.globalAlpha = calm ? 0.3 : 0.2 + 0.16 * Math.sin(ms / 260);
        ctx.strokeStyle = flag; ctx.lineWidth = wide + 18 * px; ctx.stroke(road.path);
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = flag ?? "#6a6a78"; ctx.lineWidth = wide + 4 * px; ctx.stroke(road.path);
      ctx.strokeStyle = "#1d1d25"; ctx.lineWidth = wide; ctx.stroke(road.path);
      ctx.setTransform(1, 0, 0, 1, 0, 0);

      const { x, y, corners } = data.track;
      const [sx, sy] = P(x[0], y[0]), [nx, ny] = P(x[3] ?? x[1], y[3] ?? y[1]);
      ctx.save();
      ctx.translate(sx, sy); ctx.rotate(Math.atan2(ny - sy, nx - sx) + Math.PI / 2);
      const cell = (wide * cam.s) / 8;
      for (let k = -4; k < 4; k++) for (let r = 0; r < 2; r++) { ctx.fillStyle = (k + r) % 2 === 0 ? "#fff" : "#111"; ctx.fillRect(k * cell, (r - 1) * cell, cell, cell); }
      ctx.restore();

      ctx.font = `600 ${(9 + big * 4) * dpr}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = "#74748c"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const c of corners) {
        const dx = c.x - road.cx, dy = c.y - road.cy, len = Math.hypot(dx, dy) || 1;
        const [lx, ly] = P(c.x, c.y), off = (wide * cam.s) / 2 + 14 * dpr;
        ctx.fillText(c.n, lx + (dx / len) * off, ly - (dy / len) * off);
      }

      const show = p.cars.filter((c) => !c.out || t - (data.retire_t[c.code] ?? 0) <= 20);
      const hi: string[] = p.pair ?? (p.focus ? [p.focus] : []);
      const place: Record<string, [number, number]> = {};
      for (const c of show) place[c.code] = P(...posAt(data, c.code, t));

      // Trails, from where each car was over the last second or so.
      for (const c of show) {
        if (c.pit || c.out || c.speed < 60) continue;
        ctx.strokeStyle = data.drivers[c.code].color;
        ctx.lineWidth = (hi.includes(c.code) ? 4 : 2.6) * dpr * (1 + big * 0.6);
        let from = place[c.code];
        for (let k = 1; k <= 7; k++) {
          const to = P(...posAt(data, c.code, t - k * 0.16));
          ctx.globalAlpha = 0.5 * (1 - k / 8);
          ctx.beginPath(); ctx.moveTo(...from); ctx.lineTo(...to); ctx.stroke();
          from = to;
        }
      }
      ctx.globalAlpha = 1;

      // Battles: joined up and ringed.
      for (const f of p.fights) {
        const a = place[f.ahead], b = place[f.behind];
        if (!a || !b) continue;
        ctx.strokeStyle = "#ff9a3d"; ctx.lineWidth = 2 * dpr;
        ctx.globalAlpha = 0.9;
        for (const q of [a, b]) { ctx.beginPath(); ctx.arc(q[0], q[1], (10 + big * 8) * dpr, 0, 7); ctx.stroke(); }
        if (zoom > 1.8) {
          ctx.font = `700 ${12 * dpr}px Inter, system-ui`; ctx.fillStyle = "#ff9a3d";
          ctx.fillText(`${f.gap.toFixed(1)}s`, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 30 * dpr);
        }
      }
      ctx.globalAlpha = 1;

      const tag = (label: string, code: string, cx: number, cy: number, r: number, col: string) => {
        ctx.font = `800 ${10.5 * dpr}px Inter, system-ui, sans-serif`;
        ctx.textAlign = "left";
        const a = ctx.measureText(label).width + 8 * dpr, b = ctx.measureText(code).width + 9 * dpr, lx = cx + r + 4 * dpr, ly = cy - r - 14 * dpr, lh = 16 * dpr;
        ctx.fillStyle = col; ctx.fillRect(lx, ly, a, lh);
        ctx.fillStyle = "#0b0b12e6"; ctx.fillRect(lx + a, ly, b, lh);
        ctx.fillStyle = "#000"; ctx.fillText(label, lx + 4 * dpr, ly + lh / 2 + 0.5 * dpr);
        ctx.fillStyle = "#fff"; ctx.fillText(code, lx + a + 4.5 * dpr, ly + lh / 2 + 0.5 * dpr);
        ctx.textAlign = "center";
      };

      for (const c of [...show].reverse()) {
        const [cx, cy] = place[c.code], col = data.drivers[c.code].color, star = hi.includes(c.code);
        const r = (star ? 7 : 5.5) * dpr * (1 + big * 0.35);
        ctx.globalAlpha = c.out ? 0.3 : c.pit ? 0.6 : 1;
        if (p.flash[c.code]) {
          const w = calm ? 0.5 : (ms / 650) % 1;
          ctx.globalAlpha = 1 - w;
          ctx.strokeStyle = p.flash[c.code] === "up" ? "#21d07a" : "#ff5a5a"; ctx.lineWidth = 3 * dpr;
          ctx.beginPath(); ctx.arc(cx, cy, r + w * 22 * dpr, 0, 7); ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const q = P(...posAt(data, c.code, t - 0.12)), dir = Math.atan2(cy - q[1], cx - q[0]);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.fillStyle = col; ctx.strokeStyle = star ? "#fff" : "#0e0e13"; ctx.lineWidth = (star ? 2.2 : 1.4) * dpr;
        if (big > 0.4 && Math.hypot(cx - q[0], cy - q[1]) > 0.5) {
          // Close up: a car from above.
          ctx.rotate(dir);
          const u = dpr * (0.7 + big * 0.55);
          ctx.fillStyle = "#08080b";
          for (const [wx, wy] of [[-10, -7], [-10, 4], [6, -6.5], [6, 4]]) ctx.fillRect(wx * u, wy * u, 6 * u, 3 * u);
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(17 * u, -1.5 * u); ctx.lineTo(17 * u, 1.5 * u); ctx.lineTo(4 * u, 3 * u); ctx.lineTo(-3 * u, 5 * u); ctx.lineTo(-12 * u, 3 * u);
          ctx.lineTo(-12 * u, -3 * u); ctx.lineTo(-3 * u, -5 * u); ctx.lineTo(4 * u, -3 * u); ctx.closePath();
          ctx.stroke(); ctx.fill();
          ctx.fillRect(14 * u, -6 * u, 3 * u, 12 * u); ctx.fillRect(-15 * u, -5.5 * u, 3.5 * u, 11 * u);
          ctx.fillStyle = "#0b0b0f"; ctx.beginPath(); ctx.arc(0, 0, 2 * u, 0, 7); ctx.fill();
        } else { ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke(); }
        ctx.restore();
        if (c.pit && !c.out) tag("PIT", c.code, cx, cy, r, "#ffffff");
        else if (star || p.follow.includes(c.code) || c.pos <= 3 || zoom > 2.2) tag(String(c.pos), c.code, cx, cy, r + big * 8 * dpr, col);
        ctx.globalAlpha = 1;
      }

      // The simulated car from a what-if.
      const g = p.ghost && ghostAt(data, p.ghost, t);
      if (g && p.ghost) {
        const [gx, gy] = P(g.x, g.y), col = data.drivers[p.ghost.code].color;
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 2 * dpr;
        ctx.beginPath(); ctx.arc(gx, gy, 10 * dpr, 0, 7); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.65; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(gx, gy, 6 * dpr, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
        tag(g.pit ? "SIM PIT" : "SIM", p.ghost.code, gx, gy + 34 * dpr, 8 * dpr, "#c9c9d6");
      }
      screen.current = place;
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [data, road, active, size]);

  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const dpr = window.devicePixelRatio || 1, r = e.currentTarget.getBoundingClientRect();
    const mx = (e.clientX - r.left) * dpr, my = (e.clientY - r.top) * dpr;
    let best: string | null = null, bd = 18 * dpr;
    for (const [code, [x, y]] of Object.entries(screen.current)) {
      const d = Math.hypot(x - mx, y - my);
      if (d < bd) { bd = d; best = code; }
    }
    if (best) props.onPick(best);
  };
  return <canvas ref={canvas} className="block size-full cursor-crosshair" onClick={click} />;
}
