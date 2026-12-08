import { undercuts } from "./insights";
import type { Moment, SessionData } from "./types";

/** One thing to say. `hype` runs from 0 (filling a quiet spell) to 3 (shouting). */
export interface Line { t: number; text: string; hype: 0 | 1 | 2 | 3 }

const TH = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth", "twenty-first", "twenty-second"];
const th = (n: number | null | undefined) => TH[n ?? 0] || `P${n}`;
const s1 = (v: number) => `${v.toFixed(1)} seconds`;

/** The whole commentary for a session, written from the timing data. */
export function script(d: SessionData, moments: Moment[]): Line[] {
  let seed = d.meta.year * 31 + d.meta.round;
  const pick = (a: string[]) => a[Math.floor(((seed = (seed * 16807 + 7) % 2147483647) / 2147483647) * a.length)];
  const N = (c: string) => d.drivers[c].last;
  const out: Line[] = [];
  const say = (t: number, hype: Line["hype"], ...a: string[]) => out.push({ t, hype, text: pick(a) });
  if (!d.meta.race) {
    say(d.meta.t0 + 4, 1, `Welcome to ${d.meta.kind.toLowerCase()} for the ${d.meta.event}.`);
    for (const g of d.meta.segments) say(g.start + 2, 1, `${g.name} is under way.`);
    let best: string | null = null;
    for (const m of moments) {
      if (m.kind === "flag") say(m.t, 3, "Red flag! The session is stopped.", "And it's a red flag. Everybody back to the pits.");
      else if (m.kind === "fastest") {
        const c = m.drivers[0], time = /(\d:\d\d\.\d{3})/.exec(m.title)?.[1] ?? "";
        say(m.t, m.score >= 8 ? 3 : 1, best && best !== c ? `${N(c)} knocks ${N(best)} off the top! ${time}.` : `${N(c)} goes fastest, ${time}.`, `That's the new benchmark. ${N(c)}, ${time}.`);
        best = c;
      }
    }
    return tidy(out);
  }

  const T = d.meta.total_laps, codes = Object.keys(d.drivers);
  const lapRow = (c: string, lap: number) => d.laps[c]?.find((l) => l.lap === lap);
  const order = (lap: number) => codes.map((c) => ({ c, t: lapRow(c, lap)?.end_t ?? null })).filter((x): x is { c: string; t: number } => x.t != null).sort((a, b) => a.t - b.t);
  const grid = codes.filter((c) => d.drivers[c].grid).sort((a, b) => d.drivers[a].grid! - d.drivers[b].grid!);

  say(-4.8, 1, `${N(grid[0])} on pole, ${N(grid[1])} alongside. The lights are coming on.`);
  say(0.4, 3, "And they're racing!", "Lights out! The race is on!");
  const one = order(1);
  if (one.length > 4) {
    const up = moments.find((m) => m.kind === "start" && m.drivers[0]);
    say(Math.min(40, one[0].t * 0.5), 2, d.drivers[one[0].c].grid === 1 ? `${N(one[0].c)} keeps the lead off the line, with ${N(one[1].c)} chasing hard.` : `${N(one[0].c)} has come through to lead from ${th(d.drivers[one[0].c].grid)} on the grid!`);
    say(one[0].t + 2, 1, `End of lap one. ${N(one[0].c)} leads ${N(one[1].c)} and ${N(one[2].c)}.${up ? ` And what a start from ${N(up.drivers[0])}, up to ${th(lapRow(up.drivers[0], 1)?.pos)}.` : ""}`);
  }

  for (const m of moments) {
    const [a, b] = m.drivers;
    if (m.kind === "overtake" && m.score >= 3) {
      const p = th(+(/P(\d+)/.exec(m.title)?.[1] ?? 0)), big = m.score >= 7;
      say(m.t, big ? 3 : 2, `${N(a)} goes past ${N(b)}! Up into ${p}!`, `Here comes ${N(a)}... and that's through on ${N(b)} for ${p}!`, `${N(a)} makes the move on ${N(b)}, and it sticks. ${p[0].toUpperCase() + p.slice(1)} place.`);
    } else if (m.kind === "lead") {
      if (m.score >= 10) say(m.t, 3, `We have a new leader! ${N(a)} takes it from ${N(b)}!`, `${N(a)} hits the front! ${N(b)} has lost the lead!`);
      else if (m.score >= 9) say(m.t, 3, `Trouble for ${N(b)}! ${N(a)} inherits the lead!`);
      else say(m.t, 1, `${N(b)} comes in, so ${N(a)} takes over the lead for now.`, `That hands the lead to ${N(a)}, with ${N(b)} in the pits.`);
    } else if (m.kind === "flag") {
      if (m.title === "Safety Car") say(m.t, 3, "Safety Car! That bunches everybody up, and it could change this race.");
      else if (m.title === "Red flag") say(m.t, 3, "Red flag! The race is stopped.");
      else say(m.t, 2, "Virtual Safety Car. Everyone slows down, and a pit stop now costs a lot less time.", "It's a Virtual Safety Car. Who's brave enough to pit?");
    } else if (m.kind === "retire") {
      const top = m.score >= 6, p = /P(\d+)/.exec(m.title)?.[1];
      say(m.t, m.score >= 9 ? 3 : top ? 2 : 1, top && p ? `Oh no, ${N(a)} is out! That was ${th(+p)} place, and it's gone.` : `${N(a)} is out of the race.`, top && p ? `Heartbreak for ${N(a)}, out from ${th(+p)}.` : `It's all over for ${N(a)}.`);
    } else if (m.kind === "pit" && m.lap) {
      const row = lapRow(a, m.lap), next = lapRow(a, m.lap + 1);
      if (!row?.pos || row.pos > 6 || moments.some((x) => x.kind === "lead" && x.drivers[1] === a && Math.abs(x.t - m.t) < 45)) continue;
      const fit = next?.compound ? `, on to the ${next.compound.toLowerCase()}s` : "";
      say(m.t, 1, `${N(a)} pits from ${th(row.pos)}${fit}.`, row.tyre_life ? `In comes ${N(a)}, after ${row.tyre_life} laps on those ${(row.compound ?? "").toLowerCase()}s.` : `In comes ${N(a)}.`);
    } else if (m.kind === "fastest") {
      const r = m.lap ? lapRow(a, m.lap) : null;
      if (r?.end_t != null) say(r.end_t, 2, `Fastest lap of the race! ${N(a)}, ${m.title.split(", ")[1]}.`);
    } else if (m.kind === "finish") {
      const [w, two, three] = m.drivers;
      say(m.t, 3, `${N(w)} wins the ${d.meta.event}!`, `There it is! Victory for ${N(w)} in the ${d.meta.event}!`);
      if (two && d.finish_t[two] != null) say(Math.max(d.finish_t[two] + 0.5, m.t + 5), 1, `${N(two)} takes second, ${s1(d.finish_t[two] - d.finish_t[w])} back${three ? `, and ${N(three)} completes the podium` : ""}.`);
    }
  }
  for (const u of undercuts(d)) {
    say(u.t, 2, u.kind === "undercut" ? `The undercut has worked! ${N(u.a)} stopped first, and is now ahead of ${N(u.b)}.` : `Staying out longer has paid off. ${N(u.a)} comes out ahead of ${N(u.b)}. That's the overcut.`);
  }

  // Laps that always deserve a word, then something for the quiet stretches.
  for (const [left, hype, text] of [[10, 1, "Ten laps to go."], [5, 1, "Five laps left."], [1, 2, "This is the final lap!"]] as [number, Line["hype"], string][]) {
    const o = order(T - left);
    if (T > left + 5 && o.length > 1) say(o[0].t + 1, hype, `${text} ${N(o[0].c)} leads${o[1].t - o[0].t < 3 ? `, but ${N(o[1].c)} is right there` : ` by ${s1(o[1].t - o[0].t)}`}.`);
  }
  let turn = 0;
  for (let lap = 3; lap < T; lap++) {
    const o = order(lap), was = order(lap - 2);
    if (o.length < 6) continue;
    const t = o[0].t + 8;
    if (out.some((l) => Math.abs(l.t - t) < 45)) continue;
    const ideas: string[] = [];
    const g = o[1].t - o[0].t, g0 = (was.find((x) => x.c === o[1].c)?.t ?? 0) - (was.find((x) => x.c === o[0].c)?.t ?? 0), gain = (g0 - g) / 2;
    if (g < 25 && Math.abs(gain) < 3 && gain > 0.15 && g0 > 0) ideas.push(`${N(o[1].c)} is catching ${N(o[0].c)}. The gap is down to ${s1(g)}.`);
    const i = o.slice(0, 10).findIndex((x, k) => k > 0 && x.t - o[k - 1].t < 1);
    if (i > 0) ideas.push(pick([
      `Keep an eye on ${N(o[i].c)}, less than a second behind ${N(o[i - 1].c)} in the fight for ${th(i)}.`,
      `${N(o[i].c)} is all over the back of ${N(o[i - 1].c)} for ${th(i)}.`,
      `The closest fight right now is for ${th(i)}, with ${N(o[i].c)} chasing ${N(o[i - 1].c)}.`,
      `${N(o[i - 1].c)} can't shake off ${N(o[i].c)}. Just ${(o[i].t - o[i - 1].t).toFixed(1)} of a second in it.`,
    ]));
    const r = lapRow(o[0].c, lap);
    if (r?.tyre_life && r.tyre_life >= 12 && r.compound) ideas.push(pick([`${N(o[0].c)} is still going on those ${r.compound.toLowerCase()}s. They're ${r.tyre_life} laps old now.`, `How long can ${N(o[0].c)} make those ${r.compound.toLowerCase()}s last? That's ${r.tyre_life} laps.`]));
    ideas.push(g < 40 ? pick([`Lap ${lap + 1}, and ${N(o[0].c)} leads ${N(o[1].c)} by ${s1(g)}.`, `${N(o[0].c)} from ${N(o[1].c)} from ${N(o[2].c)}, on lap ${lap + 1}.`]) : `${N(o[0].c)} is miles clear out front.`);
    say(t, 0, ideas[turn++ % ideas.length]);
  }
  return tidy(out);
}

function tidy(l: Line[]) {
  l.sort((a, b) => a.t - b.t || b.hype - a.hype);
  return l.filter((x, i) => !l.some((y, j) => j < i && Math.abs(y.t - x.t) < 2.5 && y.hype >= x.hype));
}

/** Good built-in voices first; novelty ones never. */
const NICE = ["Daniel", "Rishi", "Tara", "Aman", "Karen", "Moira", "Samantha", "Tessa", "Kate", "Serena", "Oliver", "Arthur", "Martha", "Ava", "Zoe", "Tom", "Evan", "Nathan", "Allison", "Jamie", "Isha", "Veena", "Lee", "Matilda"];
export function voices(): SpeechSynthesisVoice[] {
  if (typeof speechSynthesis === "undefined") return [];
  const rank = (v: SpeechSynthesisVoice) => (/premium/i.test(v.name) ? 0 : /enhanced/i.test(v.name) ? 1 : 2) * 100 + NICE.findIndex((n) => v.name.startsWith(n));
  const seen = new Set<string>();
  return speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang) && NICE.some((n) => v.name.startsWith(n)) && !seen.has(v.name) && seen.add(v.name)).sort((a, b) => rank(a) - rank(b));
}
