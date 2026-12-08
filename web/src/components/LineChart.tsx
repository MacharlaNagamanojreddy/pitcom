import { useEffect, useRef, useState } from "react";
import { useSize } from "../lib/useSize";

export interface Series {
  name: string;
  color: string;
  xs: number[];
  ys: (number | null)[];
  width?: number;
  dash?: number[];
  dim?: boolean;
}

/** Small dependency-free canvas line chart with a hover readout. */
export default function LineChart({
  series, height = 220, invertY = false, yFmt = (v) => v.toFixed(1), xFmt = (v) => v.toFixed(0),
  xLabel, yLabel, zeroLine = false, yMin, yMax, marker, onHoverX, step = false,
}: {
  series: Series[];
  height?: number;
  invertY?: boolean;
  yFmt?: (v: number) => string;
  xFmt?: (v: number) => string;
  xLabel?: string;
  yLabel?: string;
  zeroLine?: boolean;
  yMin?: number;
  yMax?: number;
  marker?: number | null;
  onHoverX?: (x: number | null) => void;
  step?: boolean;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const size = useSize(cv);
  const [hover, setHover] = useState<number | null>(null);
  const geom = useRef<{ x0: number; x1: number; px0: number; px1: number } | null>(null);

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth * dpr, H = c.clientHeight * dpr;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, W, H);

    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of series) {
      for (let k = 0; k < s.xs.length; k++) {
        const y = s.ys[k];
        if (y == null || !isFinite(y)) continue;
        x0 = Math.min(x0, s.xs[k]); x1 = Math.max(x1, s.xs[k]);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    }
    if (!isFinite(x0)) { geom.current = null; return; }
    if (yMin != null) y0 = yMin;
    if (yMax != null) y1 = yMax;
    if (zeroLine) { y0 = Math.min(y0, 0); y1 = Math.max(y1, 0); }
    if (y1 === y0) { y1 += 1; y0 -= 1; }
    const padY = (y1 - y0) * 0.06;
    if (yMin == null) y0 -= padY;
    if (yMax == null) y1 += padY;

    const L = 52 * dpr, R = 12 * dpr, T = 10 * dpr, B = 26 * dpr;
    const px = (x: number) => L + ((x - x0) / (x1 - x0 || 1)) * (W - L - R);
    const py = (y: number) => {
      const f = (y - y0) / (y1 - y0);
      return invertY ? T + f * (H - T - B) : H - B - f * (H - T - B);
    };
    geom.current = { x0, x1, px0: L / dpr, px1: (W - R) / dpr };

    // grid
    ctx.font = `${10 * dpr}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = "#77778f";
    ctx.strokeStyle = "#ffffff0d";
    ctx.lineWidth = dpr;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const yTicks = yMin == null && yMax == null ? niceTicks(y0, y1, 4) : Array.from({ length: 5 }, (_, k) => y0 + ((y1 - y0) * k) / 4);
    for (const v of yTicks) {
      const yy = py(v);
      ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(W - R, yy); ctx.stroke();
      ctx.fillText(yFmt(v), L - 6 * dpr, yy);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const seen = new Set<string>();
    for (const v of niceTicks(x0, x1, 6)) {
      if (seen.has(xFmt(v)) || (xFmt(v).startsWith("L") && v % 1 !== 0)) continue;   // whole laps only
      seen.add(xFmt(v));
      ctx.fillText(xFmt(v), px(v), H - B + 8 * dpr);
    }
    if (zeroLine) {
      ctx.strokeStyle = "#ffffff30";
      ctx.beginPath(); ctx.moveTo(L, py(0)); ctx.lineTo(W - R, py(0)); ctx.stroke();
    }
    if (xLabel) { ctx.textAlign = "right"; ctx.fillText(xLabel, W - R, T); }
    if (yLabel) { ctx.textAlign = "left"; ctx.fillText(yLabel, L + 6 * dpr, T); }

    // series (dim first so highlighted ones sit on top)
    const ordered = [...series].sort((a, b) => Number(!!b.dim) - Number(!!a.dim));
    for (const s of ordered) {
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = s.dim ? 0.18 : 1;
      ctx.lineWidth = (s.width ?? 1.8) * dpr;
      ctx.setLineDash((s.dash ?? []).map((d) => d * dpr));
      ctx.lineJoin = "round";
      ctx.beginPath();
      let pen = false, lastY = 0;
      for (let k = 0; k < s.xs.length; k++) {
        const y = s.ys[k];
        if (y == null || !isFinite(y)) { pen = false; continue; }
        const X = px(s.xs[k]), Y = py(y);
        if (!pen) ctx.moveTo(X, Y);
        else if (step) { ctx.lineTo(X, lastY); ctx.lineTo(X, Y); }
        else ctx.lineTo(X, Y);
        pen = true; lastY = Y;
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);

    const mark = hover ?? marker;
    if (mark != null) {
      ctx.strokeStyle = hover != null ? "#ffffff70" : "#e10600";
      ctx.lineWidth = dpr;
      ctx.beginPath(); ctx.moveTo(px(mark), T); ctx.lineTo(px(mark), H - B); ctx.stroke();
    }
  }, [series, hover, marker, invertY, yFmt, xFmt, xLabel, yLabel, zeroLine, yMin, yMax, step, height, size]);

  const move = (e: React.MouseEvent) => {
    const g = geom.current;
    if (!g) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const f = (e.clientX - r.left - g.px0) / (g.px1 - g.px0);
    if (f < 0 || f > 1) { setHover(null); onHoverX?.(null); return; }
    const x = g.x0 + f * (g.x1 - g.x0);
    setHover(x);
    onHoverX?.(x);
  };

  const readout = hover == null ? null : series.filter((s) => !s.dim).slice(0, 8).map((s) => {
    let best = -1, bd = Infinity;
    for (let k = 0; k < s.xs.length; k++) {
      const d = Math.abs(s.xs[k] - hover);
      if (d < bd) { bd = d; best = k; }
    }
    const v = best >= 0 ? s.ys[best] : null;
    return { name: s.name, color: s.color, v };
  });

  return (
    <div className="relative w-full" style={{ height }}>
      <canvas ref={cv} className="block size-full" onMouseMove={move} onMouseLeave={() => { setHover(null); onHoverX?.(null); }} />
      {readout && (
        <div className="pointer-events-none absolute top-1.5 right-3.5 min-w-28 rounded-lg border border-line2 bg-[#0b0b12ee] px-2.5 py-1.5 text-[11px]">
          <div className="text-dim">{xFmt(hover!)}</div>
          {readout.map((r) => (
            <div key={r.name} className="flex items-center gap-1.5"><i className="size-2 rounded-lg" style={{ background: r.color }} />{r.name} <b className="num ml-auto pl-2.5">{r.v == null ? "–" : yFmt(r.v)}</b></div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Round-number tick values (1, 2 or 5 × 10ⁿ apart) inside [a, b]. */
function niceTicks(a: number, b: number, want: number): number[] {
  const span = b - a;
  if (!(span > 0)) return [a];
  const raw = span / want;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((st) => st >= raw * 0.7) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
