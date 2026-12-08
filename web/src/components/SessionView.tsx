import { useEffect, useMemo, useState } from "react";
import { ErrorPage, type AppStatus } from "../App";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import type { SessionData } from "../lib/types";
import Analysis from "./Analysis";
import Ghost from "./Ghost";
import BattleView from "./BattleView";
import Replay, { type Watch } from "./Replay";
import StrategyLab from "./StrategyLab";

const TABS = [
  { id: "replay", label: "Replay" },
  { id: "analysis", label: "Laps & tyres" },
  { id: "strategy", label: "Strategy lab", raceOnly: true },
  { id: "battle", label: "Battle", raceOnly: true },
  { id: "ghost", label: "Ghost lap" },
];

export default function SessionView({ slug, tab: wantedTab, at, status }: { slug: string; tab: string; at: number | null; status: AppStatus | null }) {
  const [data, setData] = useState<SessionData | null>(null);
  const [watch, setWatch] = useState<Watch | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.session(slug).then(setData).catch((e) => setErr(String(e.message ?? e)));
  }, [slug]);

  const tabs = useMemo(() => TABS.filter((t) => !t.raceOnly || data?.meta.race), [data]);

  useEffect(() => {
    if (data) document.title = `${data.meta.event} ${data.meta.kind} · Pitcom`;
  }, [data]);

  if (err) return <ErrorPage title="Couldn't open this session">{/not found/i.test(err) ? "It isn't in your library. It may have been removed in Settings." : err}</ErrorPage>;
  if (!data) return <SessionSkeleton />;

  const m = data.meta;
  const tab = tabs.some((x) => x.id === wantedTab) ? wantedTab : "replay";
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-end justify-between gap-5 border-b border-white/[0.07] px-5 pt-3.5">
        <div>
          <div className="text-[13px] text-white/60">{m.year}, round {m.round}, {m.location}</div>
          <h1 className="display mb-2.5 text-2xl">
            {m.event}
            <span className="ml-2 rounded-full bg-white/10 px-3 py-1 align-middle font-sans text-xs font-medium text-white/80">{m.kind}</span>
          </h1>
        </div>
        <nav className="flex gap-1">
          {m.race && <a href={`#/drive/${slug}`} className="mr-2 mb-1.5 self-center rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-white no-underline hover:bg-accent2">Drive this race</a>}
          {tabs.map((t) => (
            <a
              key={t.id}
              href={`#/s/${slug}/${t.id}`}
              className={cn(
                "-mb-px border-b-2 px-3.5 py-2.5 font-semibold no-underline transition-colors",
                tab === t.id ? "border-accent text-text" : "border-transparent text-muted hover:text-text",
              )}
            >{t.label}</a>
          ))}
        </nav>
      </div>
      {/* Stays mounted so switching tabs keeps your place in the race. */}
      <div className={tab === "replay" ? "contents" : "hidden"}>
        <Replay data={data} slug={slug} ai={!!status?.ai} active={tab === "replay"} watch={watch} at={at} />
      </div>
      {tab === "analysis" && <Analysis data={data} />}
      {tab === "strategy" && data.meta.race && <StrategyLab data={data} slug={slug} />}
      {tab === "battle" && data.meta.race && <BattleView data={data} onWatch={(pair, t) => { setWatch((w) => ({ pair, t, n: (w?.n ?? 0) + 1 })); location.hash = `#/s/${slug}/replay`; }} />}
      {tab === "ghost" && <Ghost data={data} slug={slug} />}
    </div>
  );
}

function SessionSkeleton() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="border-b border-line px-5 pt-4 pb-3">
        <div className="h-3 w-48 animate-pulse bg-line" />
        <div className="mt-3 h-6 w-72 animate-pulse bg-line" />
      </div>
      <div className="grid flex-1 gap-3 p-3 lg:grid-cols-[280px_1fr_320px]">
        <div className="h-[520px] animate-pulse bg-panel" />
        <div className="flex h-[520px] items-center justify-center bg-panel text-sm text-muted"><span className="spinner mr-2" />Loading session…</div>
        <div className="h-[520px] animate-pulse bg-panel" />
      </div>
    </div>
  );
}
