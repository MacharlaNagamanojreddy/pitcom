import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { teamColor, teamPic, teamShort } from "../lib/teams";
import type { DriverStanding, Standings as S, TeamStanding } from "../lib/types";
import { DriverCard, TeamCard } from "./HomeDash";
import { Avatar, Pic, TeamLogo } from "./Pic";

const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR - 2018 + 1 }, (_, k) => THIS_YEAR - k);

export default function Standings() {
  const [year, setYear] = useState(THIS_YEAR);
  const [tab, setTab] = useState<"drivers" | "constructors">("drivers");
  const [loaded, setLoaded] = useState<(S & { year: number }) | null>(null);
  const st = loaded?.year === year ? loaded : null;   // never show one season under another's heading
  const [err, setErr] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    setErr(null);
    let stale = false;
    api.standings(year).then((r) => { if (!stale) setLoaded(r); }).catch((e) => { if (!stale) setErr(String(e.message ?? e)); });
    return () => { stale = true; };
  }, [year, tries]);

  const D = st?.drivers ?? [], C = st?.constructors ?? [];
  return (
    <main className="mx-auto w-full max-w-[1520px] px-8 pt-10 pb-16">
      <div className="reveal mb-8 flex flex-wrap items-end justify-between gap-4">
        <h1 className="page-title">{year} standings</h1>
        <div className="flex items-center gap-3">
          <Seg value={tab} onChange={setTab} options={[["drivers", "Drivers"], ["constructors", "Constructors"]]} />
          <select className="pill-select" value={year} onChange={(e) => setYear(+e.target.value)}>
            {YEARS.map((y) => <option key={y}>{y}</option>)}
          </select>
        </div>
      </div>
      {err && <div className="surface p-8 text-muted">{err}<button className="btn-glass mt-5 block" onClick={() => setTries(tries + 1)}>Try again</button></div>}
      {!st && !err && <div className="grid grid-cols-3 gap-5">{[0, 1, 2].map((i) => <div key={i} className="h-[440px] animate-pulse rounded-[22px] bg-panel" />)}</div>}
      {st && D.length === 0 && <div className="surface p-8 text-muted">No standings yet for {year}.</div>}

      {tab === "drivers" && D.length > 0 && (
        <div key={`d${year}`}>
          <div className="grid gap-5 lg:grid-cols-3">{D.slice(0, 3).map((d, i) => <DriverCard key={d.code} d={d} year={year} i={i} leader={D[0].points} />)}</div>
          <div className="surface mt-5 overflow-hidden p-2">{D.slice(3).map((d) => <DriverRow key={d.code} d={d} year={year} max={D[0].points} />)}</div>
        </div>
      )}
      {tab === "constructors" && C.length > 0 && (
        <div key={`c${year}`}>
          <div className="grid gap-5 lg:grid-cols-3">{C.slice(0, 3).map((c, i) => <TeamCard key={c.team} c={c} year={year} i={i} />)}</div>
          <div className="surface mt-5 overflow-hidden p-2">{C.slice(3).map((c) => <TeamRow key={c.team} c={c} year={year} max={C[0].points} />)}</div>
        </div>
      )}
    </main>
  );
}

function DriverRow({ d, year, max }: { d: DriverStanding; year: number; max: number }) {
  return (
    <div className="grid grid-cols-[44px_52px_minmax(0,1.1fr)_minmax(0,.8fr)_minmax(0,1fr)_90px_80px] items-center gap-4 rounded-2xl px-4 py-2 transition hover:bg-white/[0.045]">
      <span className="text-center font-display text-2xl font-bold text-white/50">{d.pos}</span>
      <Avatar first={d.first} last={d.last} team={d.team} year={year} label={d.code} size={50} />
      <span className="truncate text-[17px]"><span className="text-white/60">{d.first} </span><b className="font-semibold">{d.last}</b></span>
      <span className="flex items-center gap-2.5 truncate text-sm text-white/65"><TeamLogo team={d.team} year={year} size={22} />{teamShort(d.team)}</span>
      <Bar v={d.points / Math.max(1, max)} color={teamColor(d.team)} />
      <span className="text-right text-sm text-white/55">{d.wins} {d.wins === 1 ? "win" : "wins"}</span>
      <b className="text-right font-display text-[22px] tabular-nums">{d.points}</b>
    </div>
  );
}

function TeamRow({ c, year, max }: { c: TeamStanding; year: number; max: number }) {
  return (
    <div className="grid h-[84px] grid-cols-[44px_44px_minmax(0,.8fr)_minmax(0,1.1fr)_minmax(0,1fr)_90px_80px] items-center gap-4 rounded-2xl px-4 transition hover:bg-white/[0.045]">
      <span className="text-center font-display text-2xl font-bold text-white/50">{c.pos}</span>
      <TeamLogo team={c.team} year={year} size={34} />
      <b className="truncate font-display text-xl">{teamShort(c.team)}</b>
      <Pic src={teamPic(c.team, year, "car")} className="car-in max-h-[70px] w-full object-contain" fallback={<span />} />
      <Bar v={c.points / Math.max(1, max)} color={teamColor(c.team)} />
      <span className="text-right text-sm text-white/55">{c.wins} {c.wins === 1 ? "win" : "wins"}</span>
      <b className="text-right font-display text-[22px] tabular-nums">{c.points}</b>
    </div>
  );
}

function Bar({ v, color }: { v: number; color: string }) {
  return <div className="h-1 rounded-full bg-white/10"><div className="bar-grow h-full rounded-full" style={{ width: `${v * 100}%`, background: color }} /></div>;
}

export function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex rounded-full bg-white/[0.08] p-1">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={cn("rounded-full px-5 py-1.5 text-sm font-semibold transition-colors", v === value ? "bg-white text-black" : "text-white/60 hover:text-white")}>{l}</button>
      ))}
    </div>
  );
}
