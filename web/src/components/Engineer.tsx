import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import type { RaceEvent, SessionData } from "../lib/types";

interface Msg { id: string; t: number; kind: string; who: string; text: string; lap?: number | null }

const RADIO_EVERY_MS = 9000;
const KIND_LABEL: Record<string, string> = {
  overtake: "OVERTAKE", pit: "PIT STOP", track_status: "FLAG", battle: "BATTLE", fastest_lap: "FASTEST LAP",
  retirement: "RETIREMENT", finish: "FINISH",
};

export default function Engineer({ data, slug, t, playing, focus, ai, hidden, voice }: {
  data: SessionData; slug: string; t: number; playing: boolean; focus: string | null; ai: boolean; hidden: boolean;
  voice: { on: boolean; setOn: (v: boolean) => void; list: SpeechSynthesisVoice[]; name: string; setName: (n: string) => void };
}) {
  const [persona, setPersona] = useState("engineer");
  const [radioOn, setRadioOn] = useState(true);
  const [chat, setChat] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [story, setStory] = useState<string | null>(null);
  const history = useRef<{ role: string; content: string }[]>([]);
  const queue = useRef<RaceEvent[]>([]);
  const lastEventT = useRef(t);
  const lastRadio = useRef(0);
  const radioBusy = useRef(false);

  const visibleEvents = useMemo(() => {
    const evs = data.events.filter((e) => e.t <= t && (e.priority >= 2 || (focus && e.drivers.includes(focus))));
    return evs.slice(-60);
  }, [data, t, focus]);

  // Queue fresh events for Claude's radio calls while playing.
  useEffect(() => {
    if (t < lastEventT.current || t - lastEventT.current > 120) {
      queue.current = [];          // seek: don't narrate the past
    } else if (playing) {
      for (const e of data.events) {
        if (e.t > lastEventT.current && e.t <= t && e.priority >= 2) {
          if (!focus || e.drivers.includes(focus) || e.priority >= 3) queue.current.push(e);
        }
      }
    }
    lastEventT.current = t;
    if (!ai || !radioOn || !playing || radioBusy.current || !queue.current.length) return;
    const now = performance.now();
    if (now - lastRadio.current < RADIO_EVERY_MS) return;
    lastRadio.current = now;
    radioBusy.current = true;
    const batch = queue.current.splice(0).sort((a, b) => b.priority - a.priority).slice(0, 6);
    api.radio(slug, { t, events: batch.map((e) => ({ text: e.text })), focus, persona })
      .then((r) => r.text && setChat((c) => [...c, { id: `r${now}`, t, kind: "radio", who: "RADIO", text: r.text!, lap: batch[0].lap }]))
      .catch(() => {})
      .finally(() => (radioBusy.current = false));
  }, [t, playing, ai, radioOn, data, slug, focus, persona]);

  const feed: Msg[] = useMemo(() => {
    const ev: Msg[] = visibleEvents.map((e) => ({
      id: `e${e.t}-${e.kind}-${e.text}`, t: e.t, kind: e.kind, who: KIND_LABEL[e.kind] ?? e.kind.toUpperCase(), text: e.text, lap: e.lap,
    }));
    return [...ev, ...chat.filter((m) => m.t <= t + 1)].sort((a, b) => a.t - b.t);
  }, [visibleEvents, chat, t]);

  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [feed[feed.length - 1]?.id, busy, hidden]);

  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setQ("");
    setBusy(true);
    const stamp = `${Date.now()}`;
    setChat((c) => [...c, { id: "q" + stamp, t, kind: "you", who: "YOU", text: question }]);
    try {
      const r = await api.ask(slug, { t, question, focus, persona, history: history.current });
      history.current = [...history.current, { role: "user", content: question }, { role: "assistant", content: r.answer }].slice(-8);
      setChat((c) => [...c, { id: "a" + stamp, t, kind: "answer", who: r.ai ? "PITCOM" : "PITCOM (DATA)", text: r.answer }]);
    } catch (err) {
      setChat((c) => [...c, { id: "a" + stamp, t, kind: "answer", who: "PITCOM", text: `Couldn't answer: ${err}` }]);
    }
    setBusy(false);
  }

  async function recap() {
    setStory("…");
    try {
      const r = await api.story(slug);
      setStory(r.story);
    } catch (err) {
      setStory(`Couldn't write the recap: ${err}`);
    }
  }

  const suggestions = data.meta.race
    ? ["Who should pit next?", focus ? `How is ${focus}'s race going?` : "Who has the best tyres?", "What's the biggest battle?"]
    : ["Who is fastest so far?", focus ? `How far off is ${focus}?` : "Who is on the softest tyres?"];

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", hidden && "hidden")}>
      <div className="flex items-center gap-2 border-b border-line px-2.5 py-2">
        <select className="field px-1.5 py-1 text-xs" value={persona} onChange={(e) => setPersona(e.target.value)} title="Who's talking">
          <option value="engineer">Race engineer</option>
          <option value="commentator">TV commentator</option>
          <option value="analyst">Strategy analyst</option>
        </select>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted" title={ai ? "Claude calls the action as you watch" : "Add a Claude API key in Settings to turn this on"}>
          <input type="checkbox" checked={radioOn && ai} disabled={!ai} onChange={(e) => setRadioOn(e.target.checked)} />
          Live radio
        </label>
        <button className="btn-ghost ml-auto py-1 text-xs" onClick={recap}>Recap</button>
      </div>
      <div className="flex items-center gap-2 border-b border-line px-2.5 py-2 text-xs text-muted">
        <label className="inline-flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={voice.on} onChange={(e) => voice.setOn(e.target.checked)} />Spoken commentary</label>
        {voice.on && (
          <select aria-label="Commentary voice" className="field ml-auto max-w-32 px-1.5 py-1 text-xs" value={voice.name} onChange={(e) => voice.setName(e.target.value)}>
            {voice.list.map((v) => <option key={v.name} value={v.name}>{v.name.replace(/\s*\(English.*?\)/, "")}</option>)}
            <option value="off">Subtitles only</option>
          </select>
        )}
      </div>
      {focus && <div className="bg-white/[0.03] px-3 py-1.5 text-xs text-muted">Working for <b style={{ color: data.drivers[focus].color }}>{focus}</b></div>}
      {story && (
        <div className="relative m-2.5 max-h-[45%] overflow-auto rounded-lg border border-line2 bg-panel2 px-3.5 py-3 text-[13px]">
          <button className="absolute top-1 right-2 text-lg text-muted hover:text-text" onClick={() => setStory(null)}>×</button>
          {story.split("\n").filter(Boolean).map((line, k) => (k === 0 ? <h3 key={k} className="mb-1.5 text-[15px] font-bold">{line}</h3> : <p key={k} className="my-1.5 text-[#d7d7e4]">{line}</p>))}
        </div>
      )}
      <div className="selectable flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2.5" ref={scroller}>
        {feed.length === 0 && <div className="p-4 text-muted">Press play and I'll call the session. Ask me anything below.</div>}
        {feed.map((m) => (
          <div key={m.id} className={cn("animate-msg-in rounded-lg border-l-[3px] px-2.5 py-1.5", KIND_STYLE[m.kind] ?? "border-line2 bg-bg2")}>
            <div className="mb-0.5 text-[10px] font-bold tracking-wider text-dim">{m.who}{m.lap ? ` · LAP ${m.lap}` : ""}</div>
            <div className="text-[13px] whitespace-pre-wrap">{m.text}</div>
          </div>
        ))}
        {busy && (
          <div className={cn("rounded-lg border-l-[3px] px-2.5 py-1.5", KIND_STYLE.answer)}>
            <div className="mb-0.5 text-[10px] font-bold tracking-wider text-dim">PITCOM</div>
            <div className="flex gap-1 py-1">{[0, 1, 2].map((k) => <i key={k} className="size-1.5 animate-blink rounded-full bg-muted" style={{ animationDelay: `${k * 0.15}s` }} />)}</div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 px-2.5 pt-1.5">
        {suggestions.map((s) => (
          <button key={s} className="rounded-full border border-line2 bg-bg2 px-2.5 py-0.5 text-[11px] text-muted transition hover:border-muted hover:text-text" onClick={() => ask(s)} disabled={busy}>{s}</button>
        ))}
      </div>
      <form className="flex gap-1.5 px-2.5 pt-2 pb-2.5" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <input className="field flex-1 py-2" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask Pitcom…" />
        <button className="rounded-lg bg-accent px-3.5 font-bold transition hover:bg-accent2 disabled:opacity-40" disabled={busy || !q.trim()}>Ask</button>
      </form>
    </div>
  );
}

const KIND_STYLE: Record<string, string> = {
  overtake: "border-good bg-bg2",
  pit: "border-indigo-400 bg-bg2",
  battle: "border-orange-400 bg-bg2",
  fastest_lap: "border-purple bg-bg2",
  retirement: "border-bad bg-bg2",
  track_status: "border-flag bg-bg2",
  finish: "border-white bg-bg2",
  radio: "border-accent bg-bg2",
  you: "ml-8 border-sky-400 bg-sky-950/50",
  answer: "mr-2.5 border-good bg-emerald-950/40",
};
