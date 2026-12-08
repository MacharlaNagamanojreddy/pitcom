import { useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { driverPic, teamColor, teamPic, teamShort } from "../lib/teams";

const failed = new Set<string>();

/** A picture that fades in, or `fallback` when there isn't one (older seasons, or offline). */
interface PicProps { src: string | null; className?: string; style?: CSSProperties; fallback?: ReactNode; alt?: string }
export function Pic(p: PicProps) { return <PicFor key={p.src} {...p} />; }

function PicFor({ src, className, style, fallback = null, alt = "" }: PicProps) {
  const [bad, setBad] = useState(() => !src || failed.has(src));
  const [ready, setReady] = useState(false);
  if (bad || !src) return <>{fallback}</>;
  return (
    <img
      src={src} alt={alt} draggable={false} className={className}
      style={{ ...style, ...(ready ? {} : { opacity: 0 }) }}
      ref={(el) => { if (el?.complete && el.naturalWidth) setReady(true); }}   // already cached: no load event
      onLoad={() => setReady(true)}
      onError={() => { failed.add(src); setTimeout(() => failed.delete(src), 600e3); setBad(true); }}
    />
  );
}

const withHead = (s: string | null) => s && `${s}-head`;

/** Round head-and-shoulders portrait on the team's colour. */
export function Avatar({ first, last, team, year, label, size = 44, className }: { first: string; last: string; team: string; year: number; label: string; size?: number; className?: string }) {
  const color = teamColor(team);
  return (
    <div className={cn("relative shrink-0 overflow-hidden rounded-full", className)} style={{ width: size, height: size, background: `linear-gradient(160deg, color-mix(in srgb, ${color} 85%, #fff 0%), color-mix(in srgb, ${color} 35%, #0b0b0f))` }}>
      <Pic src={withHead(driverPic(first, last, team, year))} alt={`${first} ${last}`} className="absolute inset-0 size-full object-cover"
        fallback={<span className="flex size-full items-center justify-center font-display font-bold text-white" style={{ fontSize: size * (label.length > 2 ? 0.3 : 0.38) }}>{label}</span>} />
    </div>
  );
}

export function TeamLogo({ team, year, size = 24, className }: { team: string; year: number; size?: number; className?: string }) {
  return (
    <Pic src={teamPic(team, year, "logo")} alt={teamShort(team)} className={cn("shrink-0 object-contain", className)} style={{ width: size, height: size }}
      fallback={<span className={cn("inline-flex shrink-0 justify-center", className)} style={{ width: size }}><i className="block rounded-full" style={{ width: 4, height: size * 0.8, background: teamColor(team) }} /></span>} />
  );
}

/** Deep team-coloured backdrop used behind portraits and cars. */
export function teamBackdrop(color: string, angle = 150): CSSProperties {
  return { background: `linear-gradient(${angle}deg, color-mix(in srgb, ${color} 62%, #08080b) 0%, color-mix(in srgb, ${color} 26%, #0a0a0e) 48%, #0d0d12 100%)` };
}
