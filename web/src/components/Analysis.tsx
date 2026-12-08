import { useMemo, useState } from "react";
import { fmtLap, tyre } from "../lib/replay";
import type { Lap, SessionData } from "../lib/types";
import { cn } from "../lib/cn";
import { Dot, PickChip, TABLE, TyreDot } from "./ui";
import Tyre, { StintBar } from "./Tyre";
import LineChart, { type Series } from "./LineChart";

function order(d: SessionData) {
  return Object.keys(d.drivers).sort((a, b) => {
    const ra = d.drivers[a].result ?? 99, rb = d.drivers[b].result ?? 99;
    return ra - rb || a.localeCompare(b);
  });
}

interface Stint { compound: string | null; from: number; to: number; laps: number; newTyre: boolean }

function stints(laps: Lap[]): Stint[] {
  const out: Stint[] = [];
  laps.forEach((l, i) => {
    const last = out[out.length - 1];
    const prev = laps[i - 1];
    if (!last || l.stint !== prev?.stint || l.compound !== last.compound) {
      out.push({ compound: l.compound, from: l.lap, to: l.lap, laps: 1, newTyre: (l.tyre_life ?? 1) <= 2 });
    } else {
      last.to = l.lap;
      last.laps++;
    }
  });
  return out;
}

export default function Analysis({ data }: { data: SessionData }) {
  const codes = useMemo(() => order(data), [data]);
  const [picked, setPicked] = useState<string[]>(() => codes.slice(0, 4));
  const [clean, setClean] = useState(true);
  const race = data.meta.race;
  const total = Math.max(data.meta.total_laps || 0, ...codes.map((c) => data.laps[c]?.length ? data.laps[c][data.laps[c].length - 1].lap : 0));

  const toggle = (c: string) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));

  const lapSeries: Series[] = useMemo(() => {
    const best = Math.min(...codes.flatMap((c) => (data.laps[c] ?? []).map((l) => l.time_ms ?? Infinity)));
    return picked.map((c) => {
      const laps = data.laps[c] ?? [];
      return {
        name: c,
        color: data.drivers[c].color,
        xs: laps.map((l) => l.lap),
        ys: laps.map((l) => {
          if (l.time_ms == null) return null;
          if (clean && ((race && l.lap === 1) || l.pit_in || l.pit_out || l.track_status.replace(/1/g, "") !== "" || l.time_ms > best * 1.08)) return null;
          return l.time_ms / 1000;
        }),
      };
    });
  }, [picked, clean, data, codes, race]);

  const posSeries: Series[] = useMemo(() => codes.map((c) => {
    const d = data.drivers[c];
    const laps = (data.laps[c] ?? []).filter((l) => l.pos != null);
    const xs = [0, ...laps.map((l) => l.lap)], ys = [d.grid || null, ...laps.map((l) => l.pos)];
    return { name: c, color: d.color, xs, ys, dim: picked.length > 0 && !picked.includes(c), width: picked.includes(c) ? 2.6 : 1.6 };
  }), [codes, data, picked]);

  const bestLaps = useMemo(() => codes.map((c) => {
    const laps = (data.laps[c] ?? []).filter((l) => l.time_ms);
    const b = laps.reduce<Lap | null>((m, l) => (!m || (l.time_ms! < m.time_ms!) ? l : m), null);
    const s1 = Math.min(...laps.map((l) => l.s1_ms ?? Infinity));
    const s2 = Math.min(...laps.map((l) => l.s2_ms ?? Infinity));
    const s3 = Math.min(...laps.map((l) => l.s3_ms ?? Infinity));
    return { c, best: b, ideal: isFinite(s1 + s2 + s3) ? s1 + s2 + s3 : null, s1, s2, s3, n: laps.length };
  }).filter((r) => r.best).sort((a, b) => a.best!.time_ms! - b.best!.time_ms!), [codes, data]);
  const overall = bestLaps[0]?.best?.time_ms ?? 0;
  const sBest = [Math.min(...bestLaps.map((r) => r.s1)), Math.min(...bestLaps.map((r) => r.s2)), Math.min(...bestLaps.map((r) => r.s3))];

  return (
    <div className="mx-auto w-full max-w-[1500px] p-4">
      <div className="mb-3.5 flex flex-wrap gap-1.5">
        {codes.map((c) => (
          <PickChip key={c} on={picked.includes(c)} color={data.drivers[c].color} onClick={() => toggle(c)}>{c}</PickChip>
        ))}
        <button className="chip text-muted" onClick={() => setPicked([])}>Clear</button>
      </div>

      <div className="mb-3.5 grid gap-3.5 lg:grid-cols-2">
        <section className="panel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="section-title">Lap times</h3>
            <label className="mb-3 inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} /> Hide pit, flag and slow laps</label>
          </div>
          {picked.length ? (
            <LineChart series={lapSeries} height={280} yFmt={(v) => fmtLap(v * 1000)} xFmt={(v) => `L${Math.round(v)}`} />
          ) : <p className="text-muted">Pick drivers above to compare their lap times.</p>}
        </section>

        {race ? (
          <section className="panel">
            <h3 className="section-title">Positions</h3>
            <LineChart series={posSeries} height={280} invertY yMin={1} yMax={codes.length} yFmt={(v) => `P${Math.round(v)}`} xFmt={(v) => (v < 0.5 ? "Grid" : `L${Math.round(v)}`)} step />
          </section>
        ) : (
          <section className="panel">
            <h3 className="section-title">Best laps</h3>
            <table className={TABLE}>
              <thead><tr><th>#</th><th>Driver</th><th className="text-right!">Best</th><th className="text-right!">Gap</th><th className="text-right!">S1</th><th className="text-right!">S2</th><th className="text-right!">S3</th><th className="text-right!">Ideal</th><th className="text-right!">Laps</th></tr></thead>
              <tbody>
                {bestLaps.map((r, i) => (
                  <tr key={r.c}>
                    <td>{i + 1}</td>
                    <td className="font-semibold"><Dot color={data.drivers[r.c].color} className="mr-1.5" />{r.c} <TyreDot color={tyre(r.best!.compound).color} /></td>
                    <td className="num text-right">{fmtLap(r.best!.time_ms)}</td>
                    <td className="num text-right text-dim">{i ? `+${((r.best!.time_ms! - overall) / 1000).toFixed(3)}` : ""}</td>
                    {[r.s1, r.s2, r.s3].map((s, k) => (
                      <td key={k} className={cn("num text-right", s === sBest[k] && "font-bold text-purple")}>{isFinite(s) ? (s / 1000).toFixed(3) : "–"}</td>
                    ))}
                    <td className="num text-right text-dim">{fmtLap(r.ideal)}</td>
                    <td className="text-right">{r.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>

      <section className="panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="section-title mb-0">Tyre strategy</h3>
          <div className="flex flex-wrap gap-4 text-xs text-muted">
            {["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET"].filter((c) => codes.some((d) => data.laps[d]?.some((l) => l.compound === c))).map((c) => <span key={c} className="inline-flex items-center gap-1.5"><Tyre c={c} size={20} />{c.toLowerCase()}</span>)}
            <span className="inline-flex items-center gap-1.5"><Tyre c="MEDIUM" size={20} label={false} used />broken ring: used set</span>
          </div>
        </div>
        <div className="relative pb-5">
          {codes.map((c) => {
            const d = data.drivers[c];
            const st = stints(data.laps[c] ?? []);
            return (
              <div key={c} className={cn("grid h-[32px] cursor-pointer grid-cols-[26px_64px_1fr] items-center gap-2 transition-opacity hover:opacity-100", picked.length > 0 && !picked.includes(c) && "opacity-50")} onClick={() => toggle(c)}>
                <span className="text-right text-[11px] text-dim">{race ? (d.classified || "") : ""}</span>
                <span className="text-xs font-bold"><Dot color={d.color} className="mr-1.5" />{c}</span>
                <StintBar height={26} total={total} stints={st.map((s) => ({ c: s.compound, from: s.from - 1, to: s.from - 1 + s.laps, used: !s.newTyre, title: `${(s.compound ?? "?").toLowerCase()}, laps ${s.from}–${s.to}, ${s.newTyre ? "new" : "used"} set` }))} />
              </div>
            );
          })}
          <div className="absolute right-0 bottom-0 left-[106px] h-4">
            {Array.from({ length: 6 }, (_, k) => Math.round((total * k) / 5)).map((l) => (
              <span key={l} className="absolute -translate-x-1/2 text-[10px] text-dim" style={{ left: `${(l / total) * 100}%` }}>{l}</span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
