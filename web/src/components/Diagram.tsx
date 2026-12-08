import { useEffect, useState } from "react";

/** Small animated pictures for the lessons. Each draws in a 480 by 300 box; `p` loops from 0 to 1. */
export default function Diagram({ id, step, still = false }: { id: string; step: number; still?: boolean }) {
  const [p, setP] = useState(still ? 0.55 : 0);
  useEffect(() => {
    if (still) return;
    let raf = 0, t0 = 0;
    const tick = (n: number) => { t0 ||= n; setP(((n - t0) / 6000) % 1); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [id, step, still]);
  const D = { weekend: Weekend, tyres: Tyres, undercut: step === 0 ? Pit : Undercut, overtaking: Overtake, safetycar: Safety, flags: Flags, qualifying: Quali, points: Points }[id];
  return <svg viewBox="0 0 480 300" className="size-full" aria-hidden fontFamily="Inter, sans-serif">{D ? <D p={p} step={step} /> : null}</svg>;
}

interface P { p: number; step: number }
const RED = "#e8112d", BLUE = "#4781d7", W = "#fff", DIM = "rgba(255,255,255,.35)";
const ease = (x: number) => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

function Car({ x, y, c, label, o = 1 }: { x: number; y: number; c: string; label?: string; o?: number }) {
  return (
    <g transform={`translate(${x} ${y})`} opacity={o}>
      <path d="M24 0 L8 -4 L2 -9 L-14 -8 L-17 0 L-14 8 L2 9 L8 4 Z" fill={c} />
      <rect x="-20" y="-11" width="4" height="22" rx="1" fill={c} /><rect x="21" y="-10" width="4" height="20" rx="1" fill={c} />
      {[[-11, -13], [-11, 8], [10, -12], [10, 7]].map(([a, b]) => <rect key={`${a}${b}`} x={a - 4} y={b} width="9" height="5" rx="1.5" fill="#0b0b0f" stroke="rgba(255,255,255,.25)" strokeWidth=".6" />)}
      {label && <text y="-20" textAnchor="middle" fontSize="13" fontWeight="700" fill={W}>{label}</text>}
    </g>
  );
}
const Road = ({ y, h = 74, c = "#24242b" }: { y: number; h?: number; c?: string }) => <><rect x="0" y={y - h / 2} width="480" height={h} fill={c} rx="8" /><line x1="10" x2="470" y1={y} y2={y} stroke="rgba(255,255,255,.16)" strokeWidth="2" strokeDasharray="16 14" /></>;

function Weekend({ p, step }: P) {
  const days: [string, string[]][] = step === 3 ? [["Fri", ["Practice", "Sprint quali"]], ["Sat", ["Sprint", "Qualifying"]], ["Sun", ["Race"]]] : [["Fri", ["Practice 1", "Practice 2"]], ["Sat", ["Practice 3", "Qualifying"]], ["Sun", ["Race"]]];
  return <>{days.map(([d, list], i) => {
    const on = step === 3 ? Math.floor(p * 3) === i : i === step;
    return (
      <g key={d} transform={`translate(${i * 162} 0)`} opacity={on ? 1 : 0.4}>
        <text x="75" y="44" textAnchor="middle" fontSize="28" fontWeight="700" fill={W}>{d}</text>
        {list.map((s, k) => { const big = s === "Race", y = big ? 70 : 70 + k * 104; return <g key={s}><rect x="0" y={y} width="150" height={big ? 196 : 92} rx="16" fill={big ? RED : s.includes("uali") ? "#8a4bd6" : s === "Sprint" ? "#ff8000" : "#33333d"} /><text x="75" y={y + (big ? 108 : 53)} textAnchor="middle" fontSize={big ? 30 : 18} fontWeight="700" fill={W}>{s}</text></g>; })}
      </g>
    );
  })}</>;
}

function Tyres({ p, step }: P) {
  const kinds = step === 3 ? [["Inter", "#3dd05c", 0, 0], ["Wet", "#2f8cff", 0, 0]] as const : [["Soft", "#ff3b3b", 0.98, 0.62], ["Medium", "#ffd21f", 0.84, 0.34], ["Hard", "#f2f2f2", 0.72, 0.14]] as const;
  return <>{kinds.map(([n, c, grip, wear], i) => {
    const cx = kinds.length === 2 ? 150 + i * 180 : 80 + i * 160, worn = step === 0 ? 0 : p, g = Math.max(0.06, grip - wear * worn * 1.25);
    return (
      <g key={n}>
        <g transform={`translate(${cx} 104) rotate(${p * 720})`}><circle r="66" fill="#15151a" stroke="#3a3a42" strokeWidth="2" /><circle r="52" fill="none" stroke={c} strokeWidth="12" strokeDasharray="70 11.7" /><circle r="34" fill="#0b0b0f" /><circle r="30" fill="none" stroke="#3a3a42" strokeWidth="6" strokeDasharray="12 10" /></g>
        <text x={cx} y="208" textAnchor="middle" fontSize="20" fontWeight="700" fill={W}>{n}</text>
        {step !== 3 && <><rect x={cx - 58} y="226" width="116" height="14" rx="7" fill="rgba(255,255,255,.12)" /><rect x={cx - 58} y="226" width={116 * g} height="14" rx="7" fill={c} /></>}
      </g>
    );
  })}{step !== 3 ? <text x="240" y="276" textAnchor="middle" fontSize="15" fill={DIM}>{step === 0 ? "grip when new" : `grip after ${Math.round(p * 30)} laps`}</text> : [...Array(26)].map((_, i) => { const y = ((i * 53) % 300 + p * 900) % 320; return <line key={i} x1={(i * 71) % 480} x2={(i * 71) % 480 - 6} y1={y} y2={y + 18} stroke="rgba(130,180,255,.4)" strokeWidth="2" />; })}</>;
}

function Pit({ p }: P) {
  const race = 30 + p * 900, slow = p < 0.12 ? p / 0.12 * 0.1 : p < 0.4 ? 0.1 + (p - 0.12) * 0.9 : p < 0.55 ? 0.352 : 0.352 + (p - 0.55) * 0.95, x = 30 + slow * 520;
  const y = 210 + (x < 110 ? -90 * (1 - ease((x - 40) / 70)) : x > 370 ? -90 * ease((x - 370) / 70) : 0), stopped = p >= 0.4 && p < 0.55;
  return <>
    <Road y={120} /><path d="M40 120 C90 120 80 210 130 210 L350 210 C400 210 390 120 440 120" fill="none" stroke="#2f2f38" strokeWidth="44" />
    <rect x="170" y="240" width="110" height="26" rx="6" fill="#3d8bff" opacity=".5" /><text x="225" y="258" textAnchor="middle" fontSize="14" fontWeight="700" fill={W}>Pit crew</text>
    <Car x={race > 480 ? 520 : race} y={104} c={BLUE} /><Car x={Math.min(x, 460)} y={Math.max(120, Math.min(210, y))} c={RED} />
    <text x="240" y="44" textAnchor="middle" fontSize="22" fontWeight="700" fill={W}>{stopped ? "New tyres: 2.4 seconds" : p < 0.4 ? "Slowing for the pit lane" : "About 20 seconds lost in all"}</text>
  </>;
}

function Undercut({ p, step }: P) {
  // Positions along a straight, relative to the camera.
  const over = step === 3, f = p;
  const first = over ? BLUE : RED;     // who stops first
  const redX = over ? lerp(170, 178, f) : f < 0.18 ? 190 : f < 0.34 ? lerp(190, 60, ease((f - 0.18) / 0.16)) : f < 0.62 ? lerp(60, 150, (f - 0.34) / 0.28) : f < 0.8 ? lerp(150, 330, ease((f - 0.62) / 0.18)) : 330;
  const bluX = over ? 250 : f < 0.62 ? 250 : f < 0.8 ? lerp(250, 240, ease((f - 0.62) / 0.18)) : 240;
  const say = over ? "Red stays out while blue stops" : f < 0.18 ? "Red is stuck behind blue" : f < 0.34 ? "Red pits first" : f < 0.62 ? "New tyres: red is flying" : f < 0.8 ? "Now blue has to pit" : "Red is ahead!";
  const ro = over ? [lerp(190, 190, 0), 0] : [0, 0];
  void ro; void first;
  const o2 = over ? { red: f < 0.6 ? 190 : lerp(190, 330, ease((f - 0.6) / 0.2)), blue: f < 0.15 ? 250 : f < 0.35 ? lerp(250, 70, ease((f - 0.15) / 0.2)) : lerp(70, 210, Math.min(1, (f - 0.35) / 0.4)) } : null;
  const pitR = !over && f > 0.18 && f < 0.34, pitB = over ? f > 0.15 && f < 0.35 : f > 0.62 && f < 0.8;
  return <>
    <Road y={150} /><rect x="0" y="212" width="480" height="46" rx="8" fill="#1b1b21" /><text x="240" y="241" textAnchor="middle" fontSize="13" fill={DIM}>pit lane</text>
    {[...Array(6)].map((_, i) => <rect key={i} x={((i * 96 - p * 2400) % 576 + 576) % 576 - 60} y="106" width="34" height="4" rx="2" fill="rgba(255,255,255,.14)" />)}
    <Car x={o2 ? o2.blue : bluX} y={pitB ? 235 : 160} c={BLUE} /><Car x={o2 ? o2.red : redX} y={pitR ? 235 : 140} c={RED} />
    <text x="240" y="62" textAnchor="middle" fontSize="24" fontWeight="700" fill={W}>{over && f > 0.8 ? "Red comes out in front" : say}</text>
  </>;
}

function Overtake({ p, step }: P) {
  const b = 300, a = p < 0.55 ? lerp(60, 205, ease(p / 0.55)) : lerp(205, 420, ease((p - 0.55) / 0.35)), y = p < 0.5 ? 160 : lerp(160, 126, ease((p - 0.5) / 0.12)), close = b - a < 130 && a < b;
  if (step === 1) {
    const t = p * Math.PI, q = Math.max(0, t - 0.5 - 0.15 * Math.sin(p * 3)), pt = (v: number, r: number): [number, number, number] => [240 - Math.cos(v) * r, 270 - Math.sin(v) * r, (v * 180) / Math.PI - 90];
    const [x1, y1, r1] = pt(t, 170), [x2, y2, r2] = pt(q, 170 + p * 16);
    return <><path d="M40 290 A200 200 0 0 1 440 290" fill="none" stroke="#24242b" strokeWidth="84" /><g transform={`translate(${x1} ${y1}) rotate(${r1})`}><Car x={0} y={0} c={BLUE} />{[0, 1, 2].map((i) => <path key={i} d={`M${-34 - i * 14} -12 q -8 12 0 24`} fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="3" />)}</g><g transform={`translate(${x2} ${y2}) rotate(${r2 - 8})`}><Car x={0} y={0} c={RED} /></g><text x="240" y="40" textAnchor="middle" fontSize="22" fontWeight="700" fill={W}>Messy air: red slides wide</text></>;
  }
  return <>
    <Road y={150} h={110} />
    {step !== 1 && <path d={`M${b - 26} 146 L${b - 190} 122 L${b - 190} 198 L${b - 26} 174 Z`} fill="rgba(120,180,255,.16)" />}
    <Car x={b} y={160} c={BLUE} /><Car x={a} y={y} c={RED} />
    {step >= 2 && close && <g><rect x="150" y="36" width="180" height="42" rx="21" fill="#21d07a" /><text x="240" y="64" textAnchor="middle" fontSize="18" fontWeight="700" fill="#04140b">{step === 2 ? "Overtake Mode" : "DRS open"}</text></g>}
    {!(step >= 2 && close) && <text x="240" y="64" textAnchor="middle" fontSize="22" fontWeight="700" fill={W}>{a > b ? "Through!" : step >= 2 ? "Catching up" : "In the slipstream"}</text>}
    <text x="240" y="250" textAnchor="middle" fontSize="18" fill={DIM}>{a < b ? `${((b - a) / 130).toFixed(1)} seconds behind` : ""}</text>
  </>;
}

function Safety({ p, step }: P) {
  const virt = step === 3, k = virt ? 0 : ease(p / 0.6), spread = [0, 120, 205, 300, 380];
  return <>
    <Road y={160} c={p > 0.04 ? "#3a3314" : "#24242b"} />
    {!virt && <g opacity={ease(p * 6)}><rect x="404" y="148" width="46" height="24" rx="6" fill="#ffd21f" /><rect x="418" y="142" width="18" height="8" rx="3" fill={Math.floor(p * 24) % 2 ? "#ff9d00" : "#7a4d00"} /><text x="427" y="130" textAnchor="middle" fontSize="13" fontWeight="700" fill="#ffd21f">Safety Car</text></g>}
    {spread.map((s, i) => <Car key={i} x={lerp(410 - s, 362 - i * 58, k)} y={160} c={["#e8112d", "#4781d7", "#ff8000", "#00d7b6", "#b6babd"][i]} />)}
    <text x="240" y="64" textAnchor="middle" fontSize="23" fontWeight="700" fill={W}>{virt ? "Everyone slows, gaps stay" : step === 2 ? "Pit now? It costs half as much" : p < 0.5 ? "The leader was well clear..." : "...and now they're all together"}</text>
    {step === 2 && <g><rect x="90" y="226" width="300" height="16" rx="8" fill="rgba(255,255,255,.12)" /><rect x="90" y="226" width={lerp(300, 150, k)} height="16" rx="8" fill="#ffd21f" /><text x="240" y="268" textAnchor="middle" fontSize="15" fill={DIM}>time lost in a pit stop</text></g>}
  </>;
}

function Flags({ p, step }: P) {
  const c = ["#ffd21f", "#e10600", "#2f6fe0", "#fff"][Math.min(step, 3)], n = 14;
  const wave = (x: number) => Math.sin(x * 0.75 - p * Math.PI * 8) * 9 * (x / n);
  return <>
    <rect x="96" y="30" width="9" height="250" rx="4" fill="#8a8a96" />
    {[...Array(n)].map((_, i) => [...Array(8)].map((__, j) => { const y0 = 44 + j * 19, a = wave(i), b = wave(i + 1), x = 105 + i * 20; return <path key={`${i}-${j}`} d={`M${x} ${y0 + a} L${x + 20.5} ${y0 + b} L${x + 20.5} ${y0 + 19.5 + b} L${x} ${y0 + 19.5 + a} Z`} fill={step >= 3 ? ((i + j) % 2 ? "#111" : "#fff") : c} />; }))}
  </>;
}

function Quali({ p, step }: P) {
  const left = [22, 16, 10][step], out = step < 2 ? 6 : 0, f = ease((p - 0.35) / 0.3);
  return <>{[...Array(22)].map((_, i) => {
    const gone = i >= left, going = i >= left - out && !gone, x = 24 + (i % 8) * 56, y = 80 + Math.floor(i / 8) * 64;
    return <g key={i} opacity={gone ? 0.1 : going ? 1 - f * 0.85 : 1} transform={`translate(${x} ${y + (going ? f * 14 : 0)})`}><rect width="46" height="46" rx="12" fill={going && f > 0 ? "#5a2a2a" : i === 0 && step === 2 ? "#e10600" : "#3a3a46"} /><text x="23" y="30" textAnchor="middle" fontSize="18" fontWeight="700" fill={W}>{i + 1}</text></g>;
  })}<text x="240" y="48" textAnchor="middle" fontSize="24" fontWeight="700" fill={W}>{step === 2 ? "The fastest gets pole" : `${left} cars, ${out} knocked out`}</text></>;
}

function Points({ p, step }: P) {
  const pts = step === 1 ? [8, 7, 6, 5, 4, 3, 2, 1] : [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], f = ease(p * 2.2);
  if (step === 2) return <>{[["Driver", "Antonelli", 442, "#00d7b6", 100], ["Team", "Mercedes", 736, "#00d7b6", 300]].map(([a, b, v, c, x]) => <g key={a as string} transform={`translate(${x} 0)`}><rect x="-80" y="54" width="190" height="210" rx="20" fill="#24242b" /><text x="15" y="96" textAnchor="middle" fontSize="16" fill={DIM}>{a}</text><text x="15" y="136" textAnchor="middle" fontSize="24" fontWeight="700" fill={W}>{b}</text><text x="15" y="212" textAnchor="middle" fontSize="56" fontWeight="800" fill={c as string}>{Math.round((v as number) * f)}</text></g>)}</>;
  return <>{pts.map((v, i) => { const w = 480 / pts.length, h = (v / pts[0]) * 190 * f; return <g key={i}><rect x={i * w + 4} y={250 - h} width={w - 8} height={h} rx="8" fill={["#ffd21f", "#c9ccd2", "#c98a4c"][i] ?? "#3a3a46"} /><text x={i * w + w / 2} y={240 - h} textAnchor="middle" fontSize="20" fontWeight="700" fill={W}>{v}</text><text x={i * w + w / 2} y="280" textAnchor="middle" fontSize="15" fill={DIM}>{i + 1}</text></g>; })}</>;
}
