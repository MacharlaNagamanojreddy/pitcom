import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { script, voices, type Line } from "../lib/commentary";
import type { Moment, SessionData } from "../lib/types";

const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* fine */ } } };
const readingMs = (s: string) => Math.max(2400, s.split(" ").length * 340);

/** Calls the race as it plays, out loud and in subtitles. */
export function useCommentary({ data, slug, moments, t, playing, speed, ai, on }: { data: SessionData; slug: string; moments: Moment[] | null; t: number; playing: boolean; speed: number; ai: boolean; on: boolean }) {
  const base = useMemo(() => (on && moments ? script(data, moments) : []), [data, moments, on]);
  const [lines, setLines] = useState<Line[]>([]);
  const [now, setNow] = useState<Line | null>(null);
  const [list, setList] = useState<SpeechSynthesisVoice[]>([]);
  const [voice, setVoiceName] = useState(() => store.get("pitcom.voice") ?? "");
  const st = useRef({ last: t, cur: null as Line | null, next: null as Line | null, timer: 0, speed, voice, t });
  Object.assign(st.current, { speed, voice, t });

  useEffect(() => {
    const load = () => setList(voices());
    load();
    if (typeof speechSynthesis === "undefined") return;
    speechSynthesis.addEventListener?.("voiceschanged", load);
    const again = setTimeout(load, 800);
    return () => { speechSynthesis.removeEventListener?.("voiceschanged", load); clearTimeout(again); };
  }, []);

  // Claude rewrites the lines when it's connected; the plain ones work until then.
  useEffect(() => {
    setLines(base);
    if (!ai || !base.length) return;
    let live = true;
    api.commentary(slug, base.map((l) => l.text)).then((r) => { if (live && r.lines.length === base.length) setLines(base.map((l, i) => ({ ...l, text: r.lines[i] || l.text }))); }).catch(() => {});
    return () => { live = false; };
  }, [base, ai, slug]);

  const hush = useRef(() => {});
  const speak = useRef((_: Line) => {});
  hush.current = () => {
    clearTimeout(st.current.timer);
    st.current.cur = st.current.next = null;
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    setNow(null);
  };
  speak.current = (l: Line) => {
    const s = st.current;
    clearTimeout(s.timer);
    s.cur = l;
    setNow(l);
    const done = () => {
      if (s.cur !== l) return;
      clearTimeout(s.timer);
      s.cur = null;
      const n = s.next;
      s.next = null;
      if (n && s.t - n.t < 7 * s.speed) speak.current(n); else setNow(null);
    };
    const v = s.voice === "off" ? undefined : list.find((x) => x.name === s.voice) ?? list[0];
    if (s.voice !== "off" && typeof speechSynthesis !== "undefined") {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(l.text.replace(/\bP(\d+)\b/g, "position $1"));
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-GB";
      u.rate = [1.02, 1.06, 1.14, 1.2][l.hype];
      u.pitch = [1, 1.02, 1.1, 1.22][l.hype];
      u.onend = done; u.onerror = done;
      speechSynthesis.speak(u);
      s.timer = window.setTimeout(done, readingMs(l.text) * 1.6 + 2500);      // in case the voice never reports back
    } else s.timer = window.setTimeout(done, readingMs(l.text));
  };

  useEffect(() => {
    const s = st.current, from = s.last;
    s.last = t;
    if (!on || !lines.length) return;
    if (t < from || t - from > Math.max(2.5, speed * 1.2)) { hush.current(); return; }       // jumped
    if (!playing) return;
    const fresh = lines.filter((l) => l.t > from && l.t <= t);
    if (!fresh.length) return;
    const l = fresh.reduce((a, b) => (b.hype >= a.hype ? b : a));
    if (speed >= 16 && l.hype < 2) return;
    if (!s.cur) speak.current(l);
    else if (l.hype > s.cur.hype) { s.next = null; speak.current(l); }
    else if (l.hype >= 1 && (!s.next || l.hype >= s.next.hype)) s.next = l;
  }, [t, on, lines, playing, speed]);

  useEffect(() => { if (!on || !playing) hush.current(); }, [on, playing]);
  useEffect(() => () => hush.current(), []);

  const setVoice = (v: string) => { store.set("pitcom.voice", v); setVoiceName(v); hush.current(); };
  return { now, list, voice: voice || list[0]?.name || "", setVoice };
}

export function Subtitle({ line, lift }: { line: Line | null; lift: boolean }) {
  if (!line) return null;
  return (
    <div className={cn("pointer-events-none absolute inset-x-0 z-10 flex justify-center px-6", lift ? "bottom-20" : "bottom-5")} aria-live="polite">
      <div key={line.text} className={cn("max-w-[640px] animate-[fade-up_.2s_ease-out] rounded-2xl bg-black/75 px-6 py-3 text-center leading-snug backdrop-blur-md", line.hype >= 3 ? "text-[21px] font-bold" : "text-[17px] font-medium")}>{line.text}</div>
    </div>
  );
}
