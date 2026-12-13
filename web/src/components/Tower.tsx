import { TeamLogo } from "./Pic";
import { cn } from "../lib/cn";
import Tyre from "./Tyre";
import { fmtGap, fmtLap, type CarState } from "../lib/replay";
import type { SessionData } from "../lib/types";

export default function Tower({ data, cars, focus, onPick, hot, flash }: {
  data: SessionData; cars: CarState[]; focus: string | null; onPick: (c: string) => void; hot: Set<string>; flash: Record<string, "up" | "down">;
}) {
  const race = data.meta.race;
  const fastest = cars.reduce<CarState | null>((m, c) => (c.best && (!m || !m.best || c.best < m.best) ? c : m), null);
  const cols = cn("grid items-center gap-1", race ? "grid-cols-[24px_minmax(0,1fr)_60px_50px_40px]" : "grid-cols-[24px_minmax(0,1fr)_62px_60px_40px]");
  return (
    <div className="overflow-auto rounded-2xl bg-[#111116]/80 ring-1 ring-white/[0.07] max-lg:max-h-[420px]">
      <div className={cn(cols, "sticky top-0 z-10 border-b border-line bg-panel px-2.5 py-2 text-[10px] font-bold tracking-widest text-dim")}>
        <span>POS</span><span>DRIVER</span><span className="text-right">{race ? "GAP" : "BEST"}</span>
        <span className="text-right">{race ? "INT" : "LAST"}</span><span>TYRE</span>
      </div>
      <div className="relative" style={{ height: cars.length * 30 }}>
        {cars.map((c) => {
          const d = data.drivers[c.code];
          const grid = race && d.grid ? d.grid - c.pos : 0;
          const focused = focus === c.code;
          return (
            <div
              key={c.code}
              className={cn(
                cols,
                "absolute inset-x-0 h-[30px] cursor-pointer border-l-[3px] px-2.5 text-[13px] transition-transform duration-200 ease-out hover:bg-white/[0.03]",
                focused ? "border-white bg-white/[0.08]" : hot.has(c.code) ? "border-[#ff9a3d] bg-[#ff9a3d]/[0.09]" : "border-transparent",
                flash[c.code] === "up" && "animate-[flash-up_1s_ease-out]",
                flash[c.code] === "down" && "animate-[flash-down_1s_ease-out]",
                c.out && "opacity-40",
              )}
              style={{ transform: `translateY(${(c.pos - 1) * 30}px)` }}
              onClick={() => onPick(c.code)}
              title={`${d.name} · ${d.team}`}
            >
              <span className={cn("flex h-5 items-center justify-center font-display font-bold", c.pos === 1 ? "bg-white text-black" : "text-text")}>{c.pos}</span>
              <span className="flex items-center gap-1.5 overflow-hidden font-bold whitespace-nowrap">
                <i className="inline-block h-4 w-1 shrink-0 rounded-sm" style={{ background: d.color }} />
                <TeamLogo team={d.team} year={data.meta.year} size={15} className="max-xl:hidden" />
                {c.code}
                {c.pit && !c.out && <em className="bg-white px-1 text-[9px] font-bold text-black not-italic">PIT</em>}
                {c.finished && <em className="size-2.5 shrink-0 bg-[conic-gradient(#fff_0_25%,#000_0_50%,#fff_0_75%,#000_0)] bg-[length:5px_5px] ring-1 ring-white/40" title="Finished" />}
                {race && fastest?.code === c.code && <em className="bg-[#7b2cbf] px-1 text-[9px] font-bold text-white not-italic">FL</em>}
                {race && !c.pit && !c.finished && !c.out && grid !== 0 && (
                  <em className={cn("text-[10px] font-bold not-italic max-xl:hidden", grid > 0 ? "text-good" : "text-bad")}>{grid > 0 ? "▲" : "▼"}{Math.abs(grid)}</em>
                )}
              </span>
              <span className="num text-right text-xs">{fmtGap(c, race)}</span>
              <span className={cn("num text-right text-xs", hot.has(c.code) && c.interval != null && c.interval < 1 ? "font-bold text-[#ff9a3d]" : "text-dim")}>
                {race ? (c.interval != null && c.interval >= 0 && c.pos > 1 && !c.out ? `+${c.interval.toFixed(1)}` : "") : fmtLap(c.last)}
              </span>
              <span className="flex items-center gap-1 text-[11px]">
                <Tyre c={c.compound} size={20} />
                <span className="text-dim">{c.tyreAge ?? ""}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
