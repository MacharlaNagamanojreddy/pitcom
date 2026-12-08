import { useId, useMemo, useState, type ReactNode } from "react";

/** Small SVG charts for the analysis pages. They scale to their container. */

const AX = "rgba(255,255,255,.6)", GRID = "rgba(255,255,255,.08)";

export function nice(lo: number, hi: number, want = 5): number[] {
  const span = hi - lo || 1, raw = span / want, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(+v.toFixed(8));
  return out;
}

export interface XYSeries { name: string; color: string; points: [number, number][]; dash?: boolean; width?: number }

export function XYChart({ series, height = 280, width: W = 720, yFmt = (v) => `${v}`, xFmt = (v) => `${v}`, xLabel, flip, y0, label, marks }: {
  series: XYSeries[]; height?: number; width?: number; yFmt?: (v: number) => string; xFmt?: (v: number) => string; xLabel?: string; flip?: boolean; y0?: number; label: string; marks?: { x: number; color: string }[];
}) {
  const [hx, setHx] = useState<number | null>(null);
  const L = 62, R = 14, T = 12, B = xLabel ? 46 : 30;
  const pts = series.flatMap((s) => s.points);
  const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
  const lo = y0 ?? Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1])), pad = (hi - lo) * 0.06 || 1;
  const yMin = y0 ?? lo - pad, yMax = hi + pad;
  const X = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - R);
  const Y = (v: number) => { const f = (v - yMin) / (yMax - yMin); return flip ? T + f * (height - T - B) : height - B - f * (height - T - B); };
  if (!pts.length) return null;
  const xs = [...new Set(pts.map((p) => p[0]))].sort((a, b) => a - b);
  const near = hx == null ? null : xs.reduce((m, v) => (Math.abs(v - hx) < Math.abs(m - hx) ? v : m), xs[0]);
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${height}`} className="block w-full overflow-visible" role="img" aria-label={label}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHx(x0 + (((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * (x1 - x0)); }} onMouseLeave={() => setHx(null)}>
        {nice(yMin, yMax, 5).map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={GRID} /><text x={L - 10} y={Y(v) + 4} textAnchor="end" fontSize="13" fill={AX}>{yFmt(v)}</text></g>)}
        {nice(x0, x1, 8).filter((v) => v % 1 === 0).map((v) => <text key={v} x={X(v)} y={height - B + 21} textAnchor="middle" fontSize="13" fill={AX}>{xFmt(v)}</text>)}
        {xLabel && <text x={(L + W - R) / 2} y={height - 4} textAnchor="middle" fontSize="13" fill={AX}>{xLabel}</text>}
        {marks?.map((m, i) => <line key={i} x1={X(m.x)} x2={X(m.x)} y1={T} y2={height - B} stroke={m.color} strokeDasharray="4 4" />)}
        {series.map((s) => <polyline key={s.name} points={s.points.map(([a, b]) => `${X(a).toFixed(1)},${Y(b).toFixed(1)}`).join(" ")} fill="none" stroke={s.color} strokeWidth={s.width ?? 2.4} strokeDasharray={s.dash ? "7 6" : undefined} strokeLinejoin="round" />)}
        {near != null && <line x1={X(near)} x2={X(near)} y1={T} y2={height - B} stroke="rgba(255,255,255,.35)" />}
        {near != null && series.map((s) => { const p = s.points.find((q) => q[0] === near); return p ? <circle key={s.name} cx={X(near)} cy={Y(p[1])} r="4.5" fill={s.color} stroke="#121217" strokeWidth="2" /> : null; })}
      </svg>
      <figcaption className="mt-2 flex min-h-6 flex-wrap gap-x-5 gap-y-1 pl-[5%] text-[13px] text-muted">
        {near != null && <span className="font-semibold text-text">{xFmt(near)}</span>}
        {series.map((s) => { const p = near == null ? null : s.points.find((q) => q[0] === near); return <span key={s.name} className="inline-flex items-center gap-2"><svg width="18" height="4"><line x1="0" x2="18" y1="2" y2="2" stroke={s.color} strokeWidth="3" strokeDasharray={s.dash ? "5 4" : undefined} /></svg>{s.name}{p && <b className="num text-text">{yFmt(p[1])}</b>}</span>; })}
      </figcaption>
    </figure>
  );
}

/** Values with their likely range, one row each. */
export function RangeChart({ rows, fmt, label }: { rows: { key: string; name: ReactNode; text: string; v: number; low: number; high: number; color: string }[]; fmt: (v: number) => string; label: string }) {
  const hi = Math.max(...rows.map((r) => r.high)), lo = Math.min(0, ...rows.map((r) => r.low));
  const P = (v: number) => `${((v - lo) / (hi - lo || 1)) * 100}%`;
  return (
    <div role="table" aria-label={label} className="flex flex-col">
      {rows.map((r, i) => (
        <div key={r.key} role="row" title={`${r.text}: ${fmt(r.v)}, likely between ${fmt(r.low)} and ${fmt(r.high)}`} className="grid grid-cols-[26px_minmax(130px,190px)_1fr_76px] items-center gap-4 border-b border-white/[0.05] py-2 last:border-0">
          <span className="text-center font-display text-lg font-bold text-white/55">{i + 1}</span>
          <span className="truncate">{r.name}</span>
          <span className="relative h-6">
            <i className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full opacity-55" style={{ left: P(r.low), right: `calc(100% - ${P(r.high)})`, background: r.color }} />
            <i className="absolute top-1/2 size-3 -translate-1/2 rounded-full ring-2 ring-[#141419]" style={{ left: P(r.v), background: r.color }} />
          </span>
          <b className="num text-right text-sm">{fmt(r.v)}</b>
        </div>
      ))}
    </div>
  );
}

export function GroupBars({ groups, series, fmt, label }: { groups: { name: string; values: number[] }[]; series: { name: string; color: string }[]; fmt: (v: number) => string; label: string }) {
  const top = Math.max(...groups.flatMap((g) => g.values));
  return (
    <div role="img" aria-label={label}>
      <div className="flex flex-col gap-5">
        {groups.map((g) => (
          <div key={g.name} className="grid grid-cols-[150px_1fr] items-center gap-4">
            <span className="text-[15px] font-medium">{g.name}</span>
            <div className="flex flex-col gap-1.5">
              {g.values.map((v, i) => <div key={i} className="flex items-center gap-3"><div className="h-5 rounded-r-md" style={{ width: `${(v / top) * 82}%`, background: series[i].color }} /><b className="num text-sm">{fmt(v)}</b></div>)}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap gap-5 text-[13px] text-muted">{series.map((s) => <span key={s.name} className="inline-flex items-center gap-2"><i className="size-3 rounded-sm" style={{ background: s.color }} />{s.name}</span>)}</div>
    </div>
  );
}

/** Model against reality: on the diagonal they agree. */
export function Agreement({ points, label, band }: { points: { actual: number; model: number; text: string }[]; label: string; band: number }) {
  const id = useId(), S = 440, M = 46;
  const hi = useMemo(() => Math.ceil(Math.max(...points.flatMap((p) => [p.actual, p.model])) / 10) * 10, [points]);
  const P = (v: number) => M + (v / hi) * (S - M - 10), Q = (v: number) => S - M - (v / hi) * (S - M - 10);
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto block w-full max-w-[460px]" role="img" aria-label={label}>
      <clipPath id={id}><rect x={M} y={10} width={S - M - 10} height={S - M - 10} /></clipPath>
      {nice(0, hi, 6).map((v) => <g key={v}><line x1={M} x2={S - 10} y1={Q(v)} y2={Q(v)} stroke={GRID} /><text x={M - 8} y={Q(v) + 4} fontSize="12" textAnchor="end" fill={AX}>{v}</text><text x={P(v)} y={S - M + 18} fontSize="12" textAnchor="middle" fill={AX}>{v}</text></g>)}
      <g clipPath={`url(#${id})`}>
        <polygon points={`${P(0)},${Q(-band)} ${P(0)},${Q(band)} ${P(hi)},${Q(hi + band)} ${P(hi)},${Q(hi - band)}`} fill="rgba(33,208,122,.14)" />
        <line x1={P(0)} y1={Q(0)} x2={P(hi)} y2={Q(hi)} stroke="rgba(255,255,255,.4)" strokeDasharray="5 5" />
        {points.map((p, i) => <circle key={i} cx={P(p.actual)} cy={Q(p.model)} r="4" fill={Math.abs(p.actual - p.model) <= band ? "#21d07a" : "#ff8a5c"} opacity=".75"><title>{p.text}</title></circle>)}
      </g>
      <text x={(M + S) / 2} y={S - 4} fontSize="13" textAnchor="middle" fill={AX}>lap the team really stopped on</text>
      <text transform={`translate(13 ${(S - M) / 2}) rotate(-90)`} fontSize="13" textAnchor="middle" fill={AX}>lap the model would choose</text>
    </svg>
  );
}
