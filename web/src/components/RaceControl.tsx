import { useEffect, useRef } from "react";
import { fmtClock } from "../lib/replay";
import type { SessionData } from "../lib/types";

const FLAG_COLOURS: Record<string, string> = {
  GREEN: "#33d17a", CLEAR: "#33d17a", YELLOW: "#ffd21f", "DOUBLE YELLOW": "#ffd21f", RED: "#ff2442",
  BLUE: "#3d8bff", CHEQUERED: "#ffffff", "BLACK AND WHITE": "#bbbbbb",
};

export default function RaceControl({ data, t }: { data: SessionData; t: number }) {
  const msgs = data.race_control.filter((m) => m.t <= t).slice(-80);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [msgs[msgs.length - 1]?.t, msgs.length]);
  return (
    <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto p-2.5" ref={ref}>
      {msgs.length === 0 && <div className="p-4 text-muted">No messages from race control yet.</div>}
      {msgs.map((m) => {
        const colour = FLAG_COLOURS[m.flag] ?? (m.category === "SafetyCar" ? "#ff9d00" : "#55556e");
        return (
          <div key={`${m.t}-${m.message}`} className="animate-msg-in rounded-lg border-l-[3px] bg-bg2 px-2.5 py-1.5" style={{ borderColor: colour }}>
            <div className="mb-0.5 text-[10px] font-bold tracking-wider text-dim">{m.lap ? `LAP ${m.lap} · ` : ""}{fmtClock(m.t)} · {m.category.toUpperCase()}</div>
            <div className="text-[13px]">{m.message}</div>
          </div>
        );
      })}
    </div>
  );
}
