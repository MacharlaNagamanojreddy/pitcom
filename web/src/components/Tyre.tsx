import { tyre } from "../lib/replay";

/** A racing tyre seen side-on, with the compound's coloured band. */
export default function Tyre({ c, size = 22, label = true, used = false }: { c: string | null | undefined; size?: number; label?: boolean; used?: boolean }) {
  const t = tyre(c);
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className="shrink-0" role="img" aria-label={`${(c ?? "unknown").toLowerCase()} tyre`}>
      <circle cx="24" cy="24" r="23" fill="#1b1b20" stroke="#3a3a42" strokeWidth="1" />
      <circle cx="24" cy="24" r="18.5" fill="none" stroke={t.color} strokeWidth="4.5" strokeDasharray={used ? "8 4" : "49 9.1"} strokeDashoffset="-4.5" />
      <circle cx="24" cy="24" r="13" fill="#0c0c0f" />
      {label && <text x="24" y="24.5" textAnchor="middle" dominantBaseline="central" fill="#fff" fontSize="17" fontWeight="800" fontFamily="Inter, sans-serif">{t.short}</text>}
    </svg>
  );
}

/** One race's stints as a bar. */
export function StintBar({ stints, total, height = 34 }: { stints: { c: string | null; from: number; to: number; used?: boolean; title?: string }[]; total: number; height?: number }) {
  return (
    <div className="relative w-full overflow-hidden rounded-lg bg-white/[0.04]" style={{ height }}>
      {stints.map((s, i) => {
        const col = tyre(s.c).color, w = ((s.to - s.from) / total) * 100;
        return (
          <div key={i} title={s.title ?? `${(s.c ?? "?").toLowerCase()}, ${s.to - s.from} laps`} className="absolute inset-y-0 flex items-center gap-2 overflow-hidden border-r-2 border-[#121217] px-2"
            style={{ left: `${(s.from / total) * 100}%`, width: `${w}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${col} 34%, #15151a), color-mix(in srgb, ${col} 13%, #15151a))`, boxShadow: `inset 0 -3px 0 ${col}` }}>
            {w > 5 && <Tyre c={s.c} size={Math.min(22, height - 10)} used={s.used} />}
            {w > 8 && <span className="text-xs font-semibold whitespace-nowrap text-white">{s.to - s.from}{w > 15 ? " laps" : ""}</span>}
          </div>
        );
      })}
    </div>
  );
}
