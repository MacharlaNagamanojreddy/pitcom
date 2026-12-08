import { useEffect, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import type { ModelAccuracy } from "../lib/types";
import { Agreement, GroupBars, XYChart } from "./charts";

const BLUE = "#4ea3ff", GREY = "#7d7d90", AMBER = "#ffb84d";
const s = (v: number) => `${v.toFixed(2)}s`;

export default function Model() {
  const [m, setM] = useState<ModelAccuracy | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.accuracy().then(setM).catch((e) => setErr(e.message)); }, []);
  if (err) return <main className="mx-auto max-w-5xl p-10 text-muted">{err}</main>;
  if (!m) return <main className="mx-auto max-w-5xl p-10 text-muted"><span className="spinner mr-2" />Loading…</main>;
  const lt = m.lap_times, pit = m.pit_stops, seasons = m.seasons.tested_on.join(" and ");
  const better = lt.same_tyres.model < lt.same_tyres.last_lap;
  return (
    <main className="mx-auto w-full max-w-[1180px] px-8 pt-10 pb-20">
      <header className="reveal max-w-3xl">
        <h1 className="page-title">How good is the model?</h1>
        <p className="mt-4 text-[18px] leading-relaxed text-white/75">Pitcom predicts lap times and pit stops. Anyone can claim that works, so here it is tested on {m.races.tested_on} dry races from {seasons}, predicting laps it hadn't been shown.</p>
      </header>

      <section className="reveal mt-10 grid gap-px overflow-hidden rounded-[22px] bg-white/10 sm:grid-cols-3">
        <Big v={`${lt.gain_over_average.percent}%`} l="smaller error than a driver's recent average" d={`Likely between ${lt.gain_over_average.low}% and ${lt.gain_over_average.high}%`} />
        <Big v={s(lt.all.model)} l="typical miss on a lap time" d={`Over ${lt.all.laps.toLocaleString()} laps, up to 15 laps ahead`} />
        <Big v={`${Math.round(pit.within_5)}%`} l="of pit stops within five laps" d={`${Math.round(pit.within_3)}% within three. This is the weak spot.`} />
      </section>

      <Block title="It's best when the tyres change" text={`After a pit stop, recent lap times are a poor guide: the new tyres are faster, and only a model that understands tyres can say by how much. On the same tyres, recent laps are hard to beat${better ? ", and it only just does." : ", and it doesn't."}`}>
        <GroupBars label="Average error in seconds by method" fmt={s} series={[{ name: "Pitcom's model", color: BLUE }, { name: "Average of the last three laps", color: GREY }, { name: "Repeat the last lap", color: AMBER }]}
          groups={[{ name: "After a pit stop", f: lt.after_stop }, { name: "On the same tyres", f: lt.same_tyres }, { name: "All laps", f: lt.all }].map(({ name, f }) => ({ name, values: [f.model, f.average, f.last_lap] }))} />
      </Block>

      <Block title="The further ahead, the more it helps" text="Guessing the next lap is easy. Planning a race means looking 10 or 15 laps ahead, where simple guesses fall apart.">
        <XYChart label="Average error by laps ahead" y0={0} yFmt={(v) => s(v)} xFmt={(v) => `${v}`} xLabel="laps ahead"
          series={[{ name: "Pitcom's model", color: BLUE, points: lt.by_horizon.map((h) => [h.horizon, h.model]), width: 3.2 }, { name: "Last three laps", color: GREY, points: lt.by_horizon.map((h) => [h.horizon, h.average]) }, { name: "Last lap", color: AMBER, points: lt.by_horizon.map((h) => [h.horizon, h.last_lap]) }]} />
      </Block>

      <Block title="Pit stops are harder" text={`Given the tyres each team used, this is when the model would have stopped. Half its answers are within ${pit.median_miss_laps} laps. One likely reason: it doesn't know about rivals. Real teams often stop early to undercut someone, or to defend against it.`}>
        <Agreement label="Model's pit lap against the real one" band={5} points={pit.points.map((p) => ({ actual: p.actual, model: p.model, text: `${p.driver}, ${p.race}: stopped lap ${p.actual}, model says ${p.model}` }))} />
      </Block>

      <section className="mt-16 grid gap-12 lg:grid-cols-2">
        <Prose title="How it works">
          <p>Each lap time is split into four parts: how quick the driver and car are, which tyre they're on, how worn it is, and how much fuel is left.</p>
          <p className="num rounded-xl bg-white/[0.05] px-5 py-4 text-[14px] leading-relaxed">lap time = car + tyre + wear × tyre age + fuel × lap</p>
          <p>One fit covers the whole field, so every car helps measure the tyres. Laps spoiled by traffic count for less. Some physics is built in: a softer tyre can't be slower when new, and wear can't make a car faster.</p>
          <p>After a pit stop, that formula makes the forecast. On unchanged tyres the forecast goes by the driver's last few laps instead, with the newest counting most, because testing showed the formula didn't improve on them.</p>
        </Prose>
        <Prose title="How it was tested">
          <p>At 30%, 50% and 70% of each race, the model sees every lap so far and nothing after. It predicts the next 15 laps, and those are compared with what happened.</p>
          <p>Two settings, such as how much to trust recent form, were picked using {m.races.tuned_on} races from {m.seasons.tuned_on.join(", ")}, then fixed. That's a small number to tune on, but none of the test races were used for it.</p>
          <p>One thing to know: its way of forecasting laps on unchanged tyres was revised after seeing early results on the test races. So expect it to do slightly worse on races still to come.</p>
          <p>Wet races are left out ({m.races.loaded - m.races.dry} of {m.races.loaded}), along with laps under Safety Cars.</p>
        </Prose>
        <Prose title="What it can't do">
          <ul className="list-disc space-y-2 pl-5">
            <li><b>Rain.</b> It only understands dry tyres.</li>
            <li><b>Traffic.</b> It doesn't know you might come out of the pits behind someone slow.</li>
            <li><b>Rivals.</b> It plans each car's race alone.</li>
            <li><b>Its own doubt.</b> Its 80% range should hold 80% of laps. It holds {Math.round(lt.interval_80_covers)}%{lt.interval_80_covers < 77 ? ", so it's a little too sure of itself" : lt.interval_80_covers > 83 ? ", so it's a little too cautious" : ", which is about right"}.</li>
          </ul>
        </Prose>
        <Prose title="Best and worst races">
          <table className="w-full text-[15px]"><tbody>
            {[...lt.by_race.slice(0, 4), ...lt.by_race.slice(-4)].map((r, i) => <tr key={r.race} className={i === 4 ? "border-t-2 border-white/15" : ""}><td className="py-1.5">{r.event} {r.race.slice(0, 4)}</td><td className="num py-1.5 text-right">{s(r.model)}</td></tr>)}
          </tbody></table>
        </Prose>
      </section>
    </main>
  );
}

function Big({ v, l, d }: { v: string; l: string; d: string }) {
  return <div className="bg-[#14141a] p-7"><div className="font-display text-[60px] leading-none font-bold">{v}</div><div className="mt-3 text-[16px] font-medium">{l}</div><div className="mt-1 text-sm text-white/55">{d}</div></div>;
}
function Block({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return <section className="mt-16 grid items-center gap-x-14 gap-y-6 lg:grid-cols-[1fr_1.35fr]"><div><h2 className="font-display text-[32px] leading-tight font-bold">{title}</h2><p className="mt-3 text-[16px] leading-relaxed text-white/70">{text}</p></div><div className="surface p-7">{children}</div></section>;
}
function Prose({ title, children }: { title: string; children: ReactNode }) {
  return <div><h2 className="mb-4 font-display text-[26px] font-bold">{title}</h2><div className="selectable space-y-4 text-[16px] leading-relaxed text-white/75">{children}</div></div>;
}
