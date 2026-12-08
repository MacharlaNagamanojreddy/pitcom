import { driverPic } from "../lib/teams";
import { Pic, TeamLogo, teamBackdrop } from "./Pic";
import Tyre from "./Tyre";
import { cn } from "../lib/cn";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../lib/api";
import { fmtGap, fmtLap, type CarState } from "../lib/replay";
import type { SessionData, Telemetry } from "../lib/types";

const CHUNK = 60;

/** Live telemetry for one car, fetched from the server in one-minute chunks. */
function useTelemetry(slug: string, code: string | null, t: number) {
  const cache = useRef<Record<string, Telemetry | "loading" | "error">>({});
  const [, force] = useState(0);
  const chunk = Math.floor(t / CHUNK);
  useEffect(() => {
    if (!code) return;
    for (const c of [chunk, chunk + 1]) {
      const key = `${code}:${c}`;
      if (cache.current[key]) continue;
      cache.current[key] = "loading";
      api.telemetry(slug, code, c * CHUNK, (c + 1) * CHUNK)
        .then((tel) => { cache.current[key] = tel; force((x) => x + 1); })
        .catch(() => { cache.current[key] = "error"; force((x) => x + 1); });
    }
  }, [slug, code, chunk]);
  if (!code) return { now: null, trace: [] as number[], state: "none" };
  const cur = cache.current[`${code}:${chunk}`];
  if (!cur || cur === "loading") return { now: null, trace: [], state: "loading" };
  if (cur === "error" || !cur.speed?.length) return { now: null, trace: [], state: "error" };
  const k = Math.max(0, Math.min(cur.t.length - 1, Math.round((t - cur.t[0]) * 4)));
  const prev = cache.current[`${code}:${chunk - 1}`];
  const all = [...(prev && typeof prev === "object" ? prev.speed ?? [] : []), ...cur.speed.slice(0, k + 1)];
  return {
    now: { speed: cur.speed[k], throttle: cur.throttle[k], brake: cur.brake[k], gear: cur.gear[k], rpm: cur.rpm[k], drs: cur.drs[k] },
    trace: all.slice(-120),
    state: "ok",
  };
}

export default function DriverPanel({ data, slug, t, cars, focus, onPick }: {
  data: SessionData; slug: string; t: number; cars: CarState[]; focus: string | null; onPick: (c: string) => void;
}) {
  const code = focus ?? cars[0]?.code ?? null;
  const tel = useTelemetry(slug, code, t);
  if (!code) return null;
  const d = data.drivers[code];
  const c = cars.find((x) => x.code === code)!;
  const n = tel.now;

  const stat = (label: string, value: ReactNode) => (
    <div className="flex flex-col rounded-lg bg-bg2 px-2.5 py-1.5">
      <span className="text-[10px] tracking-wider text-dim uppercase">{label}</span>
      <b className="text-[13px] font-semibold">{value}</b>
    </div>
  );

  return (
    <div className="flex flex-col gap-2.5 overflow-y-auto p-2.5">
      <div className="flex flex-wrap gap-1">
        {cars.map((x) => (
          <button
            key={x.code}
            className={cn("rounded border bg-bg2 px-1.5 py-0.5 text-[11px] font-bold transition", x.code === code ? "bg-white/10 opacity-100" : "opacity-55 hover:opacity-100")}
            style={{ borderColor: data.drivers[x.code].color }}
            onClick={() => onPick(x.code)}
          >{x.code}</button>
        ))}
      </div>
      <div className="relative h-[170px] shrink-0 overflow-hidden rounded-2xl" style={teamBackdrop(d.color, 120)}>
        <div className="carbon absolute inset-0" />
        <div className="absolute -top-2 right-[38%] font-display text-[120px] leading-none font-black text-white/[0.12]">{d.number}</div>
        <Pic src={driverPic(d.first, d.last, d.team, data.meta.year)} alt={d.name} className="absolute top-2 right-0 w-[170px] max-w-none" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-transparent to-transparent" />
        <div className="absolute inset-y-4 left-4 flex flex-col">
          <TeamLogo team={d.team} year={data.meta.year} size={26} />
          <div className="mt-auto text-sm text-white/75">{d.first}</div>
          <div className="font-display text-2xl leading-none font-bold">{d.last}</div>
          <div className="mt-2 font-display text-xl font-bold">P{c.pos}</div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {stat(data.meta.race ? "Gap" : "Best", fmtGap(c, data.meta.race))}
        {stat("Tyre", <span className="flex items-center gap-1.5"><Tyre c={c.compound} size={20} />{c.compound?.toLowerCase() ?? "—"} · {c.tyreAge ?? "—"} laps</span>)}
        {stat("Last lap", fmtLap(c.last))}
        {stat("Best lap", fmtLap(c.best))}
        {data.meta.race && stat("Pit stops", c.stops)}
        {data.meta.race && d.grid ? stat("Grid", `P${d.grid}`) : null}
      </div>

      <div className="flex items-stretch gap-2">
        <div className="flex-1 rounded-lg bg-bg2 p-2 text-center">
          <div className="num text-[32px] leading-tight font-extrabold">{n ? n.speed : c.speed}</div>
          <div className="text-[10px] tracking-widest text-dim uppercase">km/h</div>
        </div>
        <div className="flex-1 rounded-lg bg-bg2 p-2 text-center">
          <div className="num text-[32px] leading-tight font-extrabold">{n ? (n.gear === 0 ? "N" : n.gear) : "–"}</div>
          <div className="text-[10px] tracking-widest text-dim uppercase">gear</div>
        </div>
        {data.meta.year < 2026 && <div className={cn("flex items-center rounded-lg px-3 font-black tracking-widest transition", n?.drs ? "bg-good text-emerald-950" : "bg-bg2 text-dim")}>DRS</div>}
      </div>
      <Bar label="Throttle" value={n?.throttle ?? 0} color="#33d17a" />
      <Bar label="Brake" value={n?.brake ?? 0} color="#ff2442" />
      <Bar label="RPM" value={n ? Math.min(100, (n.rpm / 13000) * 100) : 0} color="#3d8bff" text={n ? `${n.rpm}` : ""} />
      <Spark values={tel.trace} color={d.color} />
      {tel.state === "error" && <div className="text-xs text-muted">No detailed telemetry for this car right now. It needs an internet connection and an F1 TV sign-in the first time.</div>}
    </div>
  );
}

function Bar({ label, value, color, text }: { label: string; value: number; color: string; text?: string }) {
  return (
    <div className="grid grid-cols-[58px_1fr_50px] items-center gap-2 text-[11px] text-muted">
      <span>{label}</span>
      <div className="h-2.5 overflow-hidden rounded-full bg-bg2">
        <div className="h-full rounded-full transition-[width] duration-100 ease-linear" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
      </div>
      <b className="num text-right font-semibold text-text">{text ?? `${Math.round(value)}%`}</b>
    </div>
  );
}

function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <div className="h-[60px] rounded-lg bg-bg2" />;
  const W = 300, H = 70, max = 360;
  const pts = values.map((v, k) => `${(k / (values.length - 1)) * W},${H - (v / max) * H}`).join(" ");
  return (
    <svg className="block h-[60px] w-full rounded-lg bg-bg2" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <text x="4" y="12" fill="#77779a" fontSize="10">speed · last 30s</text>
    </svg>
  );
}
