import type { Lap, SessionData } from "./types";
import { fmtLap, index } from "./replay";

/** One call from the AI engineer to a driver. Written from the timing data, never a real team's radio. */
export interface Call { t: number; text: string; p: 1 | 2 | 3 }

const tyreName = (c: string | null) => ({ SOFT: "softs", MEDIUM: "mediums", HARD: "hards", INTERMEDIATE: "inters", WET: "wets" })[c ?? ""] ?? "new tyres";

export function calls(d: SessionData, me: string): Call[] {
  if (!d.meta.race || !d.drivers[me]) return [];
  let seed = d.meta.year * 31 + d.meta.round + me.charCodeAt(0) * 7 + me.charCodeAt(2);
  const pick = (a: string[]) => a[Math.floor(((seed = (seed * 16807 + 7) % 2147483647) / 2147483647) * a.length)];
  const out: Call[] = [];
  const say = (t: number, p: Call["p"], ...a: string[]) => out.push({ t, p, text: pick(a) });
  const N = (c: string) => d.drivers[c].last, S = d.samples, T = d.meta.total_laps;
  const laps = d.laps[me] ?? [], done = Math.min(d.finish_t[me] ?? Infinity, d.retire_t[me] ?? Infinity);
  const at = (c: string, t: number) => { const { i } = index(d, t); const s = S[c]; return { pos: s.pos[i], gap: s.gap[i], pit: !!s.pit[i], out: (d.retire_t[c] ?? Infinity) <= t }; };
  const byPos = (t: number, pos: number) => Object.keys(S).find((c) => { const a = at(c, t); return a.pos === pos && !a.out && !a.pit; });
  const lapOf = (c: string, t: number): Lap | undefined => d.laps[c]?.find((l) => l.start_t != null && l.end_t != null && l.start_t <= t && t < l.end_t);
  const between = (ahead: string, behind: string, t: number) => {
    const a = at(ahead, t).gap, b = at(behind, t).gap;
    return a != null && b != null && a >= 0 && b >= 0 ? (b - a) / 10 : null;
  };
  const calm = (t: number) => !d.track_status.some((s) => "4567".includes(s.status) && s.start <= t && (s.end == null || t < s.end));

  say(-4.6, 2, "Radio check. Lights coming on, have a good one.", "Okay, focus on the start. Clutch as we practised.");
  for (const s of d.track_status) {
    if (s.start < 0 || s.start > done) continue;
    if (s.status === "4") say(s.start + 1, 3, "Safety Car, Safety Car. Stay positive on the delta.");
    if (s.status === "6") say(s.start + 1, 3, "Virtual Safety Car, VSC deployed. Watch your delta.");
    if (s.status === "7") say(s.start + 1, 3, "VSC ending. Get ready to go.");
    if (s.status === "5") say(s.start + 1, 3, "Red flag, red flag. Slow down and come back to the pits.");
    if (s.status === "2") say(s.start + 1, 2, "Yellow flag out there. Be careful.");
  }
  laps.forEach((l, i) => {
    if (l.end_t == null || l.start_t == null) return;
    const next = laps[i + 1];
    if (l.pit_in && next) say(l.end_t - 24, 3, `Box this lap, box box. ${tyreName(next.compound)[0].toUpperCase() + tyreName(next.compound).slice(1)} are ready.`, `Box, box. We're going to ${tyreName(next.compound)}.`);
    else if (l.pit_in && d.retire_t[me] != null) say(l.end_t - 24, 3, "Box, box. We need to bring the car in.");
    if (l.pit_out) {
      const t = l.start_t + 28, pos = at(me, t).pos, ahead = byPos(t, pos - 1), g = ahead ? between(ahead, me, t) : null;
      say(t, 2, `You're out in P${pos}.${ahead && g != null && g < 12 ? ` ${N(ahead)} is ${g.toFixed(1)} ahead.` : ""} Bring the tyres in gently.`);
    }
    const left = T - l.lap;
    if (l.end_t < done) {
      if (left === 10) say(l.end_t + 4, 2, `Ten laps to go. You're P${at(me, l.end_t + 4).pos}.`);
      if (left === 1) say(l.end_t + 3, 3, `Last lap. P${at(me, l.end_t + 3).pos}, bring it home.`);
    }
    if (l.lap < 3 || l.lap % 2 || left < 1 || l.pit_in || l.pit_out) return;
    const t = l.end_t + 14;
    if (t > done || !calm(t)) return;
    const pos = at(me, t).pos, ahead = byPos(t, pos - 1), behind = byPos(t, pos + 1);
    const ga = ahead ? between(ahead, me, t) : null, gb = behind ? between(me, behind, t) : null;
    const age = lapOf(me, t)?.tyre_life;
    if (behind && gb != null && gb < 1) say(t, 2, `${N(behind)} is right with you, ${gb.toFixed(1)} behind. Defend if you need to.`, `Gap behind ${gb.toFixed(1)}, that's ${N(behind)}. Keep it tidy.`);
    else if (ahead && ga != null && ga < 3) {
      const other = lapOf(ahead, t)?.tyre_life, diff = age != null && other != null ? other - age : 0;
      say(t, 2, `Gap to ${N(ahead)} ${ga.toFixed(1)}${diff >= 3 ? `. Their tyres are ${diff} laps older` : diff <= -3 ? `. Their tyres are ${-diff} laps fresher` : ""}. ${ga < 1 ? "You're in range, go get them." : "Keep pushing."}`);
    } else if (behind && gb != null && gb < 3) say(t, 1, `${N(behind)} behind, ${gb.toFixed(1)}. You're okay for now.`);
    else if (l.lap % 6 === 0) {
      if (pos === 1 && gb != null) say(t, 1, `You're leading by ${gb.toFixed(1)}. Nice and smooth.`);
      else say(t, 1, `P${pos}.${ahead && ga != null ? ` ${N(ahead)} is ${ga.toFixed(1)} up the road.` : ""}${age != null && age >= 15 ? ` Tyres are ${age} laps old, look after them.` : ""}`);
    }
  });
  for (const e of d.events) {
    if (e.t < 100 || e.t > done || !e.drivers.includes(me)) continue;
    if (e.kind === "overtake") {
      const pos = at(me, e.t + 1).pos, [a, b] = e.drivers;
      if (a === me) say(e.t + 1.5, 2, `Great move on ${N(b)}. P${pos}.`, `That's ${N(b)} done. You're P${pos}, keep going.`);
      else if (b === me) say(e.t + 1.5, 2, `${N(a)} is through. P${pos}. Stay with it.`, `Okay, lost one to ${N(a)}. P${pos}, head down.`);
    } else if (e.kind === "fastest_lap" && e.drivers[0] === me) {
      const l = laps.filter((x) => x.time_ms && x.end_t != null && x.end_t <= e.t + 1).sort((x, y) => x.time_ms! - y.time_ms!)[0];
      say(e.t + 2, 2, `Fastest lap, ${fmtLap(l?.time_ms)}. Very nice.`);
    }
  }
  if (d.finish_t[me] != null) {
    const p = d.drivers[me].result;
    say(d.finish_t[me] + 1, 3, p === 1 ? "Yes! P1, P1! You've won the race!" : p && p <= 3 ? `That's a podium! P${p}. Brilliant drive.` : p && p <= 10 ? `Chequered flag. P${p}, good points.` : `Chequered flag.${p ? ` P${p} today.` : ""} We'll look at it together.`);
  } else if (d.retire_t[me] != null) say(d.retire_t[me] + 2, 3, "Okay, stop the car safely. I'm sorry, that's our race.");
  // Important calls win when two would overlap.
  const kept: Call[] = [];
  for (const c of [...out].sort((a, b) => b.p - a.p || a.t - b.t)) if (kept.every((k) => Math.abs(k.t - c.t) > 11)) kept.push(c);
  return kept.sort((a, b) => a.t - b.t);
}
