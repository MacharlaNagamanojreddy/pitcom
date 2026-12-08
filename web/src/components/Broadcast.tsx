import { useEffect, useRef, useState } from "react";
import { driverPic } from "../lib/teams";
import { Avatar, Pic, TeamLogo, teamBackdrop } from "./Pic";
import { ShareIcon } from "./Share";
import { cn } from "../lib/cn";
import { fmtLap, type CarState } from "../lib/replay";
import type { RaceEvent, SessionData } from "../lib/types";

/** TV-style graphics layered over the track map: start lights, pop-ups, Safety Car banner and podium. */
export default function Broadcast({ data, t, cars, status, onShare }: { data: SessionData; t: number; cars: CarState[]; status: string; onShare: () => void }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {data.meta.race && <StartLights t={t} />}
      <StatusBanner status={status} />
      <Toasts data={data} t={t} />
      <LeaderCard data={data} cars={cars} t={t} />
      {data.meta.race && <Podium data={data} t={t} onShare={onShare} />}
    </div>
  );
}

/* ---------- Five red lights ---------- */
function StartLights({ t }: { t: number }) {
  if (t < -7 || t > 2.2) return null;
  const on = Math.max(0, Math.min(5, Math.floor(t + 6)));
  const out = t >= 0;
  return (
    <div className="absolute inset-x-0 top-[14%] flex flex-col items-center gap-4">
      <div className="flex gap-2 rounded-lg bg-[#111116] px-4 py-3 ring-1 ring-white/10">
        {[0, 1, 2, 3, 4].map((k) => (
          <div key={k} className="flex flex-col gap-1.5 rounded-lg bg-black p-1.5">
            {[0, 1].map((r) => (
              <div
                key={r}
                className={cn(
                  "size-8 rounded-full",
                  !out && k < on ? "bg-[#e1001a]" : "bg-[#26262c]",
                )}
              />
            ))}
          </div>
        ))}
      </div>
      {out && <div className="bg-white px-4 py-1 font-display text-xl font-bold tracking-[0.2em] text-black uppercase">Lights out</div>}
    </div>
  );
}

/* ---------- Safety Car / VSC / red flag banner ---------- */
const BANNERS: Record<string, { text: string; cls: string }> = {
  "4": { text: "SAFETY CAR", cls: "bg-flag text-black" },
  "6": { text: "VIRTUAL SAFETY CAR", cls: "bg-flag text-black" },
  "7": { text: "VSC ENDING", cls: "bg-flag/80 text-black" },
  "5": { text: "RED FLAG", cls: "bg-accent text-white" },
};
function StatusBanner({ status }: { status: string }) {
  const b = BANNERS[status];
  if (!b) return null;
  return (
    <div className="absolute inset-x-0 top-0 flex justify-center">
      <div className={cn("mt-3 px-5 py-1 font-display text-base font-bold tracking-[0.18em] uppercase", b.cls)}>{b.text}</div>
    </div>
  );
}

/* ---------- Pop-up graphics ---------- */
interface Toast { id: string; e: RaceEvent; born: number }
const SHOW_MS = 4200;

function wanted(e: RaceEvent) {
  if (e.kind === "overtake" || e.kind === "pit" || e.kind === "battle") return e.priority >= 2;
  return e.kind === "fastest_lap" || e.kind === "retirement" || e.kind === "finish";
}

function Toasts({ data, t }: { data: SessionData; t: number }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const last = useRef(t);

  useEffect(() => {
    const prev = last.current;
    last.current = t;
    if (t < prev || t - prev > 90) return; // scrubbing: don't replay a flood of graphics
    const fresh = data.events.filter((e) => e.t > prev && e.t <= t && wanted(e));
    if (!fresh.length) return;
    const now = performance.now();
    setToasts((ts) => [...ts, ...fresh.map((e, k) => ({ id: `${e.t}-${e.kind}-${k}`, e, born: now }))].slice(-2));
  }, [t, data]);

  useEffect(() => {
    if (!toasts.length) return;
    const h = setInterval(() => setToasts((ts) => ts.filter((x) => performance.now() - x.born < SHOW_MS)), 300);
    return () => clearInterval(h);
  }, [toasts.length]);

  return (
    <div className="absolute bottom-4 left-4 flex w-[min(360px,60%)] flex-col gap-1.5">
      {toasts.map((x) => <Graphic key={x.id} e={x.e} data={data} />)}
    </div>
  );
}

const KIND: Record<string, { label: string; color: string }> = {
  overtake: { label: "OVERTAKE", color: "#21d07a" },
  pit: { label: "PIT STOP", color: "#8b8bff" },
  battle: { label: "BATTLE", color: "#ff9a3d" },
  fastest_lap: { label: "FASTEST LAP", color: "#b26bff" },
  retirement: { label: "RETIRED", color: "#ff5a5a" },
  finish: { label: "CHEQUERED FLAG", color: "#ffffff" },
};

function Graphic({ e, data }: { e: RaceEvent; data: SessionData }) {
  const k = KIND[e.kind] ?? { label: e.kind.toUpperCase(), color: "#888" };
  const drivers = e.drivers.filter((c) => data.drivers[c]);
  const two = drivers.length >= 2 && (e.kind === "overtake" || e.kind === "battle");
  return (
    <div className="animate-[fade-up_0.25s_ease-out] overflow-hidden rounded-xl bg-[#15151c]/90 backdrop-blur-xl ring-1 ring-white/10">
      <div className="flex items-center justify-between bg-[#e10600] px-2.5 py-0.5 text-[10px] font-bold tracking-[0.16em] text-white uppercase" style={e.kind === "fastest_lap" ? { background: "#7b2cbf" } : undefined}>
        <span>{k.label}</span>
        {e.lap ? <span className="opacity-80">Lap {e.lap}</span> : null}
      </div>
      {two ? (
        <div className="flex items-center gap-2 px-2.5 py-1.5 text-[13px] font-bold uppercase">
          <DriverTag code={drivers[0]} data={data} />
          <span className="text-[10px] text-dim">{e.kind === "overtake" ? "passes" : "vs"}</span>
          <DriverTag code={drivers[1]} data={data} />
        </div>
      ) : drivers[0] ? (
        <div className="flex items-center gap-2 px-2.5 pt-1.5 text-[13px] font-bold uppercase"><DriverTag code={drivers[0]} data={data} /></div>
      ) : null}
      <div className={cn("truncate px-2.5 pb-1.5 text-xs text-zinc-300", !drivers.length && "pt-1.5")}>{e.text}</div>
    </div>
  );
}

function DriverTag({ code, data }: { code: string; data: SessionData }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <i className="h-3.5 w-[3px]" style={{ background: data.drivers[code].color }} />
      {data.drivers[code].last.toUpperCase()}
    </span>
  );
}

/* ---------- Leader card (top right) ---------- */
function LeaderCard({ data, cars, t }: { data: SessionData; cars: CarState[]; t: number }) {
  const lead = cars[0];
  if (!lead || t < 0) return null;
  const d = data.drivers[lead.code];
  const label = data.meta.race ? "Leader" : "Fastest";
  return (
    <div className="absolute top-4 right-4 flex items-center gap-3 rounded-full bg-black/55 py-1.5 pr-5 pl-1.5 ring-1 ring-white/10 backdrop-blur-xl">
      <Avatar first={d.first} last={d.last} team={d.team} year={data.meta.year} label={lead.code.slice(0, 2)} size={42} />
      <div className="leading-tight">
        <div className="text-xs text-white/55">{label}</div>
        <div className="font-display text-base font-bold">{d.last}</div>
      </div>
      {!data.meta.race && lead.best ? <span className="num text-sm text-purple">{fmtLap(lead.best)}</span> : null}
    </div>
  );
}

/* ---------- Result card at the chequered flag ---------- */
function Podium({ data, t, onShare }: { data: SessionData; t: number; onShare: () => void }) {
  const [closed, setClosed] = useState(false);
  const fin = data.events.find((e) => e.kind === "finish" && e.priority >= 3);
  const show = fin && t >= fin.t + 2;
  useEffect(() => { if (!show) setClosed(false); }, [show]);
  if (!show || closed) return null;
  const top = Object.entries(data.drivers).filter(([, d]) => d.result && d.result <= 10).sort((a, b) => a[1].result! - b[1].result!);
  const win = data.finish_t[top[0]?.[0]];
  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/55">
      <div className="max-h-[96%] w-[min(600px,94%)] animate-[fade-up_0.4s_ease-out] overflow-y-auto rounded-[22px] bg-[#111116] shadow-2xl ring-1 ring-white/10">
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <span className="font-display text-xl font-bold">{data.meta.event} result</span>
          <button className="ml-auto mr-4 flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-black hover:bg-white/85" onClick={onShare}><ShareIcon />Share</button>
          <button className="text-2xl leading-none text-white/60 hover:text-white" onClick={() => setClosed(true)} aria-label="Close">×</button>
        </div>
        <div className="grid grid-cols-3 gap-2 px-4 pb-3">
          {top.slice(0, 3).map(([code, d], i) => (
            <div key={code} className="reveal relative h-[190px] overflow-hidden rounded-2xl" style={{ ...teamBackdrop(d.color), animationDelay: `${i * 120}ms` }}>
              <div className="absolute -top-2 left-2 font-display text-[90px] leading-none font-black text-white/[0.16]">{i + 1}</div>
              <Pic src={driverPic(d.first, d.last, d.team, data.meta.year)} className="absolute top-3 left-1/2 w-[165px] max-w-none -translate-x-1/2" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black to-transparent px-3 pt-10 pb-2.5">
                <div className="truncate font-display text-lg leading-none font-bold">{d.last}</div>
              </div>
            </div>
          ))}
        </div>
        {top.map(([code, d], i) => {
          const lapsOf = (c: string) => data.laps[c]?.[data.laps[c].length - 1]?.lap ?? 0;
          const down = lapsOf(top[0][0]) - lapsOf(code);
          const gap = i === 0 ? "" : down > 0 ? `+${down} LAP${down > 1 ? "S" : ""}` : win == null || data.finish_t[code] == null ? "" : `+${(data.finish_t[code] - win).toFixed(3)}`;
          return (
            <div key={code} className={cn("grid grid-cols-[30px_20px_1fr_auto] items-center gap-3 px-5 py-1 text-sm", i % 2 ? "bg-white/[0.02]" : "")}>
              <span className={cn("flex h-6 items-center justify-center font-display font-bold", i < 3 ? "bg-white text-black" : "text-muted")}>{d.result}</span>
              <TeamLogo team={d.team} year={data.meta.year} size={18} />
              <span className="truncate"><b>{d.last}</b> <span className="text-xs text-dim">{d.team}</span></span>
              <span className="num text-xs text-muted">{i === 0 ? "WINNER" : gap || d.status}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
