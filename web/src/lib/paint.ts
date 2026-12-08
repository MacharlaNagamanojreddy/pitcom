/** Drawing for share cards and clips. These get posted publicly, so they use only Pitcom's own
 *  artwork: codes, numbers and team colours. No photos, cars or team logos. */
import { carStates, fitter, fmtGap, leaderLap, statusAt, STATUS, tyre } from "./replay";
import type { Battle } from "./battle";
import type { Moment, SessionData, SimResult, Strategy } from "./types";

export type G = CanvasRenderingContext2D;
export const CARD = { w: 1080, h: 1350 };
export const CLIP = { w: 1080, h: 1920, fps: 30 };
const DISPLAY = '"Titillium Web"', SANS = "Inter";
const MARK = new Path2D("M15.5 53V15a4.5 4.5 0 0 1 4.5-4.5h17a17.5 17.5 0 0 1 0 35v-9a8.5 8.5 0 0 0 0-17H24.5V53z");
const RED = "#e10600";

export async function loadFonts() {
  await Promise.all([`700 40px ${DISPLAY}`, `900 40px ${DISPLAY}`, `400 30px ${SANS}`, `500 30px ${SANS}`, `700 30px ${SANS}`].map((f) => document.fonts.load(f)));
}

const rgb = (h: string) => { const m = /^#?([0-9a-f]{6})/i.exec(h); const n = parseInt(m ? m[1] : "8a8aa0", 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export function mix(a: string, b: string, f: number) {
  const x = rgb(a), y = rgb(b);
  return `rgb(${x.map((v, i) => Math.round(v * f + y[i] * (1 - f))).join(",")})`;
}

/** The canvas as a file. (toBlob crawls while the window is hidden, so this doesn't use it.) */
export function toFile(cv: HTMLCanvasElement, type: "image/png" | "image/jpeg", quality?: number): Blob {
  const bin = atob(cv.toDataURL(type, quality).split(",")[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

interface TextStyle { size: number; weight?: number; font?: string; color?: string; align?: CanvasTextAlign; max?: number }
/** One line of text, shrunk to fit `max`. Returns its width. */
export function text(g: G, s: string, x: number, y: number, o: TextStyle) {
  let size = o.size;
  const set = () => { g.font = `${o.weight ?? 500} ${size}px ${o.font ?? SANS}`; };
  set();
  while (o.max && g.measureText(s).width > o.max && size > 12) { size -= 1; set(); }
  g.fillStyle = o.color ?? "#fff";
  g.textAlign = o.align ?? "left";
  g.textBaseline = "alphabetic";
  g.fillText(s, x, y);
  return g.measureText(s).width;
}

/** Wrapped headline, at most `lines` lines. Returns the y after the last line. */
function headline(g: G, s: string, x: number, y: number, size: number, max: number, lines = 3) {
  for (; size > 30; size -= 4) {
    g.font = `700 ${size}px ${DISPLAY}`;
    const out: string[] = [];
    let cur = "";
    for (const w of s.split(" ")) {
      const next = cur ? `${cur} ${w}` : w;
      if (g.measureText(next).width > max && cur) { out.push(cur); cur = w; } else cur = next;
    }
    out.push(cur);
    if (out.length <= lines && out.every((l) => g.measureText(l).width <= max)) {
      for (const l of out) { text(g, l, x, y, { size, weight: 700, font: DISPLAY }); y += size * 1.08; }
      return y;
    }
  }
  return y;
}

function backdrop(g: G, W: number, H: number, color: string) {
  g.fillStyle = "#0b0b0f";
  g.fillRect(0, 0, W, H);
  const r = g.createRadialGradient(W * 0.8, H * 0.05, 0, W * 0.8, H * 0.05, H * 0.85);
  r.addColorStop(0, mix(color, "#09090c", 0.6));
  r.addColorStop(0.5, mix(color, "#0b0b0f", 0.2));
  r.addColorStop(1, "#0b0b0f");
  g.fillStyle = r;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(255,255,255,.022)";
  g.lineWidth = 2;
  g.beginPath();
  for (let x = -H; x < W + H; x += 16) { g.moveTo(x, H); g.lineTo(x + H * 0.53, 0); }
  g.stroke();
}

export function logo(g: G, x: number, y: number, h: number) {
  const k = h / 43;
  g.save();
  g.translate(x, y - 10 * k);
  g.scale(k, k);
  g.save();
  g.transform(1, 0, Math.tan((-7 * Math.PI) / 180), 1, -8, 0);
  g.fillStyle = "#fff";
  g.fill(MARK);
  g.restore();
  g.fillStyle = "#ff2a1c";
  g.beginPath(); g.arc(18.2, 41, 4.3, 0, 7); g.fill();
  g.restore();
  return text(g, "Pitcom", x + 50 * k, y + h * 0.99, { size: h * 1.12, weight: 700, font: DISPLAY });
}

function footer(g: G, W: number, H: number) {
  logo(g, 70, H - 118, 48);
  text(g, "Unofficial fan-made graphic", W - 70, H - 78, { size: 25, color: "rgba(255,255,255,.5)", align: "right" });
}

function heading(g: G, data: SessionData, W: number, y = 112) {
  text(g, `${data.meta.event} ${data.meta.year}`, 70, y, { size: 36, weight: 500, color: "rgba(255,255,255,.75)", max: W - 140 });
}

function round(g: G, x: number, y: number, w: number, h: number, r: number | number[], fill: string | CanvasGradient) {
  g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
}

interface Box { x: number; y: number; w: number; h: number }

function outline(g: G, data: SessionData, b: Box, color: string, width: number, core?: string) {
  const { x, y } = data.track;
  const F = fitter(x, y, b.w, b.h, 24);
  const P = (px: number, py: number): [number, number] => { const [u, v] = F(px, py); return [b.x + u, b.y + v]; };
  const path = new Path2D();
  x.forEach((v, k) => { const [u, w] = P(v, y[k]); if (k) path.lineTo(u, w); else path.moveTo(u, w); });
  path.closePath();
  g.lineJoin = g.lineCap = "round";
  g.strokeStyle = color; g.lineWidth = width; g.stroke(path);
  if (core) { g.strokeStyle = core; g.lineWidth = width * 0.68; g.stroke(path); }
  return P;
}

/** The track with every car on it at time t. `hi` are drawn larger and labelled. */
export function drawMap(g: G, data: SessionData, t: number, b: Box, hi: string[]) {
  const s = statusAt(data, t);
  const edge = s === "5" ? "#b3121b" : s === "4" || s === "6" || s === "7" ? "#c9a400" : "#73737f";
  const P = outline(g, data, b, edge, 22, "#1c1c23");
  const cars = carStates(data, t);
  const order = [...cars].reverse().sort((p, q) => Number(hi.includes(p.code)) - Number(hi.includes(q.code)));
  for (const c of order) {
    if (c.out && t - (data.retire_t[c.code] ?? 0) > 20) continue;
    const [x, y] = P(c.x, c.y), on = hi.includes(c.code);
    g.globalAlpha = c.out ? 0.35 : hi.length && !on ? 0.65 : 1;
    g.beginPath(); g.arc(x, y, on ? 19 : 12, 0, 7);
    g.fillStyle = data.drivers[c.code].color; g.fill();
    g.lineWidth = on ? 6 : 3; g.strokeStyle = on ? "#fff" : "#0e0e13"; g.stroke();
    g.globalAlpha = 1;
  }
  // Labels last, nudged apart when two cars are side by side.
  const used: number[][] = [];
  for (const c of cars.filter((k) => (hi.length ? hi.includes(k.code) : k.pos <= 3) && !k.out)) {
    let [x, y] = P(c.x, c.y);
    x = Math.min(x + 24, b.x + b.w - 150); y = Math.max(y - 64, b.y - 10);
    while (used.some(([u, v]) => Math.abs(u - x) < 150 && Math.abs(v - y) < 52)) y += 54;
    used.push([x, y]);
    const col = data.drivers[c.code].color;
    round(g, x, y, 46, 46, [10, 0, 0, 10], col);
    round(g, x + 46, y, 94, 46, [0, 10, 10, 0], "rgba(8,8,11,.92)");
    text(g, String(c.pos), x + 23, y + 34, { size: 30, weight: 700, color: "#000", align: "center" });
    text(g, c.code, x + 93, y + 34, { size: 30, weight: 700, align: "center" });
  }
  return cars;
}

function tyreDot(g: G, c: string | null, x: number, y: number, r: number) {
  const ty = tyre(c);
  g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = "#1b1b20"; g.fill();
  g.beginPath(); g.arc(x, y, r * 0.8, 0, 7); g.strokeStyle = ty.color; g.lineWidth = r * 0.2; g.stroke();
  text(g, ty.short, x, y + r * 0.34, { size: r * 0.9, weight: 700, align: "center" });
}

export function drawTower(g: G, data: SessionData, t: number, b: Box, rows: number, hi: string[]) {
  const cars = carStates(data, t);
  let list = cars.slice(0, rows);
  for (const code of hi) {          // always show the drivers the story is about
    const c = cars.find((k) => k.code === code);
    if (c && !list.includes(c)) list = [...list.filter((k, i) => i < list.length - 1 || hi.includes(k.code)), c].slice(-rows).sort((p, q) => p.pos - q.pos);
  }
  const h = b.h / rows;
  list.forEach((c, i) => {
    const y = b.y + i * h, d = data.drivers[c.code], on = hi.includes(c.code);
    round(g, b.x, y + 3, b.w, h - 6, 12, on ? mix(d.color, "#141419", 0.45) : "rgba(20,20,25,.88)");
    round(g, b.x, y + 3, 10, h - 6, [12, 0, 0, 12], d.color);
    const m = y + h / 2 + 14;
    text(g, String(c.pos), b.x + 60, m, { size: 38, weight: 700, font: DISPLAY, align: "center", color: "rgba(255,255,255,.75)" });
    text(g, c.code, b.x + 108, m, { size: 38, weight: 700, font: DISPLAY });
    if (b.w > 600) text(g, d.last, b.x + 222, m - 2, { size: 29, color: "rgba(255,255,255,.65)", max: b.w - 546 });
    text(g, fmtGap(c, data.meta.race), b.x + b.w - 96, m - 2, { size: 31, weight: 500, align: "right" });
    tyreDot(g, c.compound, b.x + b.w - 48, y + h / 2, 23);
  });
}

/* ------------------------------------------------------------------ cards */

const CW = CARD.w, CH = CARD.h;
const gapText = (data: SessionData, code: string, winner: string) => {
  const laps = (c: string) => data.laps[c]?.filter((l) => l.end_t != null).length ?? 0;
  const down = laps(winner) - laps(code);
  return code === winner ? "Winner" : down > 0 ? `+${down} lap${down > 1 ? "s" : ""}` : `+${Math.max(0, (data.finish_t[code] ?? 0) - (data.finish_t[winner] ?? 0)).toFixed(3)}s`;
};

export function topThree(data: SessionData) {
  return Object.keys(data.drivers).filter((c) => data.drivers[c].result && data.drivers[c].result! <= 3).sort((a, b) => data.drivers[a].result! - data.drivers[b].result!);
}

function podiumBlocks(g: G, data: SessionData, b: Box, grow = 1) {
  const top = topThree(data);
  const w = (b.w - 40) / 3;
  [1, 0, 2].forEach((k, col) => {
    const code = top[k];
    if (!code) return;
    const d = data.drivers[code], x = b.x + col * (w + 20);
    const full = [0.66, 0.5, 0.4][k] * b.h, h = full * grow, base = b.y + b.h;
    const gr = g.createLinearGradient(0, base - h, 0, base);
    gr.addColorStop(0, mix(d.color, "#0b0b0f", 0.95)); gr.addColorStop(1, mix(d.color, "#0b0b0f", 0.18));
    round(g, x, base - h, w, h, [26, 26, 0, 0], gr);
    g.globalAlpha = Math.max(0, Math.min(1, grow * 2 - 1));
    g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 16;
    text(g, String(k + 1), x + w / 2, base - h + 130, { size: 130, weight: 900, font: DISPLAY, align: "center" });
    g.restore();
    text(g, code, x + w / 2, base - h - 112, { size: 92, weight: 900, font: DISPLAY, align: "center" });
    text(g, d.last, x + w / 2, base - h - 64, { size: 36, weight: 500, align: "center", max: w - 10, color: "rgba(255,255,255,.9)" });
    text(g, data.meta.race ? gapText(data, code, top[0]) : d.team, x + w / 2, base - h - 22, { size: 28, align: "center", max: w - 10, color: "rgba(255,255,255,.65)" });
    g.globalAlpha = 1;
  });
}

export function cardResult(g: G, data: SessionData) {
  const win = topThree(data)[0];
  const d = data.drivers[win];
  backdrop(g, CW, CH, d?.color ?? RED);
  outline(g, data, { x: 420, y: 40, w: 620, h: 420 }, "rgba(255,255,255,.14)", 9);
  heading(g, data, CW);
  headline(g, d ? (data.meta.race ? `${d.last} wins` : `${d.last} is fastest`) : data.meta.event, 66, 232, 124, 900, 2);
  podiumBlocks(g, data, { x: 70, y: 400, w: CW - 140, h: 780 });
  g.fillStyle = "#0b0b0f"; g.fillRect(0, 1180, CW, CH - 1180);
  footer(g, CW, CH);
}

export function cardMoment(g: G, data: SessionData, m: Moment) {
  const c = m.drivers[0];
  backdrop(g, CW, CH, c ? data.drivers[c].color : m.kind === "flag" ? "#c9a400" : RED);
  heading(g, data, CW);
  if (m.lap) text(g, `Lap ${m.lap}`, CW - 70, 112, { size: 36, weight: 700, align: "right" });
  headline(g, m.title, 66, 226, 92, CW - 140, 3);
  drawMap(g, data, m.t, { x: 60, y: 400, w: CW - 120, h: 450 }, m.drivers.slice(0, 2));
  drawTower(g, data, m.t + 2, { x: 70, y: 885, w: CW - 140, h: 300 }, 4, m.drivers.slice(0, 2));
  footer(g, CW, CH);
}

/** Gap between two drivers, lap by lap: above the line A is ahead, below it B is. */
export function drawBattle(g: G, data: SessionData, b: Battle, box: Box, px = 1, hover: number | null = null) {
  const A = data.drivers[b.a].color, sameTeam = A === data.drivers[b.b].color;
  const B = sameTeam ? "#ffffff" : data.drivers[b.b].color;
  const L = box.x + 74 * px, R = box.x + box.w - 12 * px, T = box.y + 12 * px, Bt = box.y + box.h - 40 * px;
  const laps = b.laps;
  if (!laps.length) return { L, R, x: () => L };
  const l0 = laps[0].lap, l1 = laps[laps.length - 1].lap;
  const max = Math.max(1.5, ...laps.map((l) => Math.abs(l.gap))) * 1.12;
  const X = (l: number) => L + ((l - l0) / Math.max(1, l1 - l0)) * (R - L);
  const mid = (T + Bt) / 2, Y = (v: number) => mid - (v / max) * ((Bt - T) / 2);
  g.lineJoin = "round";
  for (const [c, up] of [[A, true], [B, false]] as [string, boolean][]) {
    g.save();
    g.beginPath(); g.rect(L, up ? T : mid, R - L, mid - T); g.clip();
    g.beginPath(); g.moveTo(X(l0), mid);
    laps.forEach((l) => g.lineTo(X(l.lap), Y(l.gap)));
    g.lineTo(X(l1), mid); g.closePath();
    g.fillStyle = mix(c, "#141419", 0.38); g.fill();
    g.beginPath(); laps.forEach((l, i) => (i ? g.lineTo(X(l.lap), Y(l.gap)) : g.moveTo(X(l.lap), Y(l.gap))));
    g.strokeStyle = c; g.lineWidth = 3.5 * px; g.stroke();
    g.restore();
  }
  g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1.5 * px;
  g.beginPath(); g.moveTo(L, mid); g.lineTo(R, mid); g.stroke();
  const step = [0.5, 1, 2, 5, 10, 20, 30, 60, 120].find((s) => max / s <= 2.6) ?? 120;
  for (let v = step; v < max; v += step) for (const s of [v, -v]) text(g, `${v}s`, L - 10 * px, Y(s) + 5 * px, { size: 14 * px, color: "rgba(255,255,255,.55)", align: "right" });
  const every = l1 - l0 > 40 ? 10 : 5;
  for (let l = Math.ceil(l0 / every) * every; l <= l1; l += every) text(g, `L${l}`, X(l), Bt + 28 * px, { size: 14 * px, color: "rgba(255,255,255,.55)", align: "center" });
  text(g, `${b.a} ahead`, L + 10 * px, T + 18 * px, { size: 16 * px, weight: 700, color: A });
  text(g, `${b.b} ahead`, L + 10 * px, Bt - 8 * px, { size: 16 * px, weight: 700, color: B });
  const at = (l: number) => laps.find((q) => q.lap === l)?.gap;
  for (const [ps, up, c] of [[b.pitsA, true, A], [b.pitsB, false, B]] as [number[], boolean, string][]) for (const l of ps) {
    if (l < l0 || l > l1) continue;
    const x = X(l), y = up ? T + 40 * px : Bt - 40 * px;
    g.strokeStyle = mix(c, "#000", 0.6); g.lineWidth = 1.2 * px; g.setLineDash([4 * px, 4 * px]);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, mid); g.stroke(); g.setLineDash([]);
    round(g, x - 18 * px, y - 10 * px, 36 * px, 20 * px, 10 * px, "#fff");
    text(g, "PIT", x, y + 5 * px, { size: 12 * px, weight: 700, color: "#000", align: "center" });
  }
  for (const s of b.swaps) {
    const v = at(s.lap);
    if (v == null) continue;
    g.beginPath(); g.arc(X(s.lap), Y(v), 6 * px, 0, 7); g.fillStyle = "#fff"; g.fill();
    g.lineWidth = 3 * px; g.strokeStyle = s.ahead === b.a ? A : B; g.stroke();
  }
  if (hover != null) {
    g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = px; g.beginPath(); g.moveTo(X(hover), T); g.lineTo(X(hover), Bt); g.stroke();
  }
  return { L, R, x: X };
}

export function cardBattle(g: G, data: SessionData, b: Battle) {
  const a = data.drivers[b.a], z = data.drivers[b.b];
  backdrop(g, CW, CH, a.color);
  heading(g, data, CW);
  const side = (code: string, x: number, al: CanvasTextAlign) => {
    const d = data.drivers[code];
    text(g, code, x, 310, { size: 190, weight: 900, font: DISPLAY, align: al });
    text(g, d.name, x, 368, { size: 38, align: al, max: 440, color: "rgba(255,255,255,.8)" });
    round(g, al === "left" ? x : x - 130, 392, 130, 9, 5, d.color);
  };
  side(b.a, 66, "left"); side(b.b, CW - 66, "right");
  text(g, "v", CW / 2, 290, { size: 76, weight: 700, font: DISPLAY, align: "center", color: "rgba(255,255,255,.6)" });
  round(g, 60, 440, CW - 120, 500, 28, "rgba(16,16,21,.9)");
  drawBattle(g, data, b, { x: 70, y: 460, w: CW - 150, h: 460 }, 1.75);
  const stats: [string, string][] = [[`${b.aheadA}–${b.aheadB}`, "laps ahead"], [String(b.swaps.length), b.swaps.length === 1 ? "swap of places" : "swaps of places"], [`${b.closest.gap.toFixed(1)}s`, `closest, lap ${b.closest.lap}`]];
  stats.forEach(([v, l], i) => {
    const x = 70 + i * 320;
    text(g, v, x, 1070, { size: 96, weight: 700, font: DISPLAY, max: 300 });
    text(g, l, x, 1116, { size: 30, color: "rgba(255,255,255,.65)", max: 300 });
  });
  text(g, z.result && a.result ? `Finished P${a.result} and P${z.result}` : "", 70, 1180, { size: 32, color: "rgba(255,255,255,.75)" });
  footer(g, CW, CH);
}

export function cardDrive(g: G, data: SessionData, what: string, pos: number, order: { code: string; t: number }[], line: string) {
  backdrop(g, CW, CH, pos <= 3 ? RED : "#3671c6");
  outline(g, data, { x: 360, y: 60, w: 680, h: 520 }, "rgba(255,255,255,.16)", 12);
  text(g, "I raced in the real", 70, 130, { size: 44, color: "rgba(255,255,255,.8)" });
  text(g, `${data.meta.event} ${data.meta.year}`, 68, 200, { size: 64, weight: 700, font: DISPLAY, max: CW - 136 });
  text(g, `P${pos}`, 56, 590, { size: 380, weight: 900, font: DISPLAY });
  headline(g, line.replace(/^You beat/, "Beat"), 68, 700, 62, CW - 136, 2);
  const from = Math.max(0, Math.min(pos - 3, order.length - 5));
  order.slice(from, from + 5).forEach((o, i) => {
    const me = o.code === "YOU", y = 830 + i * 72, col = me ? RED : data.drivers[o.code].color;
    round(g, 70, y, CW - 140, 64, 12, me ? "#fff" : "rgba(20,20,25,.9)");
    round(g, 70, y, 12, 64, [12, 0, 0, 12], col);
    text(g, String(from + i + 1), 130, y + 46, { size: 38, weight: 700, font: DISPLAY, align: "center", color: me ? "#000" : "rgba(255,255,255,.7)" });
    text(g, me ? "Me" : data.drivers[o.code].last, 180, y + 46, { size: 38, weight: 700, font: DISPLAY, color: me ? "#000" : "#fff" });
    text(g, from + i === 0 ? "" : `+${(o.t - order[0].t).toFixed(1)}s`, CW - 100, y + 44, { size: 32, align: "right", color: me ? "#000" : "rgba(255,255,255,.75)" });
  });
  void what;
  footer(g, CW, CH);
}

function stintBar(g: G, s: Strategy, total: number, y: number) {
  const edges = [0, ...s.stops.map((x) => x.lap), total], cs = [s.start, ...s.stops.map((x) => x.compound)];
  const w = CW - 140;
  cs.forEach((c, i) => {
    const x = 70 + (edges[i] / total) * w, ww = ((edges[i + 1] - edges[i]) / total) * w - 5, col = tyre(c).color;
    round(g, x, y, ww, 92, 16, mix(col, "#15151a", 0.28));
    round(g, x, y + 82, ww, 10, [0, 0, 16, 16], col);
    if (ww > 70) tyreDot(g, c, x + 44, y + 41, 27);
    if (ww > 150) text(g, String(edges[i + 1] - edges[i]), x + 84, y + 54, { size: 36, weight: 700 });
  });
}

export function cardStrategy(g: G, data: SessionData, code: string, real: Strategy, plan: Strategy, res: SimResult, total: number) {
  const d = data.drivers[code], dl = res.delta_s;
  backdrop(g, CW, CH, d.color);
  heading(g, data, CW);
  text(g, `What if ${d.last}`, 66, 210, { size: 84, weight: 700, font: DISPLAY, max: CW - 132 });
  text(g, "had pitted differently?", 66, 296, { size: 84, weight: 700, font: DISPLAY, max: CW - 132 });
  const same = Math.abs(dl) < 0.05;
  text(g, `${same ? "" : dl > 0 ? "+" : "−"}${Math.abs(dl).toFixed(1)}s`, 62, 570, { size: 220, weight: 900, font: DISPLAY, max: 620, color: same ? "#fff" : dl < 0 ? "#2fe08a" : "#ff8a80" });
  text(g, same ? "same race time" : dl < 0 ? "faster than the real race" : "slower than the real race", 70, 628, { size: 36, color: "rgba(255,255,255,.75)" });
  if (res.projected_position != null) {
    text(g, `P${res.projected_position}`, CW - 66, 570, { size: 220, weight: 900, font: DISPLAY, align: "right", max: 330 });
    text(g, res.projected_position === res.actual_position ? "same as reality" : `really finished P${res.actual_position}`, CW - 70, 628, { size: 36, align: "right", color: "rgba(255,255,255,.75)" });
  }
  text(g, "What if", 70, 760, { size: 36, weight: 700 });
  stintBar(g, plan, total, 786);
  text(g, "What really happened", 70, 970, { size: 36, weight: 700 });
  stintBar(g, real, total, 996);
  text(g, "Simulated with Pitcom's tyre model. Traffic isn't included.", 70, 1160, { size: 28, color: "rgba(255,255,255,.55)" });
  footer(g, CW, CH);
}

/* ------------------------------------------------------------------ clips */

const VW = CLIP.w, VH = CLIP.h;

export function frameRace(g: G, data: SessionData, t: number, o: { caption?: string; hi?: string[]; p: number }) {
  const hi = o.hi ?? [], lead = hi[0] ? data.drivers[hi[0]].color : RED;
  backdrop(g, VW, VH, lead);
  logo(g, 70, 178, 56);
  const cars = carStates(data, t);
  if (data.meta.race) text(g, t < 0 ? "Grid" : `Lap ${leaderLap(data, cars)}/${data.meta.total_laps}`, VW - 70, 228, { size: 52, weight: 700, font: DISPLAY, align: "right" });
  text(g, `${data.meta.event} ${data.meta.year}`, 70, 320, { size: 40, color: "rgba(255,255,255,.75)", max: 640 });
  const s = statusAt(data, t), st = STATUS[s];
  if (s !== "1" && st) {
    const lab = ({ "2": "Yellow flag", "4": "Safety Car", "5": "Red flag", "6": "Virtual Safety Car", "7": "VSC ending" } as Record<string, string>)[s] ?? st.label;
    g.font = `700 32px ${SANS}`;
    const w = g.measureText(lab).width + 48;
    round(g, VW - 70 - w, 278, w, 58, 29, s === "5" ? RED : "#ffd21f");
    text(g, lab, VW - 70 - w / 2, 318, { size: 32, weight: 700, align: "center", color: s === "5" ? "#fff" : "#000" });
  }
  drawMap(g, data, t, { x: 40, y: 380, w: VW - 80, h: 640 }, hi);
  if (o.caption) {
    const k = 1 - Math.pow(1 - Math.min(1, o.p * 6), 3);
    g.save();
    g.beginPath(); g.rect(0, 1030, VW, 190); g.clip();
    g.globalAlpha = k;
    g.translate((1 - k) * -120, 0);
    round(g, 60, 1060, VW - 120, 124, 22, "rgba(10,10,14,.94)");
    round(g, 60, 1060, 16, 124, [22, 0, 0, 22], lead);
    text(g, o.caption, 106, 1140, { size: 56, weight: 700, font: DISPLAY, max: VW - 220 });
    g.restore();
  }
  drawTower(g, data, t, { x: 60, y: 1212, w: VW - 120, h: 420 }, 6, hi);
  text(g, "Unofficial fan-made video", 70, 1690, { size: 26, color: "rgba(255,255,255,.4)" });
}

export function frameTitle(g: G, data: SessionData, p: number, line: string) {
  backdrop(g, VW, VH, RED);
  const k = 1 - Math.pow(1 - Math.min(1, p * 3), 3);
  g.globalAlpha = k;
  logo(g, 70, 178, 56);
  // The circuit draws itself.
  const { x, y } = data.track, F = fitter(x, y, VW - 140, 640, 24), n = Math.max(2, Math.round(x.length * Math.min(1, p * 1.5)));
  g.beginPath();
  for (let i = 0; i < n; i++) { const [u, v] = F(x[i], y[i]); if (i) g.lineTo(70 + u, 420 + v); else g.moveTo(70 + u, 420 + v); }
  if (n >= x.length) g.closePath();
  g.lineJoin = g.lineCap = "round"; g.lineWidth = 16; g.strokeStyle = "#fff"; g.stroke();
  g.translate(0, (1 - k) * 60);
  const end = headline(g, data.meta.event, 66, 1250, 128, VW - 132, 2);
  text(g, `${data.meta.year}, round ${data.meta.round}`, 70, end - 30, { size: 46, color: "rgba(255,255,255,.75)" });
  text(g, line, 70, end + 60, { size: 46, weight: 700 });
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
}

export function framePodium(g: G, data: SessionData, p: number) {
  const win = data.drivers[topThree(data)[0]];
  backdrop(g, VW, VH, win?.color ?? RED);
  logo(g, 70, 178, 56);
  outline(g, data, { x: 380, y: 260, w: 660, h: 420 }, "rgba(255,255,255,.13)", 10);
  text(g, `${data.meta.event} ${data.meta.year}`, 70, 400, { size: 42, color: "rgba(255,255,255,.75)", max: VW - 140 });
  headline(g, win ? (data.meta.race ? `${win.last} wins` : `${win.last} is fastest`) : "", 66, 540, 140, VW - 132, 2);
  podiumBlocks(g, data, { x: 70, y: 780, w: VW - 140, h: 840 }, 1 - Math.pow(1 - Math.min(1, p * 2.2), 3));
  g.fillStyle = "#0b0b0f"; g.fillRect(0, 1620, VW, VH - 1620);
  text(g, "Unofficial fan-made video", 70, 1690, { size: 26, color: "rgba(255,255,255,.4)" });
}
