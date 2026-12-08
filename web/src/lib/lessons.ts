import { undercuts } from "./insights";
import type { Moment, SessionData } from "./types";

export interface RealMoment { t: number; len: number; drivers: string[]; text: string }
export interface Lesson {
  id: string; title: string; ask: string; color: string; mins: number;
  steps: { head: string; text: string }[];
  real?: { slug: string; find: (d: SessionData, ms: Moment[]) => RealMoment | null };
  quiz: { q: string; options: string[]; right: number; why: string };
}

const last = (d: SessionData, c: string) => d.drivers[c].last;

export const LESSONS: Lesson[] = [
  {
    id: "weekend", title: "How a race weekend works", ask: "How does a weekend work?", color: "#e10600", mins: 2,
    steps: [
      { head: "Friday is for practice", text: "Teams get two one-hour sessions to learn the track and set up the car. The times don't count for anything." },
      { head: "Saturday decides the grid", text: "After one more practice comes qualifying. The fastest driver starts Sunday's race from the front, called pole position." },
      { head: "Sunday is the race", text: "All 22 cars race about 300 km, roughly an hour and a half. This is where the big points are." },
      { head: "Some weekends have a sprint", text: "At a few events, two of the practices are swapped for a short extra race on Saturday, with its own qualifying and fewer points." },
    ],
    real: { slug: "2026-07-R", find: (d) => ({ t: -6, len: 22, drivers: [], text: `The start of the ${d.meta.event}: everything since Friday leads to this.` }) },
    quiz: { q: "What does qualifying decide?", options: ["Who wins the race", "Where each car starts", "Which tyres to use"], right: 1, why: "Qualifying sets the starting order. Starting near the front makes winning much easier." },
  },
  {
    id: "tyres", title: "Tyres: fast or lasting", ask: "Why do tyres matter?", color: "#ffd21f", mins: 2,
    steps: [
      { head: "Three tyres for a dry race", text: "Red is soft, yellow is medium and white is hard. Softer rubber grips better, so it's faster." },
      { head: "But soft wears out sooner", text: "Grip fades with every lap. A soft tyre that starts quickest can end up slowest, while a hard one keeps going." },
      { head: "You have to use two kinds", text: "In a dry Grand Prix every driver must use at least two different tyres, so everyone has to stop at least once." },
      { head: "Rain changes everything", text: "Green intermediates are for a damp track, and blue wets are for heavy rain." },
    ],
    real: {
      slug: "2026-07-R", find: (d, ms) => {
        const m = ms.find((x) => x.kind === "overtake" && x.title.startsWith("Hamilton passes Leclerc")) ?? ms.find((x) => x.kind === "overtake" && x.score >= 5);
        if (!m) return null;
        const age = (c: string) => d.laps[c].find((l) => l.lap === m.lap), [a, b] = m.drivers;
        return { t: m.t - 14, len: 20, drivers: [a, b], text: `${last(d, a)}'s tyres are ${age(a)?.tyre_life} laps old. ${last(d, b)}'s are ${age(b)?.tyre_life}. Watch what fresh rubber can do.` };
      },
    },
    quiz: { q: "Which tyre is fastest when it's new?", options: ["Hard (white)", "Medium (yellow)", "Soft (red)"], right: 2, why: "Soft tyres grip best at first, but wear out soonest." },
  },
  {
    id: "undercut", title: "Pit stops and the undercut", ask: "What's an undercut?", color: "#3d8bff", mins: 2,
    steps: [
      { head: "A stop costs about 20 seconds", text: "The crew changes four tyres in two or three seconds. The real cost is driving slowly down the pit lane while everyone else races past." },
      { head: "The undercut: stop first", text: "You're stuck behind someone. You pit before they do, and your new tyres let you fly while they struggle on old ones." },
      { head: "Then they have to stop too", text: "When they come out, you've made up enough time to be in front. You passed them without overtaking on track." },
      { head: "The overcut: stop later", text: "Sometimes staying out works instead, if your old tyres are still quick and the other driver gets stuck in traffic." },
    ],
    real: {
      slug: "2026-23-R", find: (d) => {
        const all = undercuts(d), u = all.find((x) => x.kind === "undercut") ?? all[0];
        return u ? { t: u.t - 26, len: 34, drivers: [u.a, u.b], text: u.kind === "undercut" ? `${last(d, u.a)} stopped first. Watch ${last(d, u.b)} come out of the pits behind.` : `${last(d, u.a)} stopped later, and comes out ahead of ${last(d, u.b)}.` } : null;
      },
    },
    quiz: { q: "In an undercut, when do you pit?", options: ["Before the car ahead", "At the same time", "On the last lap"], right: 0, why: "You stop first, so your fresh tyres are faster while your rival is still on old ones." },
  },
  {
    id: "overtaking", title: "How overtaking works", ask: "How do cars overtake?", color: "#21d07a", mins: 2,
    steps: [
      { head: "The slipstream helps", text: "A car punches a hole in the air. Tuck in behind it on a straight and you go faster for free." },
      { head: "But corners are hard", text: "That same messy air takes away your grip in the corners, so following closely is tricky." },
      { head: "Being within a second pays off", text: "Since 2026, a driver within one second of the car ahead can use Overtake Mode: extra electric power to help pass." },
      { head: "Before that, it was DRS", text: "Until 2025, that driver could open a flap in the rear wing instead, to go faster on the straights. You'll still see it in older races here." },
    ],
    real: { slug: "2026-23-R", find: (d, ms) => { const m = [...ms].reverse().find((x) => x.kind === "lead" && x.score >= 10 && (x.lap ?? 0) > 5); return m ? { t: m.t - 14, len: 20, drivers: m.drivers.slice(0, 2), text: `${last(d, m.drivers[0])} hunts down ${last(d, m.drivers[1])} for the lead, with the race almost over.` } : null; } },
    quiz: { q: "How close must you be to use Overtake Mode?", options: ["Within 1 second", "Within 5 seconds", "Any distance"], right: 0, why: "You have to be within one second of the car ahead, so you need to catch them first." },
  },
  {
    id: "safetycar", title: "The Safety Car", ask: "What does the Safety Car do?", color: "#ff9d00", mins: 1,
    steps: [
      { head: "It slows everyone down", text: "After a crash, a real car leads the field around slowly, so marshals can work safely. No overtaking." },
      { head: "It wipes out the gaps", text: "Everyone bunches up behind it. A leader who was 20 seconds clear can suddenly have a rival right behind." },
      { head: "Pit stops get cheaper", text: "Because everyone's going slowly, stopping costs about half as much time. Teams have seconds to decide." },
      { head: "The virtual one is gentler", text: "Under a Virtual Safety Car, every driver slows to a set pace instead. The gaps mostly stay the same." },
    ],
    real: { slug: "2026-07-R", find: (_, ms) => { const m = ms.find((x) => x.kind === "flag"); return m ? { t: m.t - 6, len: 24, drivers: [], text: "The track turns yellow for a Virtual Safety Car, and everybody slows." } : null; } },
    quiz: { q: "Why do teams like pitting under a Safety Car?", options: ["The crew works faster", "It costs less time", "It's compulsory"], right: 1, why: "Everyone else is going slowly, so you lose far less time than usual." },
  },
  {
    id: "flags", title: "What the flags mean", ask: "What do the flags mean?", color: "#b26bff", mins: 1,
    steps: [
      { head: "Yellow means danger", text: "Something's wrong ahead. Slow down, and don't overtake." },
      { head: "Red stops everything", text: "It's too dangerous to carry on. Everyone drives slowly back to the pits, and the race may restart later." },
      { head: "Blue means let them by", text: "A faster car is about to lap you. You have to move over." },
      { head: "The chequered flag", text: "The race is over. First across the line wins." },
    ],
    real: { slug: "2025-10-FP1", find: (_, ms) => { const m = ms.find((x) => x.title === "Red flag"); return m ? { t: m.t - 8, len: 24, drivers: [], text: "A red flag in practice. The track goes red, and everyone heads for the pits." } : null; } },
    quiz: { q: "You see a blue flag. What's happening?", options: ["It's raining", "A faster car wants past", "The race is over"], right: 1, why: "Blue means a faster car is about to lap you, so you have to let it through." },
  },
  {
    id: "qualifying", title: "Qualifying knockouts", ask: "How does qualifying work?", color: "#27b6a0", mins: 1,
    steps: [
      { head: "Round one: 22 cars", text: "Everyone has 18 minutes to set their best lap. The slowest six are out." },
      { head: "Round two: 16 cars", text: "The times reset and they go again. The slowest six are out." },
      { head: "Round three: the top ten", text: "Ten cars fight for pole position, the best starting place of all." },
    ],
    quiz: { q: "How many cars reach the final round?", options: ["5", "10", "20"], right: 1, why: "Only the ten fastest reach round three, to fight for pole position." },
  },
  {
    id: "points", title: "Points and titles", ask: "How do points work?", color: "#c9a44c", mins: 1,
    steps: [
      { head: "The top ten score", text: "A win is worth 25 points, second 18 and third 15. It goes down to 1 point for tenth." },
      { head: "Sprints pay less", text: "In the short Saturday race, only the top eight score, from 8 points down to 1." },
      { head: "Two titles at once", text: "Drivers add up their own points. Each team adds up both its drivers' points, for a separate title." },
    ],
    real: { slug: "2026-23-R", find: (d, ms) => { const m = ms.find((x) => x.kind === "finish"); return m ? { t: m.t - 16, len: 22, drivers: m.drivers.slice(0, 2), text: `${last(d, m.drivers[0])} takes the flag, and 25 points.` } : null; } },
    quiz: { q: "How many points for a win?", options: ["10", "18", "25"], right: 2, why: "A win is worth 25. Second place gets 18." },
  },
];

export const lessonFor = (m: Moment): string | null => (m.kind === "overtake" || (m.kind === "lead" && m.score >= 10) ? "overtaking" : m.kind === "pit" ? "tyres" : m.kind === "flag" ? (m.title === "Red flag" ? "flags" : "safetycar") : null);
