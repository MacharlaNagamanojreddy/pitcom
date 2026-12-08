import { useEffect, useMemo, useRef, useState } from "react";
import { useSize } from "../lib/useSize";
import { api } from "../lib/api";
import { fitter, fmtLap, tyre } from "../lib/replay";
import type { GhostData, SessionData } from "../lib/types";
import { Legend, Loading, Notice, PickChip, TyreDot } from "./ui";
import LineChart from "./LineChart";

function idxAtTime(times: number[], t: number) {
  let lo = 0, hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < t) lo = mid + 1; else hi = mid;
  }
  return lo;
}

export default function Ghost({ data, slug }: { data: SessionData; slug: string }) {
  const codes = useMemo(() => Object.keys(data.drivers).sort((a, b) => {
    const best = (c: string) => Math.min(...(data.laps[c] ?? []).map((l) => l.time_ms ?? Infinity));
    return best(a) - best(b);
  }), [data]);
  const [a, setA] = useState(codes[0]);
  const [b, setB] = useState(codes[1] ?? codes[0]);
  const [lapA, setLapA] = useState("");
  const [lapB, setLapB] = useState("");
  const [g, setG] = useState<GhostData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [hoverD, setHoverD] = useState<number | null>(null);

  useEffect(() => {
    let stale = false;
    setLoading(true); setErr(null);
    api.ghost(slug, a, b, lapA || undefined, lapB || undefined)
      .then((r) => { if (stale) return; setG(r); setT(0); setPlaying(true); })
      .catch((e) => { if (!stale) { setG(null); setErr(e.message); } })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [slug, a, b, lapA, lapB]);

  const tMax = g ? Math.max(g.time_a[g.time_a.length - 1], g.time_b[g.time_b.length - 1]) : 0;

  useEffect(() => {
    if (!playing || !g) return;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setT((v) => {
        const nv = v + dt * rate;
        return nv > tMax + 1.5 ? 0 : nv;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, g, rate, tMax]);

  const colA = data.drivers[a]?.color ?? "#e10600";
  const colB0 = data.drivers[b]?.color ?? "#00d2be";
  const colB = colB0.toLowerCase() === colA.toLowerCase() ? "#c9c9d6" : colB0;

  const lapOptions = (c: string) => (data.laps[c] ?? []).filter((l) => l.time_ms && !l.pit_in && !l.pit_out);

  const iA = g ? idxAtTime(g.time_a, t) : 0;
  const iB = g ? idxAtTime(g.time_b, t) : 0;
  const markD = hoverD ?? (g ? g.distance[iA] : null);

  const dist = g?.distance ?? [];
  const km = (v: number) => `${(v / 1000).toFixed(1)} km`;
  const gap = g && g.a.time_ms && g.b.time_ms ? (g.b.time_ms - g.a.time_ms) / 1000 : null;

  return (
    <div className="mx-auto w-full max-w-[1500px] p-4">
      <div className="mb-3.5 flex flex-wrap items-center gap-4">
        <Picker label="Car A" color={colA} codes={codes} code={a} setCode={(c) => { setA(c); setLapA(""); }} lap={lapA} setLap={setLapA} laps={lapOptions(a)} />
        <span className="display text-dim">vs</span>
        <Picker label="Car B" color={colB} codes={codes} code={b} setCode={(c) => { setB(c); setLapB(""); }} lap={lapB} setLap={setLapB} laps={lapOptions(b)} />
      </div>

      {err && <Notice>{err}</Notice>}
      {loading && <Loading>Lining up both laps… The first comparison in a session reads the raw telemetry and can take up to a minute.</Loading>}

      {g && !loading && (
        <>
          <div className="mb-3.5 grid grid-cols-[1fr_auto_1fr] items-stretch gap-3.5 max-md:grid-cols-1">
            <LapCard who={g.a} color={colA} />
            <div className="flex flex-col items-center justify-center px-5">
              <div className="display num text-[32px] text-flag">{gap == null ? "–" : `${gap >= 0 ? "+" : ""}${gap.toFixed(3)}s`}</div>
              <div className="text-xs text-dim">{gap == null ? "" : gap >= 0 ? `${g.a.driver} is faster` : `${g.b.driver} is faster`}</div>
            </div>
            <LapCard who={g.b} color={colB} />
          </div>

          <div className="mb-3.5 grid gap-3.5 lg:grid-cols-2">
            <section className="panel flex flex-col">
              <div className="flex items-center justify-between gap-3">
                <h3 className="section-title">On track</h3>
                <div className="mb-3 flex items-center gap-1.5">
                  <button className="inline-flex size-[30px] items-center justify-center rounded-full bg-accent text-[11px] font-black transition hover:bg-accent2" onClick={() => setPlaying((p) => !p)}>{playing ? "❚❚" : "▶"}</button>
                  {[0.5, 1, 2, 4].map((r) => (
                    <PickChip key={r} on={rate === r} onClick={() => setRate(r)}>{r}×</PickChip>
                  ))}
                  <span className="num w-12 text-right text-dim">{t.toFixed(1)}s</span>
                </div>
              </div>
              <GhostMap g={g} iA={iA} iB={iB} colA={colA} colB={colB} hoverD={hoverD} />
              <input className="my-2 w-full" type="range" min={0} max={tMax} step={0.05} value={Math.min(t, tMax)}
                onChange={(e) => { setPlaying(false); setT(+e.target.value); }} />
              <Legend items={[{ label: `${g.a.driver} faster`, color: colA }, { label: `${g.b.driver} faster`, color: colB }]} />
            </section>

            <section className="panel">
              <h3 className="section-title">Gap along the lap <span className="font-normal tracking-normal normal-case text-dim">(above zero: {g.a.driver} ahead)</span></h3>
              <LineChart height={170} zeroLine marker={markD} onHoverX={setHoverD}
                series={[{ name: "Δ", color: "#ffd21f", xs: dist, ys: g.delta, width: 2 }]}
                yFmt={(v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}s`} xFmt={km} />
              <h3 className="section-title mt-4">Speed</h3>
              <LineChart height={170} marker={markD} onHoverX={setHoverD}
                series={[
                  { name: g.a.driver, color: colA, xs: dist, ys: g.speed_a },
                  { name: g.b.driver, color: colB, xs: dist, ys: g.speed_b },
                ]}
                yFmt={(v) => `${v.toFixed(0)}`} xFmt={km} yLabel="km/h" />
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <h3 className="section-title mt-4">Throttle</h3>
                  <LineChart height={110} marker={markD} onHoverX={setHoverD} yMin={0} yMax={100}
                    series={[
                      { name: g.a.driver, color: colA, xs: dist, ys: g.throttle_a, width: 1.4 },
                      { name: g.b.driver, color: colB, xs: dist, ys: g.throttle_b, width: 1.4 },
                    ]}
                    yFmt={(v) => `${v.toFixed(0)}%`} xFmt={km} />
                </div>
                <div>
                  <h3 className="section-title mt-4">Brake</h3>
                  <LineChart height={110} marker={markD} onHoverX={setHoverD} yMin={0} yMax={1} step
                    series={[
                      { name: g.a.driver, color: colA, xs: dist, ys: g.brake_a, width: 1.4 },
                      { name: g.b.driver, color: colB, xs: dist, ys: g.brake_b, width: 1.4 },
                    ]}
                    yFmt={(v) => (v < 0.25 ? "off" : v > 0.75 ? "on" : "")} xFmt={km} />
                </div>
                <div className="col-span-2">
                  <h3 className="section-title mt-4">Gear</h3>
                  <LineChart height={110} marker={markD} onHoverX={setHoverD} yMin={1} yMax={8} step
                    series={[
                      { name: g.a.driver, color: colA, xs: dist, ys: g.gear_a, width: 1.4 },
                      { name: g.b.driver, color: colB, xs: dist, ys: g.gear_b, width: 1.4 },
                    ]}
                    yFmt={(v) => v.toFixed(0)} xFmt={km} />
                </div>
              </div>
            </section>
          </div>

          {g.corners.length > 0 && <CornerTable g={g} colA={colA} colB={colB} onHover={setHoverD} />}
          <section className="panel mt-3.5">
            <h3 className="section-title">Mini-sectors</h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(78px,1fr))] gap-1.5">
              {g.mini_sectors.map((m, i) => {
                const d = m.b_s - m.a_s;
                return (
                  <div key={i} className="flex flex-col rounded-lg border-b-[3px] bg-bg2 px-2 py-1 text-[11px]" style={{ borderColor: m.faster === g.a.driver ? colA : colB }} title={`${km(m.from_m)}–${km(m.to_m)}`}>
                    <span className="text-dim">{i + 1}</span>
                    <b style={{ color: m.faster === g.a.driver ? colA : colB }}>{m.faster}</b>
                    <span className="num">{Math.abs(d).toFixed(3)}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** Who gains where, with speeds and braking points. */
function CornerTable({ g, colA, colB, onHover }: { g: GhostData; colA: string; colB: string; onHover: (d: number | null) => void }) {
  const most = Math.max(0.02, ...g.corners.map((c) => Math.abs(c.gain)));
  const A = g.a.driver, B = g.b.driver;
  const best = [...g.corners].sort((x, y) => Math.abs(y.gain) - Math.abs(x.gain))[0];
  return (
    <section className="panel">
      <h3 className="section-title mb-1">Corner by corner</h3>
      <p className="mb-4 text-sm text-muted">The biggest difference is at turn {best.name}, where {best.gain > 0 ? A : B} gains {Math.abs(best.gain).toFixed(3)}s. Braking points come from data sampled about four times a second, so they're good to 10 or 20 metres.</p>
      <table className="w-full text-[14px]">
        <thead><tr className="text-[13px] text-muted"><th className="pb-2 text-left font-medium">Turn</th><th className="pb-2 font-medium">Time gained</th><th className="pb-2 text-right font-medium">Slowest {A}</th><th className="pb-2 text-right font-medium">Slowest {B}</th><th className="pb-2 text-right font-medium">Brakes {A}</th><th className="pb-2 text-right font-medium">Brakes {B}</th></tr></thead>
        <tbody>
          {g.corners.map((c) => (
            <tr key={c.name} className="border-t border-white/[0.06] hover:bg-white/[0.04]" onMouseEnter={() => onHover(c.at_m)} onMouseLeave={() => onHover(null)}>
              <td className="py-1.5 font-display text-lg font-bold">{c.name}</td>
              <td className="py-1.5">
                <div className="relative mx-auto h-6 max-w-[420px]" title={`${c.gain > 0 ? A : B} gains ${Math.abs(c.gain).toFixed(3)}s`}>
                  <i className="absolute inset-y-0 left-1/2 w-px bg-white/25" />
                  <i className="absolute inset-y-1 rounded-sm" style={c.gain > 0 ? { right: "50%", width: `${(c.gain / most) * 38}%`, background: colA } : { left: "50%", width: `${(-c.gain / most) * 38}%`, background: colB }} />
                  <span className="num absolute top-0.5 text-[13px]" style={c.gain > 0 ? { right: `calc(50% + ${(c.gain / most) * 38}% + 8px)` } : { left: `calc(50% + ${(-c.gain / most) * 38}% + 8px)` }}>{Math.abs(c.gain).toFixed(3)}</span>
                </div>
              </td>
              <td className="num py-1.5 text-right">{c.min_a} km/h</td><td className="num py-1.5 text-right">{c.min_b} km/h</td>
              <td className="num py-1.5 text-right text-white/75">{c.brake_a != null ? `${c.brake_a} m` : "–"}</td><td className="num py-1.5 text-right text-white/75">{c.brake_b != null ? `${c.brake_b} m` : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Picker({ label, color, codes, code, setCode, lap, setLap, laps }: {
  label: string; color: string; codes: string[]; code: string; setCode: (c: string) => void;
  lap: string; setLap: (l: string) => void; laps: { lap: number; time_ms: number | null; compound: string | null }[];
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-l-4 border-line bg-panel px-2.5 py-2" style={{ borderLeftColor: color }}>
      <span className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">{label}</span>
      <select className="field" value={code} onChange={(e) => setCode(e.target.value)}>
        {codes.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <select className="field" value={lap} onChange={(e) => setLap(e.target.value)}>
        <option value="">Fastest lap</option>
        {laps.map((l) => (
          <option key={l.lap} value={String(l.lap)}>Lap {l.lap} · {fmtLap(l.time_ms)} · {tyre(l.compound).short}</option>
        ))}
      </select>
    </div>
  );
}

function LapCard({ who, color }: { who: GhostData["a"]; color: string }) {
  return (
    <div className="rounded-lg border border-t-[3px] border-line bg-panel px-3.5 py-3" style={{ borderTopColor: color }}>
      <div className="display text-lg" style={{ color }}>{who.driver}</div>
      <div className="num text-[28px] font-extrabold">{fmtLap(who.time_ms)}</div>
      <div className="text-xs text-dim">Lap {who.lap} · <TyreDot color={tyre(who.compound).color} /> {who.compound?.toLowerCase() ?? "?"}{who.tyre_life != null ? `, ${who.tyre_life} laps old` : ""}</div>
    </div>
  );
}

function GhostMap({ g, iA, iB, colA, colB, hoverD }: { g: GhostData; iA: number; iB: number; colA: string; colB: string; hoverD: number | null }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const size = useSize(cv);
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth * dpr, H = c.clientHeight * dpr;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, W, H);
    const P = fitter(g.x_a, g.y_a, W, H, 30 * dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#20202c";
    ctx.lineWidth = 20 * dpr;
    ctx.beginPath();
    g.x_a.forEach((x, k) => { const [px, py] = P(x, g.y_a[k]); if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
    ctx.closePath();
    ctx.stroke();
    // Colour each mini-sector by who was faster through it.
    ctx.lineWidth = 7 * dpr;
    for (const m of g.mini_sectors) {
      const k0 = idxAtTime(g.distance, m.from_m), k1 = idxAtTime(g.distance, m.to_m);
      ctx.strokeStyle = m.faster === g.a.driver ? colA : colB;
      ctx.beginPath();
      for (let k = k0; k <= k1 && k < g.x_a.length; k++) {
        const [px, py] = P(g.x_a[k], g.y_a[k]);
        if (k === k0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    if (hoverD != null) {
      const k = idxAtTime(g.distance, hoverD);
      const [px, py] = P(g.x_a[k], g.y_a[k]);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(px, py, 12 * dpr, 0, Math.PI * 2); ctx.stroke();
    }
    const car = (x: number, y: number, col: string, label: string, dy: number) => {
      const [px, py] = P(x, y);
      ctx.fillStyle = col;
      ctx.strokeStyle = "#0b0b12";
      ctx.lineWidth = 3 * dpr;
      ctx.beginPath(); ctx.arc(px, py, 8 * dpr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = `700 ${11 * dpr}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = "#fff";
      ctx.textAlign = "left";
      ctx.fillText(label, px + 12 * dpr, py + dy * dpr);
    };
    car(g.x_b[iB], g.y_b[iB], colB, g.b.driver, 14);
    car(g.x_a[iA], g.y_a[iA], colA, g.a.driver, -6);
  }, [g, iA, iB, colA, colB, hoverD, size]);
  return <div className="relative min-h-[420px] w-full flex-1"><canvas ref={cv} className="absolute inset-0 block size-full" /></div>;
}
