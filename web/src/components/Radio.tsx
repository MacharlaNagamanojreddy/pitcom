import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { calls, type Call } from "../lib/radio";
import { driverPic } from "../lib/teams";
import type { SessionData } from "../lib/types";
import { Avatar } from "./Pic";

/** The calls for one driver, put into Claude's words when it's connected. */
export function useCalls(data: SessionData, slug: string, code: string, ai: boolean): Call[] {
  const plain = useMemo(() => calls(data, code), [data, code]);
  const [better, setBetter] = useState<{ from: Call[]; list: Call[] } | null>(null);
  useEffect(() => {
    if (!ai || !plain.length) return;
    let live = true;
    api.radioLines(slug, code, plain.map((c) => c.text))
      .then((r) => { if (live && r.lines.length === plain.length) setBetter({ from: plain, list: plain.map((c, i) => ({ ...c, text: r.lines[i] })) }); })
      .catch(() => { /* the plain ones are fine */ });
    return () => { live = false; };
  }, [ai, slug, code, plain]);
  return better?.from === plain ? better.list : plain;
}

const canSpeak = typeof speechSynthesis !== "undefined";
const BARS = [5, 9, 14, 8, 18, 12, 22, 10, 16, 24, 13, 19, 8, 15, 21, 11, 17, 7, 12, 6];

/** Team radio: a call pops up while you watch, and can be read out loud. */
export default function Radio({ data, list, code, setCode, t, playing }: {
  data: SessionData; list: Call[]; code: string; setCode: (c: string) => void; t: number; playing: boolean;
}) {
  const [msg, setMsg] = useState<(Call & { n: number }) | null>(null);
  const [voice, setVoice] = useState(false);
  const last = useRef(t), shown = useRef(0), n = useRef(0);

  useEffect(() => { setMsg(null); if (canSpeak) speechSynthesis.cancel(); }, [code]);
  useEffect(() => {
    const from = last.current;
    last.current = t;
    if (t < from || t - from > 15) { setMsg(null); if (canSpeak) speechSynthesis.cancel(); return; }   // jumped
    if (!playing) return;
    const fresh = list.filter((c) => c.t > from && c.t <= t).pop(), ms = performance.now();
    if (!fresh || (ms - shown.current < 3500 && fresh.p < 3)) return;
    shown.current = ms;
    setMsg({ ...fresh, n: ++n.current });
    if (voice && canSpeak) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(fresh.text.replace(/\bP(\d+)/g, "P $1").replace(/VSC/g, "V S C"));
      u.lang = "en-GB"; u.rate = 1.08;
      speechSynthesis.speak(u);
    }
  }, [t, playing, list, voice]);
  useEffect(() => { if (msg) { const h = setTimeout(() => setMsg(null), 6500); return () => clearTimeout(h); } }, [msg]);
  useEffect(() => { if ((!playing || !voice) && canSpeak) speechSynthesis.cancel(); }, [playing, voice]);
  useEffect(() => () => { if (canSpeak) speechSynthesis.cancel(); }, []);

  const d = data.drivers[code];
  if (!d) return null;
  return (
    <div className="pointer-events-none absolute right-4 bottom-4 z-20 w-[330px] max-w-[calc(100%-32px)]">
      {msg && (
        <div key={msg.n} role="status" className="radio-in mb-2 overflow-hidden rounded-xl bg-[#0d0d12]/95 shadow-2xl ring-1 ring-white/10">
          <div className="flex items-center gap-3 px-3.5 py-2" style={{ background: `linear-gradient(90deg, ${d.color}, color-mix(in srgb, ${d.color} 35%, #0d0d12))` }}>
            <div className="min-w-0 flex-1 [text-shadow:0_1px_3px_rgba(0,0,0,.6)]">
              <div className="truncate font-display text-lg leading-tight font-bold text-white uppercase">{d.last}</div>
              <div className="text-[11px] font-semibold text-white/90">AI engineer radio</div>
            </div>
            <div className="flex h-7 items-center gap-[2px]" aria-hidden>{BARS.map((h, i) => <i key={i} className="radio-bar w-[3px] rounded-full bg-white" style={{ height: h, animationDelay: `${(i * 137) % 600}ms` }} />)}</div>
            {driverPic(d.first, d.last, d.team, data.meta.year) && <Avatar first={d.first} last={d.last} team={d.team} year={data.meta.year} label={code} size={40} />}
          </div>
          <div className="px-3.5 py-3 text-[15px] leading-snug font-medium">{msg.text}</div>
        </div>
      )}
      <div className="pointer-events-auto ml-auto flex w-fit items-center gap-1 rounded-full bg-black/65 py-1 pr-1 pl-3.5 text-[13px] ring-1 ring-white/10 backdrop-blur-xl">
        <i className="h-3.5 w-1 rounded-full" style={{ background: d.color }} />
        <select aria-label="Whose radio to listen to" className="max-w-[150px] bg-transparent px-1 py-1 font-semibold outline-none" value={code} onChange={(e) => setCode(e.target.value)}>
          {Object.keys(data.drivers).sort((a, b) => data.drivers[a].last.localeCompare(data.drivers[b].last)).map((c) => <option key={c} value={c}>{data.drivers[c].last}'s radio</option>)}
        </select>
        {canSpeak && <button aria-pressed={voice} className={cn("rounded-full px-3 py-1 font-semibold transition-colors", voice ? "bg-white text-black" : "text-white/70 hover:bg-white/10")} onClick={() => setVoice(!voice)}>{voice ? "Voice on" : "Voice off"}</button>}
      </div>
    </div>
  );
}
