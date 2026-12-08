import { useMemo } from "react";

/** A circuit outline as a flat SVG line. */
export default function TrackSvg({ x, y, className = "", stroke = "#d8d8e0", width = 3 }: {
  x: number[]; y: number[]; className?: string; stroke?: string; width?: number;
}) {
  const d = useMemo(() => {
    if (!x.length) return "";
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    x.forEach((v, k) => { minX = Math.min(minX, v); maxX = Math.max(maxX, v); minY = Math.min(minY, y[k]); maxY = Math.max(maxY, y[k]); });
    const s = 90 / Math.max(maxX - minX, maxY - minY || 1);
    const ox = 50 - ((maxX - minX) * s) / 2, oy = 50 - ((maxY - minY) * s) / 2;
    return x.map((v, k) => `${k ? "L" : "M"}${(ox + (v - minX) * s).toFixed(2)},${(100 - (oy + (y[k] - minY) * s)).toFixed(2)}`).join("") + "Z";
  }, [x, y]);
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <path d={d} pathLength={1} fill="none" stroke={stroke} strokeWidth={width * 0.6} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
