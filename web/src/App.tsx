import { Component, useCallback, useEffect, useState, type ReactNode } from "react";
import Logo from "./components/Logo";
import Intro from "./components/Intro";
import HomeDash from "./components/HomeDash";
import Replays from "./components/Replays";
import Schedule from "./components/Schedule";
import Standings from "./components/Standings";
import SessionView from "./components/SessionView";
import Settings from "./components/Settings";
import { api } from "./lib/api";
import { cn } from "./lib/cn";

export interface AppStatus {
  ai: boolean;
  model: string | null;
  reason: string | null;
  offline: boolean;
  f1tv: boolean;
  version: string;
}

function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => { setHash(location.hash); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}

/** Once per launch, and never for people who ask their Mac for less motion. */
function wantsIntro() {
  try {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || sessionStorage.getItem("intro")) return false;
    sessionStorage.setItem("intro", "1");
  } catch { return false; }
  return true;
}
const showIntro = wantsIntro();
const LAUNCH = !location.hash;      // opened fresh: go straight to the featured race

/** The newest race on this Mac. */
async function featured(): Promise<string | null> {
  const races = (await api.library()).sessions.filter((s) => s.race).sort((a, b) => b.year - a.year || b.round - a.round);
  return races[0]?.slug ?? null;
}

export default function App() {
  const hash = useHash();
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [auto, setAuto] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [intro, setIntro] = useState(showIntro);
  const endIntro = useCallback(() => setIntro(false), []);
  const refresh = useCallback(() => { api.status().then(setStatus).catch(() => setStatus(null)); }, []);
  useEffect(refresh, [refresh]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "?") setHelp((h) => !h);
      else if (e.key === "Escape") setHelp(false);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const m = hash.match(/^#\/s\/([\w-]+)(?:\/(\w+))?/);
  const raw = hash.replace(/^#\/?/, "").split(/[/?]/)[0];
  const route = raw === "home" ? "" : raw === "" && LAUNCH && !hash ? "race" : raw;
  const page = m ? "session" : route === "" ? "home" : ["settings", "schedule", "standings", "replays", "race"].includes(route) ? route : "missing";
  useEffect(() => {
    if (page !== "race") return;
    featured().catch(() => null).then((slug) => { if (slug) { setAuto(slug); location.replace(`#/s/${slug}/replay`); } else location.replace("#/home"); });
  }, [page]);
  useEffect(() => {
    const names: Record<string, string> = { settings: "Settings", schedule: "Schedule", standings: "Standings", replays: "Replays", missing: "Not found" };
    if (page !== "session") document.title = names[page] ? `${names[page]} · Pitcom` : "Pitcom";
  }, [page]);

  return (
    <div className={cn("flex min-h-full flex-col", intro && "intro-hold")}>
      {intro && <Intro onDone={endIntro} />}
      <header className="sticky top-0 z-30 bg-bg/75 shadow-[0_1px_0_rgba(255,255,255,.06)] backdrop-blur-2xl">
        <div className="mx-auto flex max-w-[1520px] items-center gap-4 px-8 py-3">
          <a className="flex items-center gap-2 no-underline" href="#/race">
            <Logo size={30} />
            <span className="font-display text-xl font-bold tracking-tight">Pitcom</span>
          </a>
          <div className="flex flex-1 justify-center">
            <NavPills page={page} />
          </div>
          <AiStatus status={status} />
          <button onClick={() => setHelp(true)} className="hidden size-9 items-center justify-center rounded-full text-sm text-muted ring-1 ring-white/10 transition hover:bg-white/5 hover:text-text sm:flex" title="Keyboard shortcuts">?</button>
          <a href="#/settings" title="Settings" className={cn("flex size-9 items-center justify-center rounded-full ring-1 ring-white/10 transition hover:bg-white/5", page === "settings" ? "text-accent2" : "text-muted hover:text-text")}>
            <svg viewBox="0 0 24 24" className="size-[18px] transition-transform duration-500 hover:rotate-90" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
          </a>
        </div>
      </header>
      <ErrorBoundary resetKey={hash}>
        {page === "session" && m && <SessionView key={m[1]} slug={m[1]} tab={m[2] ?? "replay"} status={status} autoplay={auto === m[1] && !intro} />}
        {page === "settings" && <Settings onChange={refresh} />}
        {page === "home" && <HomeDash status={status} />}
        {page === "schedule" && <Schedule />}
        {page === "standings" && <Standings />}
        {page === "replays" && <Replays />}
        {page === "missing" && <NotFound />}
      </ErrorBoundary>
      {help && <ShortcutHelp onClose={() => setHelp(false)} />}
    </div>
  );
}

const NAV: [string, string][] = [["race", "Race"], ["home", "Home"], ["schedule", "Schedule"], ["replays", "Replays"], ["standings", "Standings"]];

function NavPills({ page }: { page: string }) {
  const idx = NAV.findIndex(([p]) => p === page || (page === "session" && p === "race"));
  return (
    <nav className="relative grid grid-cols-5 rounded-full bg-white/[0.04] p-1 ring-1 ring-white/10">
      {idx >= 0 && (
        <span className="absolute inset-y-1 rounded-full bg-white/10 ring-1 ring-white/10 transition-all duration-300 ease-out"
          style={{ left: `calc(${idx * 20}% + 4px)`, width: "calc(20% - 8px)" }} />
      )}
      {NAV.map(([p, l], i) => (
        <a key={p} href={`#/${p}`}
          className={cn("relative z-10 px-4 py-1.5 text-center text-[13px] font-semibold no-underline transition-colors sm:px-5", i === idx ? "text-text" : "text-muted hover:text-text")}>
          {l}
        </a>
      ))}
    </nav>
  );
}

function AiStatus({ status }: { status: AppStatus | null }) {
  if (!status) return null;
  if (status.ai) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted" title={status.model ?? ""}>
        <span className="size-1.5 rounded-full bg-good" /> AI engineer on
      </span>
    );
  }
  return (
    <a href="#/settings" className="text-xs text-muted no-underline hover:text-text">
      Connect AI engineer
    </a>
  );
}

export function ErrorPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-20">
      <div className="surface p-8">
        <h1 className="font-display text-2xl font-bold">{title}</h1>
        <div className="mt-2 text-sm text-muted">{children}</div>
        <a href="#/" className="mt-5 btn-solid">Back to home</a>
      </div>
    </main>
  );
}

function NotFound() {
  return <ErrorPage title="Page not found">That link doesn't lead anywhere in Pitcom.</ErrorPage>;
}

class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  componentDidCatch(error: Error) { console.error(error); }
  render() {
    if (this.state.error) {
      return (
        <ErrorPage title="Something went wrong">
          This screen hit an error and stopped. Your sessions are safe.
          <pre className="mt-3 overflow-auto bg-black p-2 font-mono text-xs text-dim">{this.state.error.message}</pre>
        </ErrorPage>
      );
    }
    return this.props.children;
  }
}

const KEYS: [string, string][] = [
  ["Space", "Play or pause"],
  ["← / →", "Back or forward 10 s"],
  ["Shift + ← / →", "Back or forward 1 min"],
  ["↑ / ↓", "Faster or slower"],
  ["Esc", "Clear the focused driver"],
  ["?", "Show or hide this list"],
];

function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 animate-[fade-up_.15s_ease-out]" onClick={onClose}>
      <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-panel ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>
        <div className="px-4 pt-4 font-display text-xl font-bold">Keyboard shortcuts</div>
        <div className="p-4">
          {KEYS.map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-line py-2 text-sm last:border-0">
              <span className="text-muted">{v}</span>
              <kbd className="rounded-sm border border-line2 bg-black px-2 font-mono text-xs">{k}</kbd>
            </div>
          ))}
          <button onClick={onClose} className="btn-solid mt-4 w-full justify-center">Close</button>
        </div>
      </div>
    </div>
  );
}
