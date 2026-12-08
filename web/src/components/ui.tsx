import type { ReactNode } from "react";

export function Notice({ children }: { children: ReactNode }) {
  return <div className="my-2.5 rounded-lg border border-amber-700/50 bg-amber-950/40 px-3 py-2.5 text-[13px] text-amber-200">{children}</div>;
}

export function Loading({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-center gap-3 px-5 py-16 text-muted"><span className="spinner size-6 border-[3px]" />{children}</div>;
}

export function Dot({ color, className = "" }: { color: string; className?: string }) {
  return <i className={`inline-block size-2 shrink-0 rounded-full align-middle ${className}`} style={{ background: color }} />;
}

export function TyreDot({ color }: { color: string }) {
  return <i className="inline-block size-2.5 rounded-full align-middle ring-2 ring-black/40" style={{ background: color }} />;
}

/** Driver/option chip that lights up in the driver's colour when selected. */
export function PickChip({ on, color, onClick, children }: { on: boolean; color?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="chip"
      style={on ? { borderColor: color ?? "var(--color-accent)", background: `color-mix(in srgb, ${color ?? "var(--color-accent)"} 22%, transparent)` } : undefined}
    >
      {children}
    </button>
  );
}

export const TABLE =
  "w-full border-collapse text-[13px] [&_th]:border-b [&_th]:border-line [&_th]:p-1.5 [&_th]:text-left [&_th]:text-[10px] [&_th]:font-bold [&_th]:tracking-wider [&_th]:text-dim [&_th]:uppercase [&_td]:border-b [&_td]:border-white/[0.04] [&_td]:px-1.5 [&_td]:py-1 [&_tr:hover_td]:bg-white/[0.02]";

export const STINT_TRACK = "relative rounded bg-bg2";
export const STINT =
  "absolute inset-y-0 flex items-center justify-center overflow-hidden rounded border-r-2 border-panel text-[10px] font-extrabold whitespace-nowrap text-[#111]";
/** Diagonal stripes for a stint that started on used tyres. */
export const USED_TYRE = "repeating-linear-gradient(45deg, #0000 0 4px, #00000030 4px 7px)";

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-3 text-[11px] text-muted">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-full" style={{ background: i.color }} />{i.label}</span>
      ))}
    </div>
  );
}
