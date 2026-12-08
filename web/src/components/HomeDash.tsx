import { useEffect, useState, type ReactNode } from "react";
import type { AppStatus } from "../App";
import { useCountUp, useNow } from "../lib/anim";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { flag } from "../lib/flags";
import { useJobs } from "../lib/jobs";
import { driverPic, splitName, teamColor, teamPic, teamShort } from "../lib/teams";
import type { DriverStanding, HomeData, HomeEvent, LibraryItem, TeamStanding } from "../lib/types";
import { Avatar, Pic, TeamLogo, teamBackdrop } from "./Pic";
import TrackSvg from "./TrackSvg";

const SESSION_SHORT: Record<string, string> = { FP1: "Practice 1", FP2: "Practice 2", FP3: "Practice 3", SQ: "Sprint Quali", S: "Sprint", Q: "Qualifying", R: "Race" };

export const utc = (d: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(d) ? d : d + "Z");

export default function HomeDash({ status }: { status: AppStatus | null }) {
  const [home, setHome] = useState<HomeData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.home().then(setHome).catch((e) => setErr(String(e.message ?? e)));
  }, []);

  if (err) return <main className="mx-auto max-w-7xl p-6 text-muted">Couldn't load the home screen: {err}</main>;
  if (!home) return <HomeSkeleton />;
  const { drivers, constructors } = home.standings;
  const sy = home.standings_year;

  return (
    <main className="pb-20">
      {home.next ? <NextRaceHero ev={home.next} leader={drivers[0]} year={sy} /> : <ChampionHero home={home} />}

      <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-16 px-8 pt-12">
        {drivers.length >= 3 ? (
          <section>
            <SectionHead title="Drivers' championship" sub={`${sy} season`} href="#/standings" link="Full standings" />
            <div className="grid gap-5 xl:grid-cols-[1.9fr_1fr]">
              <div className="grid grid-cols-3 gap-5">
                {drivers.slice(0, 3).map((d, i) => <DriverCard key={d.code} d={d} year={sy} i={i} leader={drivers[0].points} />)}
              </div>
              <div className="surface flex flex-col justify-between px-2 py-2">
                {drivers.slice(3, 10).map((d) => (
                  <a key={d.code} href="#/standings" className="flex items-center gap-3 rounded-xl px-3 py-[7px] no-underline transition hover:bg-white/[0.05]">
                    <span className="w-6 text-center font-display text-lg font-bold text-white/50">{d.pos}</span>
                    <Avatar first={d.first} last={d.last} team={d.team} year={sy} label={d.code} size={38} />
                    <span className="min-w-0 flex-1 truncate text-[15px]"><span className="text-white/55">{d.first} </span><b className="font-semibold">{d.last}</b></span>
                    <TeamLogo team={d.team} year={sy} size={20} className="opacity-70" />
                    <b className="w-11 text-right font-display text-lg tabular-nums">{d.points}</b>
                  </a>
                ))}
              </div>
            </div>
          </section>
        ) : <div className="surface p-8 text-center text-muted">Couldn't load the {sy} standings. They'll appear once you're online.</div>}

        {constructors.length >= 3 && (
          <section>
            <SectionHead title="Constructors' championship" sub={`${sy} season`} href="#/standings" link="Full standings" />
            <div className="grid gap-5 lg:grid-cols-3">
              {constructors.slice(0, 3).map((c, i) => <TeamCard key={c.team} c={c} year={sy} i={i} />)}
            </div>
          </section>
        )}

        <section>
          <SectionHead title="Race reports" sub="Who was really quickest, and why they won" href="#/replays" link="All races" />
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {home.last && !home.library.some((l) => l.slug === home.last!.slug) && <GetReplay ev={home.last} signedIn={!!status?.f1tv} />}
            {home.library.slice(0, 5).map((s, i) => <ReplayCard key={s.slug} s={s} i={i} />)}
          </div>
        </section>
      </div>
    </main>
  );
}

function SectionHead({ title, sub, href, link }: { title: string; sub?: string; href?: string; link?: string }) {
  return (
    <div className="mb-5 flex items-end justify-between">
      <div>
        {sub && <div className="mb-0.5 text-[13px] text-white/50">{sub}</div>}
        <h2 className="font-display text-[28px] leading-none font-bold tracking-tight">{title}</h2>
      </div>
      {href && <a href={href} className="text-sm font-medium text-white/60 no-underline transition hover:text-white">{link} ›</a>}
    </div>
  );
}

/* ------------------------------------------------------------------ heroes */

function HeroFrame({ color, word, children }: { color: string; word: string; children: ReactNode }) {
  return (
    <section className="relative h-[600px] overflow-hidden" style={{ background: `radial-gradient(120% 130% at 74% 18%, color-mix(in srgb, ${color} 58%, #07070a) 0%, color-mix(in srgb, ${color} 24%, #09090c) 42%, #0b0b0f 78%)` }}>
      <div className="carbon absolute inset-0" />
      <div className="hero-word pointer-events-none absolute top-[24px] right-0 left-0 text-center font-display font-black whitespace-nowrap uppercase select-none" style={{ fontSize: `min(${Math.round(148 / Math.max(6, word.length))}vw, 400px)` }}>{word}</div>
      {children}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-bg to-transparent" />
    </section>
  );
}

function ChampionHero({ home }: { home: HomeData }) {
  const champ = home.standings.drivers[0];
  const second = home.standings.drivers[1];
  const y = home.standings_year;
  const pts = useCountUp(champ?.points ?? 0, 1500, 300);
  if (!champ) {
    return (
      <HeroFrame color="#e10600" word={String(home.year)}>
        <div className="absolute bottom-24 left-0 px-8"><h1 className="font-display text-6xl font-bold">The {home.year} season is done.</h1></div>
      </HeroFrame>
    );
  }
  const color = teamColor(champ.team);
  return (
    <HeroFrame color={color} word={champ.last}>
      <div className="absolute inset-y-0 left-1/2 w-full max-w-[1520px] -translate-x-1/2">
        <Pic src={driverPic(champ.first, champ.last, champ.team, y)} alt="" className="hero-driver absolute top-[34px] right-[13%] w-[430px] max-w-none max-xl:right-[4%]" />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/25 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-bg via-bg/60 to-transparent" />
      <div className="absolute inset-y-0 left-1/2 w-full max-w-[1520px] -translate-x-1/2">
        <Pic src={teamPic(champ.team, y, "car")} alt="" className="hero-car absolute right-[1%] bottom-[34px] w-[760px] max-xl:w-[580px] max-w-none drop-shadow-[0_22px_24px_rgba(0,0,0,.75)]" />
      </div>
      <div className="relative z-10 mx-auto flex h-full max-w-[1520px] flex-col justify-end px-8 pb-12">
        <div className="reveal flex items-center gap-3 text-[15px] font-medium text-white/80">
          <TeamLogo team={champ.team} year={y} size={28} /> {y} World Champion
        </div>
        <h1 className="reveal mt-3 font-display leading-[0.92]" style={{ animationDelay: "80ms" }}>
          <span className="block text-[44px] font-normal text-white/85">{champ.first}</span>
          <span className="block text-[92px] font-black tracking-[-0.02em] uppercase">{champ.last}</span>
        </h1>
        <div className="reveal mt-6 flex items-end gap-10" style={{ animationDelay: "160ms" }}>
          <Stat v={Math.round(pts)} l="points" />
          <Stat v={champ.wins} l="wins" />
          {second && <Stat v={`+${champ.points - second.points}`} l={`over ${second.last}`} />}
        </div>
        <div className="reveal mt-7 flex gap-3" style={{ animationDelay: "240ms" }}>
          <a href="#/standings" className="btn-solid">Final standings</a>
          <a href="#/schedule" className="btn-glass">The {home.year} season</a>
        </div>
      </div>
    </HeroFrame>
  );
}

function Stat({ v, l }: { v: ReactNode; l: string }) {
  return (
    <div>
      <div className="font-display text-[40px] leading-none font-bold tabular-nums">{v}</div>
      <div className="mt-1 text-[13px] text-white/60">{l}</div>
    </div>
  );
}

function NextRaceHero({ ev, leader, year }: { ev: HomeEvent; leader?: DriverStanding; year: number }) {
  const now = useNow(1000);
  const sessions = [...ev.sessions].filter((s) => s.date).sort((a, b) => utc(a.date!).getTime() - utc(b.date!).getTime());
  const race = sessions.find((s) => s.code === "R") ?? sessions[sessions.length - 1];
  const nextS = sessions.find((s) => utc(s.date!).getTime() > now) ?? race;
  const live = sessions.find((s) => { const t = utc(s.date!).getTime(); return now >= t && now < t + 2 * 3600e3; });
  const left = Math.max(0, (race?.date ? utc(race.date).getTime() : now) - now);
  const parts = [[Math.floor(left / 86400e3), "days"], [Math.floor(left / 3600e3) % 24, "hours"], [Math.floor(left / 60e3) % 60, "min"], [Math.floor(left / 1e3) % 60, "sec"]] as const;
  return (
    <HeroFrame color="#e10600" word={ev.location}>
      <div className="absolute inset-y-0 left-1/2 w-full max-w-[1520px] -translate-x-1/2">
        {ev.track && <TrackSvg x={ev.track.x} y={ev.track.y} width={2.6} stroke="#fff" className="track-draw absolute top-[30px] right-[6%] size-[470px]" />}
        {leader && <Pic src={teamPic(leader.team, year, "car")} alt="" className="hero-car absolute right-[1%] bottom-[30px] w-[700px] max-xl:w-[560px] max-w-none drop-shadow-[0_22px_24px_rgba(0,0,0,.75)]" />}
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/70 via-black/20 to-transparent" />
      <div className="relative z-10 mx-auto flex h-full max-w-[1520px] flex-col justify-end px-8 pb-12">
        <div className="reveal text-[15px] font-medium text-white/80">{flag(ev.country)} Round {ev.round}{ev.total_rounds ? ` of ${ev.total_rounds}` : ""}{live ? `, ${SESSION_SHORT[live.code] ?? live.name} is on now` : ""}</div>
        <h1 className="reveal mt-2 max-w-[760px] font-display text-[72px] leading-[0.95] font-black tracking-[-0.02em]">{ev.event}</h1>
        <div className="reveal mt-2 text-[15px] text-white/70">{ev.circuit ?? ev.location}{race?.date ? `, ${utc(race.date).toLocaleDateString(undefined, { day: "numeric", month: "long" })}` : ""}</div>
        <div className="reveal mt-6 flex gap-3">
          {parts.map(([v, l]) => (
            <div key={l} className="glass w-[92px] rounded-2xl py-3 text-center">
              <div className="h-11 overflow-hidden font-display text-[40px] leading-[44px] font-bold tabular-nums"><span key={v} className="digit-in block">{String(v).padStart(2, "0")}</span></div>
              <div className="text-xs text-white/60">{l}</div>
            </div>
          ))}
        </div>
        <div className="reveal mt-4 flex gap-2">
          {sessions.map((s) => {
            const d = utc(s.date!), on = s === nextS;
            return (
              <div key={s.code} className={cn("rounded-xl px-3.5 py-2", on ? "bg-white text-black" : "bg-white/[0.08]")}>
                <div className={cn("text-xs", on ? "text-black/60" : "text-white/55")}>{SESSION_SHORT[s.code] ?? s.name}</div>
                <div className="text-sm font-semibold">{d.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}</div>
              </div>
            );
          })}
        </div>
      </div>
    </HeroFrame>
  );
}

/* ------------------------------------------------------------------ cards */

/** Seasons from before there were pictures: a results card in the team's colours. */
function PlainCard({ d, i, leader }: { d: DriverStanding; i: number; leader: number }) {
  const color = teamColor(d.team);
  const stats: [string, ReactNode][] = [["Points", d.points], ["Wins", d.wins], ...(d.podiums != null ? ([["Podiums", d.podiums], ["Poles", d.poles ?? 0]] as [string, ReactNode][]) : [])];
  return (
    <article className="reveal relative flex h-[262px] flex-col overflow-hidden rounded-[22px] bg-[#15151b] ring-1 ring-white/10" style={{ animationDelay: `${i * 80}ms` }}>
      <div className="absolute inset-y-0 right-0 w-[46%] overflow-hidden" aria-hidden>
        <div className="absolute -inset-y-6 left-[18%] w-[160%] -skew-x-[16deg]" style={{ background: `linear-gradient(90deg, ${color}, color-mix(in srgb, ${color} 55%, #0b0b0f))` }} />
        <div className="absolute -inset-y-6 left-[8%] w-[5%] -skew-x-[16deg] bg-white/85" />
        <div className="absolute -inset-y-6 left-[-1%] w-[4%] -skew-x-[16deg]" style={{ background: color }} />
      </div>
      <span className="absolute top-4 right-5 font-display text-[58px] leading-none font-black text-white/95 max-xl:text-[42px]">{d.code}</span>
      <div className="relative p-6">
        <span className="rounded-full bg-white px-3 py-1 font-display text-sm font-bold text-black">{["1st", "2nd", "3rd"][d.pos - 1] ?? d.pos}</span>
        <div className="mt-4 text-[15px] text-white/75">{d.first}</div>
        <div className="max-w-[62%] truncate font-display text-[32px] leading-none font-bold">{d.last}</div>
        <div className="mt-2 text-sm text-white/60">{teamShort(d.team)}{d.pos > 1 ? `, ${leader - d.points} behind` : ""}</div>
      </div>
      <dl className="relative mt-auto grid auto-cols-fr grid-flow-col bg-black/75 px-6 py-3.5 backdrop-blur-sm">
        {stats.map(([l, v]) => <div key={l}><dd className="font-display text-[22px] leading-none font-bold tabular-nums">{v}</dd><dt className="mt-1 text-xs text-white/60">{l}</dt></div>)}
      </dl>
    </article>
  );
}

export function DriverCard(p: { d: DriverStanding; year: number; i: number; leader: number }) {
  return driverPic(p.d.first, p.d.last, p.d.team, p.year) ? <PhotoCard {...p} /> : <PlainCard {...p} />;
}

function PhotoCard({ d, year, i, leader }: { d: DriverStanding; year: number; i: number; leader: number }) {
  const color = teamColor(d.team);
  const pts = useCountUp(d.points, 1200, 200 + i * 100);
  return (
    <a href="#/standings" className="reveal zoom group relative block h-[440px] overflow-hidden rounded-[22px] no-underline ring-1 ring-white/10" style={{ ...teamBackdrop(color), animationDelay: `${i * 90}ms` }}>
      <div className="carbon absolute inset-0" />
      <div className="absolute -top-5 left-3 font-display text-[190px] leading-none font-black text-white/[0.13] select-none">{d.pos}</div>
      <Pic src={driverPic(d.first, d.last, d.team, year)} alt={`${d.first} ${d.last}`} className="zoom-img absolute top-[26px] left-1/2 w-[310px] max-w-none -translate-x-1/2"
        fallback={<div className="absolute inset-x-0 top-24 text-center font-display text-[110px] font-black text-white/25">{d.code}</div>} />
      <div className="absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-black via-black/70 to-transparent" />
      <TeamLogo team={d.team} year={year} size={30} className="absolute top-4 right-4" />
      <div className="absolute inset-x-5 bottom-5">
        <div className="text-[15px] text-white/75">{d.first}</div>
        <div className="truncate font-display text-[30px] leading-none font-bold">{d.last}</div>
        <div className="mt-3 flex items-baseline justify-between">
          <span className="text-sm text-white/60">{teamShort(d.team)}</span>
          <span className="text-sm text-white/70"><b className="font-display text-2xl text-white tabular-nums">{Math.round(pts)}</b> pts</span>
        </div>
        <div className="mt-2 h-[3px] rounded-full bg-white/15"><div className="bar-grow h-full rounded-full" style={{ width: `${(d.points / Math.max(1, leader)) * 100}%`, background: color }} /></div>
      </div>
    </a>
  );
}

export function TeamCard({ c, year, i }: { c: TeamStanding; year: number; i: number }) {
  const color = teamColor(c.team);
  const pts = useCountUp(c.points, 1200, 200 + i * 100);
  return (
    <a href="#/standings" className={cn("reveal group relative block overflow-hidden rounded-[22px] no-underline ring-1 ring-white/10", teamPic(c.team, year, "car") ? "h-[250px]" : "h-[108px]")} style={{ ...teamBackdrop(color, 120), animationDelay: `${i * 90}ms` }}>
      <div className="carbon absolute inset-0" />
      <div className="relative flex items-start justify-between p-5">
        <div className="flex items-center gap-4">
          <span className="font-display text-[54px] leading-none font-black">{c.pos}</span>
          <div>
            <div className="font-display text-2xl leading-tight font-bold">{teamShort(c.team)}</div>
            <div className="text-sm text-white/65"><b className="text-white tabular-nums">{Math.round(pts)}</b> points, {c.wins} {c.wins === 1 ? "win" : "wins"}</div>
          </div>
        </div>
        {teamPic(c.team, year, "logo") && <TeamLogo team={c.team} year={year} size={36} />}
      </div>
      <Pic src={teamPic(c.team, year, "car")} alt="" className="car-in absolute bottom-6 left-1/2 w-[94%] max-w-none -translate-x-1/2 drop-shadow-[0_14px_14px_rgba(0,0,0,.6)] transition-transform duration-500 group-hover:translate-x-[-48%]" style={{ animationDelay: `${250 + i * 140}ms` }} />
    </a>
  );
}

export function ReplayCard({ s, i }: { s: LibraryItem; i: number }) {
  const win = s.podium?.[0];
  const [first, last] = splitName(win?.name ?? "");
  const color = win ? teamColor(win.team) : "#55556a";
  return (
    <a href={`#/s/${s.slug}`} className="reveal zoom group relative block h-[270px] overflow-hidden rounded-[22px] no-underline ring-1 ring-white/10" style={{ ...teamBackdrop(color, 135), animationDelay: `${i * 70}ms` }}>
      <div className="carbon absolute inset-0" />
      {s.track && <TrackSvg x={s.track.x} y={s.track.y} width={2.4} stroke="rgba(255,255,255,.28)" className="absolute top-1/2 left-[6%] size-[230px] -translate-y-[58%]" />}
      {win && <Pic src={driverPic(first, last, win.team, s.year)} alt={win.name} className="zoom-img absolute top-5 right-[3%] w-[225px] max-w-none" fallback={<div className="absolute top-6 right-6 font-display text-[92px] leading-none font-black text-white/20">{win.code}</div>} />}
      <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black via-black/75 to-transparent" />
      <div className="absolute inset-x-5 bottom-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] text-white/65">{flag(s.country ?? "")} {s.year}, round {s.round}, {s.kind.toLowerCase()}</div>
          <div className="truncate font-display text-2xl font-bold">{s.event}</div>
          <div className="mt-1 flex gap-3.5 text-[13px]">
            {(s.podium ?? []).map((p, k) => <span key={p.code} className="inline-flex items-center gap-1.5"><span className="text-white/50">{k + 1}</span><i className="h-3 w-[3px]" style={{ background: p.color }} /><b>{p.code}</b></span>)}
          </div>
        </div>
        <PlayIcon />
      </div>
    </a>
  );
}

function PlayIcon() {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white text-black transition-transform duration-300 group-hover:scale-110">
      <svg viewBox="0 0 24 24" className="ml-0.5 size-5" fill="currentColor"><path d="M7 4.5v15l13-7.5z" /></svg>
    </span>
  );
}

/** The latest race, when it isn't downloaded yet: downloads and opens it in one click. */
function GetReplay({ ev, signedIn }: { ev: HomeEvent; signedIn: boolean }) {
  const { jobs, prepare } = useJobs();
  const j = ev.slug ? jobs[ev.slug] : undefined;
  const busy = j && (j.state === "loading" || j.state === "processing");
  return (
    <button disabled={!ev.slug || busy} onClick={() => ev.slug && prepare(ev.slug)} className="reveal group relative block h-[270px] overflow-hidden rounded-[22px] text-left ring-1 ring-white/10" style={teamBackdrop("#e10600", 135)}>
      <div className="carbon absolute inset-0" />
      {ev.track && <TrackSvg x={ev.track.x} y={ev.track.y} width={2.6} stroke="#fff" className="track-draw absolute top-1/2 right-[6%] size-[210px] -translate-y-[60%]" />}
      <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black via-black/70 to-transparent" />
      <div className="absolute inset-x-5 bottom-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] text-white/65">{flag(ev.country)} Latest race, round {ev.round}</div>
          <div className="truncate font-display text-2xl font-bold">{ev.event}</div>
          <div className={cn("mt-1 text-[13px]", j?.state === "error" ? "text-bad" : "text-white/70")}>{j?.message ?? (signedIn ? "Download and watch" : "Download and watch (may need an F1 TV sign-in)")}</div>
        </div>
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white text-black transition-transform duration-300 group-hover:scale-110">
          {busy ? <span className="spinner size-5 border-black/20 border-t-black" /> : <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v12m-5-5 5 5 5-5M5 20h14" /></svg>}
        </span>
      </div>
    </button>
  );
}

function HomeSkeleton() {
  return (
    <main>
      <div className="h-[600px] animate-pulse bg-panel" />
      <div className="mx-auto grid max-w-[1520px] grid-cols-3 gap-5 px-8 pt-12">{[0, 1, 2].map((k) => <div key={k} className="h-[440px] animate-pulse rounded-[22px] bg-panel" />)}</div>
    </main>
  );
}
