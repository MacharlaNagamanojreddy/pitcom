import { useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { fmtClock, startTime } from "../lib/replay";
import type { Moment, SessionData } from "../lib/types";
import { ShareIcon, VideoIcon } from "./Share";

export const MOMENT_COLOURS: Record<string, string> = { lead: "#ffffff", overtake: "#21d07a", pit: "#3d8bff", flag: "#ffd21f", retire: "#ff5a5a", fastest: "#b26bff", finish: "#ffffff", start: "#ff3d33" };

export default function Moments({ data, moments, t, err, onJump, onShare, onClip, onShareResult, onHighlights }: {
  data: SessionData; moments: Moment[] | null; t: number; err: string | null;
  onJump: (m: Moment) => void; onShare: (m: Moment) => void; onClip: (m: Moment) => void; onShareResult: () => void; onHighlights: () => void;
}) {
  const [all, setAll] = useState(false);
  const list = (moments ?? []).filter((m) => all || m.score >= 3);
  const now = list.reduce((k, m, i) => (m.t - 6 <= t ? i : k), -1);
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => { at.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [now]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-2 gap-2 p-2.5 pb-0">
        <button className="flex items-center justify-center gap-2 rounded-lg bg-white px-2 py-2 text-[13px] font-semibold text-black hover:bg-white/85" onClick={onHighlights} disabled={!moments}><VideoIcon />Make a video</button>
        <button className="flex items-center justify-center gap-2 rounded-lg bg-white/10 px-2 py-2 text-[13px] font-semibold hover:bg-white/20" onClick={onShareResult}><ShareIcon />Share result</button>
      </div>
      <div className="flex items-center justify-between px-3.5 pt-3 pb-1 text-xs text-muted">
        <span>Click a moment to watch it</span>
        <button className="font-semibold hover:text-text" onClick={() => setAll(!all)}>{all ? "Big moments only" : "Show all"}</button>
      </div>
      {err && <div className="p-4 text-sm text-muted">{err}</div>}
      {!moments && !err && <div className="p-4 text-sm text-muted"><span className="spinner mr-2" />Finding the big moments…</div>}
      {moments && list.length === 0 && <div className="p-4 text-sm text-muted">Nothing big happened in this one.</div>}
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2.5 pt-1">
        {list.map((m, i) => (
          <div key={`${m.t}${m.title}`} ref={i === now ? at : null} className={cn("group relative flex items-center rounded-xl transition-colors", i === now ? "bg-white/[0.1]" : "hover:bg-white/[0.05]", i > now && "opacity-75 hover:opacity-100")}>
            <button className="flex min-w-0 flex-1 items-center gap-3 px-2.5 py-2 text-left" onClick={() => onJump(m)}>
              <i className={cn("shrink-0 rounded-full", m.score >= 8 ? "size-3" : "size-2")} style={{ background: MOMENT_COLOURS[m.kind] ?? "#888" }} />
              <span className="min-w-0">
                <span className={cn("block leading-snug", m.score >= 6 ? "text-[14px] font-semibold" : "text-[13px]")}>{m.title}</span>
                <span className="block text-xs text-dim">{m.lap ? `Lap ${m.lap}` : fmtClock(m.t - (data.meta.race ? 0 : startTime(data)))}</span>
              </span>
            </button>
            <span className="flex pr-1.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
              <button className="rounded-lg p-2 text-muted hover:bg-white/10 hover:text-text" title="Share a card" aria-label={`Share: ${m.title}`} onClick={() => onShare(m)}><ShareIcon /></button>
              <button className="rounded-lg p-2 text-muted hover:bg-white/10 hover:text-text" title="Make a video" aria-label={`Video: ${m.title}`} onClick={() => onClip(m)}><VideoIcon /></button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
