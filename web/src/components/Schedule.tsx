import { useEffect, useMemo, useState } from "react";
import { useNow } from "../lib/anim";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { useJobs } from "../lib/jobs";
import type { SeasonEvent } from "../lib/types";
import { flag } from "../lib/flags";
import { utc } from "./HomeDash";
import { driverPic, teamColor } from "../lib/teams";
import { Pic, teamBackdrop } from "./Pic";
import TrackSvg from "./TrackSvg";

const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR + 1 - 2018 + 1 }, (_, k) => THIS_YEAR + 1 - k);
const ORDER = ["FP1", "FP2", "FP3", "SQ", "S", "Q", "R"];
const LABEL: Record<string, string> = { FP1: "FP1", FP2: "FP2", FP3: "FP3", SQ: "Sprint Quali", S: "Sprint", Q: "Quali", R: "Race" };

export default function Schedule() {
  const [year, setYear] = useState(THIS_YEAR);
  const [events, setEvents] = useState<SeasonEvent[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { jobs, prepare, open } = useJobs();
  const now = useNow(30000);

  useEffect(() => {
    setEvents(null); setErr(null);
    let stale = false;
    api.season(year).then((r) => { if (!stale) setEvents(r.events); }).catch((e) => { if (!stale) setErr(String(e.message ?? e)); });
    return () => { stale = true; };
  }, [year]);

  const nextRound = useMemo(() => events?.find((ev) => ev.sessions.some((s) => s.date && utc(s.date).getTime() > now))?.round, [events, now]);

  return (
    <main className="mx-auto w-full max-w-[1520px] px-8 pt-10 pb-16">
      <div className="reveal mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">{year} season</h1>
          <p className="mt-3 text-[15px] text-white/60">Choose any finished session to watch it. Ones with a play icon are already on your Mac.</p>
        </div>
        <select className="pill-select" value={year} onChange={(e) => setYear(+e.target.value)}>
          {YEARS.map((y) => <option key={y}>{y}</option>)}
        </select>
      </div>
      {err && <div className="surface p-8 text-muted">{err}</div>}
      {events?.length === 0 && <div className="surface p-12 text-center text-muted">The {year} calendar isn't available yet.</div>}
      <div key={year} className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {!events && !err && Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[290px] animate-pulse rounded-[22px] bg-panel" />)}
        {events?.map((ev, i) => {
          const sessions = [...ev.sessions].sort((a, b) => ORDER.indexOf(a.code) - ORDER.indexOf(b.code));
          const isNext = ev.round === nextRound;
          const dates = sessions.filter((s) => s.date).map((s) => utc(s.date!).getTime()).sort((a, b) => a - b);
          const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
          const evJobs = Object.values(jobs).filter((j) => j.slug.startsWith(`${year}-${String(ev.round).padStart(2, "0")}-`));
          return (
            <article
              key={ev.round}
              className={cn("reveal group relative flex min-h-[320px] flex-col justify-end overflow-hidden rounded-[22px] p-5 ring-1", isNext ? "ring-white/40" : "ring-white/[0.08]")}
              style={{ ...(ev.winner ? teamBackdrop(teamColor(ev.winner.team), 145) : { background: isNext ? "linear-gradient(150deg,#8d0a06,#1c0808 60%,#101014)" : "linear-gradient(150deg,#23232b,#131318 60%,#0f0f13)" }), animationDelay: `${Math.min(i, 12) * 40}ms` }}
            >
              <div className="carbon absolute inset-0" />
              <div className="absolute top-3 left-5 font-display text-[64px] leading-none font-black text-white/[0.16]">{ev.round}</div>
              {isNext && <span className="absolute top-5 left-24 rounded-full bg-white px-3 py-1 text-xs font-semibold text-black">Next race</span>}
              {ev.track && <TrackSvg x={ev.track.x} y={ev.track.y} width={2.6} stroke="currentColor" className={cn("absolute top-5 size-[140px] text-white/55 transition-colors duration-300 group-hover:text-white", ev.winner ? "left-[92px]" : "right-5")} />}
              {ev.winner && <Pic src={driverPic(ev.winner.first, ev.winner.last, ev.winner.team, year)} alt="" className="absolute top-4 right-0 w-[215px] max-w-none" />}
              {ev.winner && <div className="absolute inset-x-0 bottom-0 h-[240px] bg-gradient-to-t from-black via-black/75 to-transparent" />}
              <div className="relative">
                <div className="text-[13px] text-white/60">{flag(ev.country)} {ev.location}{dates.length ? `, ${day(dates[0])} – ${day(dates[dates.length - 1])}` : ""}</div>
                <h2 className="mt-0.5 truncate font-display text-[28px] leading-tight font-bold">{ev.event}</h2>
                {ev.circuit && <div className="truncate text-[13px] text-white/50">{ev.circuit}{ev.length_m ? `, ${(ev.length_m / 1000).toFixed(2)} km` : ""}</div>}
                {ev.winner && <div className="mt-1.5 text-[13px] text-white/75">Won by <b className="text-white">{ev.winner.first} {ev.winner.last}</b></div>}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {sessions.map((s) => {
                    const j = jobs[s.slug];
                    const busy = j && (j.state === "loading" || j.state === "processing");
                    return (
                      <button
                        key={s.code}
                        disabled={!s.done || busy}
                        title={s.date ? utc(s.date).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""}
                        onClick={() => (s.ready ? open(s.slug) : prepare(s.slug))}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
                          s.ready ? "bg-white text-black hover:bg-white/85" : s.done && s.code === "R" ? "bg-accent text-white hover:bg-accent2"
                            : s.done ? "bg-white/[0.09] hover:bg-white/20" : "text-white/35 ring-1 ring-white/10",
                        )}
                      >
                        {busy ? <span className="spinner size-3" /> : s.ready ? <svg viewBox="0 0 24 24" className="size-2.5" fill="currentColor"><path d="M6 3v18l15-9z" /></svg> : null}
                        {LABEL[s.code] ?? s.code}
                      </button>
                    );
                  })}
                </div>
                {evJobs.map((j) => (
                  <div key={j.slug} className={cn("mt-2 text-xs", j.state === "error" ? "text-bad" : j.state === "ready" ? "text-good" : "text-white/70")}>{j.message}</div>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
