import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { Notice } from "./ui";
import TrackSvg from "./TrackSvg";
import type { Job, LibraryItem, SeasonEvent } from "../lib/types";
import type { AppStatus } from "../App";

const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR - 2018 + 1 }, (_, k) => THIS_YEAR - k);
const SESSION_ORDER = ["FP1", "FP2", "FP3", "SQ", "S", "Q", "R"];

export default function Home({ status }: { status: AppStatus | null }) {
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [year, setYear] = useState(THIS_YEAR);
  const [events, setEvents] = useState<SeasonEvent[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const timers = useRef<Record<string, number>>({});

  useEffect(() => {
    api.library().then((r) => setLibrary(r.sessions)).catch(() => {});
    return () => Object.values(timers.current).forEach(clearInterval);
  }, []);

  useEffect(() => {
    setEvents(null);
    setErr(null);
    let stale = false;
    api.season(year).then((r) => { if (!stale) setEvents(r.events); }).catch((e) => { if (!stale) setErr(String(e.message ?? e)); });
    return () => { stale = true; };
  }, [year]);

  function open(slug: string) {
    location.hash = `#/s/${slug}`;
  }

  async function prepare(slug: string) {
    const j = await api.prepare(slug).catch((e) => ({ slug, state: "error", message: String(e.message), error: null }) as Job);
    setJobs((s) => ({ ...s, [slug]: j }));
    if (j.state === "ready") return open(slug);
    if (j.state === "error") return;
    clearInterval(timers.current[slug]);
    timers.current[slug] = window.setInterval(async () => {
      const jj = await api.job(slug).catch(() => null);
      if (!jj) return;
      setJobs((s) => ({ ...s, [slug]: jj }));
      if (jj.state === "ready" || jj.state === "error") {
        clearInterval(timers.current[slug]);
        if (jj.state === "ready") open(slug);
      }
    }, 1500);
  }

  const featured = library[0];
  return (
    <main>
      <section className="border-b border-line bg-black">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-5 py-12 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <div className="mb-4 text-xs font-bold tracking-[0.2em] text-accent uppercase">Formula 1 replay and analysis</div>
            <h1 className="font-display text-5xl leading-[1.02] font-bold md:text-6xl">
              Every race. Every lap.<br />On Pitcom.
            </h1>
            <p className="mt-5 max-w-xl text-base text-muted">
              Watch any session back with live timing, ask a race engineer what's happening, rerun a driver's
              strategy, and compare any two laps.
            </p>
            <div className="mt-7 flex flex-wrap gap-2">
              {featured && (
                <button onClick={() => open(featured.slug)} className="rounded-lg bg-accent px-5 py-2.5 text-sm font-bold tracking-wide uppercase transition hover:bg-accent2">
                  Watch {featured.event.replace(" Grand Prix", " GP")}{featured.race ? "" : ` ${featured.kind}`}
                </button>
              )}
              <button onClick={() => document.getElementById("calendar")?.scrollIntoView({ behavior: "smooth" })} className="rounded-lg border border-line2 px-5 py-2.5 text-sm font-bold tracking-wide text-muted uppercase transition hover:border-muted hover:text-text">All sessions</button>
            </div>
          </div>

          {featured && <FeaturedCard s={featured} onOpen={() => open(featured.slug)} />}
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl px-5 pt-10 pb-10">
        {status && (!status.f1tv || !status.ai) && <SetupStrip status={status} />}
        <section className="mb-12 grid border-y border-line sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="border-line p-5 sm:[&:not(:last-child)]:border-r">
              <div className="mb-2 font-display text-sm font-bold text-accent">0{i + 1}</div>
              <div className="mb-1 font-bold">{f.title}</div>
              <div className="text-[13px] text-muted">{f.text}</div>
            </div>
          ))}
        </section>

        {library.length > 0 && (
          <section className="mb-12">
            <h2 className="section-title">Ready to watch</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {library.map((s) => (
                <button
                  key={s.slug}
                  onClick={() => open(s.slug)}
                  className="group grid grid-cols-[96px_1fr] items-center gap-5 rounded-lg border border-line bg-panel p-4 text-left transition hover:border-line2 hover:bg-panel2"
                >
                  {s.track ? <TrackSvg x={s.track.x} y={s.track.y} width={3} stroke="#9a9aa8" className="size-24" /> : <div />}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
                      <span className={cn("h-3 w-1", s.race ? "bg-accent" : "bg-zinc-500")} />
                      {s.year} · Round {s.round} · {s.kind}
                    </div>
                    <div className="mt-1 mb-2.5 truncate font-display text-xl font-bold">{s.event}</div>
                    <div className="flex gap-4 text-sm">
                      {(s.podium ?? []).map((p, i) => (
                        <span key={p.code} className="inline-flex items-center gap-1.5">
                          <span className="text-xs font-bold text-dim">{i + 1}</span>
                          <i className="h-3.5 w-[3px]" style={{ background: p.color }} />
                          <b>{p.code}</b>
                        </span>
                      ))}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

      <section id="calendar" className="mb-10 scroll-mt-20">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title mb-0">Season calendar</h2>
          <select className="field" value={year} onChange={(e) => setYear(+e.target.value)}>
            {YEARS.map((y) => <option key={y}>{y}</option>)}
          </select>
        </div>
        {err && <Notice>Couldn't load the {year} calendar. {err}</Notice>}
        {!events && !err && <div className="p-4 text-muted"><span className="spinner mr-2" />Loading calendar…</div>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(330px,1fr))] gap-2.5">
          {events?.map((ev) => (
            <div key={ev.round} className="flex gap-3 rounded-lg border border-line bg-panel p-3 transition hover:border-line2">
              <div className="display min-w-9 text-lg text-accent">R{ev.round}</div>
              <div className="min-w-0 flex-1">
                <div className="font-bold">{ev.event}</div>
                <div className="text-xs text-muted">{ev.location}{ev.date ? ` · ${new Date(ev.date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : ""}</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[...ev.sessions].sort((a, b) => SESSION_ORDER.indexOf(a.code) - SESSION_ORDER.indexOf(b.code)).map((s) => {
                    const j = jobs[s.slug];
                    const busy = j && (j.state === "loading" || j.state === "processing");
                    return (
                      <button
                        key={s.code}
                        disabled={!s.done || busy}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg border bg-bg2 px-2 py-0.5 text-[11px] font-bold transition",
                          "disabled:opacity-35 enabled:hover:border-accent",
                          s.ready ? "border-good/50 text-good" : "border-line2",
                          s.code === "R" && "font-black",
                        )}
                        title={j?.state === "error" ? j.message : s.ready ? "Watch" : s.done ? "Load this session" : "Not run yet"}
                        onClick={() => (s.ready ? open(s.slug) : prepare(s.slug))}
                      >
                        {busy ? <span className="spinner size-3" /> : null}
                        {s.code}
                      </button>
                    );
                  })}
                </div>
                {Object.values(jobs).filter((j) => j.slug.startsWith(`${year}-${String(ev.round).padStart(2, "0")}-`)).map((j) => (
                  <div key={j.slug} className={cn("mt-1.5 text-xs", j.state === "error" ? "text-bad" : j.state === "ready" ? "text-good" : "text-muted")}>{j.message}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <footer className="border-t border-line py-5 text-xs text-muted">
        Timing data via FastF1 from the official F1 live timing feed. Pitcom is an unofficial fan project and isn't
        associated with Formula 1.
      </footer>
      </div>
    </main>
  );
}

function FeaturedCard({ s, onOpen }: { s: LibraryItem; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="group overflow-hidden rounded-lg bg-panel text-left ring-1 ring-line transition hover:ring-line2">
      <div className="flex items-center justify-between bg-accent px-4 py-1.5 text-xs font-bold tracking-[0.16em] text-white uppercase">
        <span>{s.year} · Round {s.round}</span>
        <span>{s.kind}</span>
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-4 p-5">
        <div>
          <div className="font-display text-2xl font-bold">{s.event}</div>
          <div className="mb-4 text-sm text-muted">{s.location}</div>
          <div className="flex flex-col gap-1">
            {(s.podium ?? []).map((p, i) => (
              <div key={p.code} className="grid grid-cols-[22px_4px_1fr] items-center gap-2.5 bg-black/40 px-2 py-1.5 text-sm">
                <span className={cn("text-center font-display font-bold", i === 0 ? "text-text" : "text-muted")}>{i + 1}</span>
                <i className="h-4 w-1" style={{ background: p.color }} />
                <span className="truncate"><b className="uppercase">{p.name.split(" ").slice(-1)[0]}</b> <span className="text-xs text-dim">{p.team}</span></span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-6 text-xs text-muted">
            {s.laps ? <span><b className="num text-base text-text">{s.laps}</b> laps</span> : null}
            {s.length_m ? <span><b className="num text-base text-text">{(s.length_m / 1000).toFixed(3)}</b> km lap</span> : null}
          </div>
        </div>
        {s.track && <TrackSvg x={s.track.x} y={s.track.y} width={2.6} stroke="#d8d8e0" className="size-44 self-center" />}
      </div>
    </button>
  );
}

const FEATURES = [
  { title: "Live replay", text: "Every car on track with the timing tower, flags, Safety Car and weather, from 0.5× to 64×." },
  { title: "Race engineer", text: "Calls as the race unfolds. Ask who should pit, who's quickest, or what just happened." },
  { title: "Strategy lab", text: "Move a pit stop or change tyres and see where the driver would have finished." },
  { title: "Ghost lap", text: "Put two laps side by side with the gap, speed, throttle and gear traces." },
];

function SetupStrip({ status }: { status: AppStatus }) {
  const steps = [
    { done: true, label: "Sample races ready", sub: "Open one above to try the replay." },
    { done: status.f1tv, label: "Sign in to F1 TV", sub: "Needed to download new sessions and lap telemetry." },
    { done: status.ai, label: "Connect the AI engineer", sub: "Optional. Lets Claude call the race and answer questions." },
  ];
  return (
    <section className="mb-10 bg-panel ring-1 ring-line">
      <div className="flex items-center justify-between bg-accent px-4 py-1.5">
        <span className="font-display text-sm font-bold tracking-[0.14em] uppercase">Get set up</span>
        <a href="#/settings" className="text-xs font-bold tracking-wide text-white uppercase no-underline hover:underline">Open settings</a>
      </div>
      <div className="grid sm:grid-cols-3">
        {steps.map((st, i) => (
          <a key={i} href="#/settings" className="flex gap-3 border-line px-4 py-3 no-underline hover:bg-white/[0.03] sm:border-l sm:first:border-l-0">
            <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold", st.done ? "bg-good text-black" : "border border-line2 text-muted")}>
              {st.done ? "✓" : i + 1}
            </span>
            <span>
              <span className={cn("block text-sm font-semibold", st.done ? "text-muted line-through decoration-line2" : "text-text")}>{st.label}</span>
              <span className="block text-xs text-dim">{st.sub}</span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
