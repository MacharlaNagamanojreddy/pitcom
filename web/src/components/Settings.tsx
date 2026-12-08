import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, type Settings as S } from "../lib/api";
import type { LibraryItem } from "../lib/types";
import { Loading, Notice } from "./ui";

export default function Settings({ onChange }: { onChange: () => void }) {
  const [s, setS] = useState<S | null>(null);
  const [lib, setLib] = useState<LibraryItem[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const refresh = () => {
    api.settings().then(setS).catch((e) => setErr(e.message));
    api.library().then((r) => setLib(r.sessions)).catch(() => {});
  };
  useEffect(refresh, []);

  if (err) return <div className="mx-auto max-w-3xl p-6"><Notice>{err}</Notice></div>;
  if (!s) return <Loading>Loading settings…</Loading>;

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-8">
      <h1 className="page-title mb-8">Settings</h1>
      <F1tvCard s={s} onDone={() => { refresh(); onChange(); }} />
      <AiCard s={s} onDone={() => { refresh(); onChange(); }} />
      <Card title="Downloaded sessions" sub={`${s.sessions} sessions · ${s.data_mb} MB, plus ${s.cache_mb} MB of raw timing data`}>
        {lib.length === 0 && <p className="text-sm text-muted">Nothing downloaded yet. Pick a session from the schedule.</p>}
        <div className="flex flex-col">
          {lib.map((x) => (
            <div key={x.slug} className="flex items-center justify-between border-b border-line py-2 text-sm last:border-0">
              <span><b>{x.event}</b> <span className="text-muted">· {x.year} · {x.kind}</span></span>
              <span className="flex items-center gap-3">
                <span className="num text-xs text-dim">{x.size_mb} MB</span>
                <RemoveButton onConfirm={() => api.deleteSession(x.slug).then(refresh)} />
              </span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-dim">Stored in <span className="font-mono">{s.data_dir}</span></p>
      </Card>
      <Card title="About Pitcom" sub={`Version ${s.version}`}>
        <p className="text-sm text-muted">
          Timing data comes from the official F1 live timing feed through the open-source FastF1 library. The race
          engineer is powered by Claude. Pitcom is an unofficial fan app and isn't associated with Formula 1 companies.
          F1, FORMULA ONE and related marks are trademarks of Formula One Licensing B.V.
        </p>
      </Card>
    </main>
  );
}

function Card({ title, sub, status, children }: { title: string; sub?: string; status?: ReactNode; children: ReactNode }) {
  return (
    <section className="surface mb-5">
      <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-4">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {sub && <div className="text-xs text-muted">{sub}</div>}
        </div>
        {status}
      </div>
      <div className="px-6 py-5">{children}</div>
    </section>
  );
}

function Badge({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${ok ? "text-good" : "text-muted"}`}>
      <span className={`size-1.5 rounded-full ${ok ? "bg-good" : "bg-dim"}`} />{children}
    </span>
  );
}

function F1tvCard({ s, onDone }: { s: S; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const signedIn = s.f1tv.signed_in;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api.f1tvLogin(email, pw);
      setPw("");
      onDone();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="F1 account" sub="Needed to download new sessions from F1 live timing" status={<Badge ok={signedIn}>{signedIn ? "Signed in" : "Not signed in"}</Badge>}>
      {signedIn ? (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted">
            You can download any session.{s.f1tv.expires_at ? ` Sign-in valid until ${new Date(s.f1tv.expires_at * 1000).toLocaleDateString()}.` : ""}
          </span>
          <button className="btn-ghost" onClick={() => api.f1tvLogout().then(onDone)}>Sign out</button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <p className="text-sm text-muted">Sign in with the F1 account that has your F1 TV subscription. Your password is only sent to Formula 1 and is never saved by Pitcom.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <input className="field" type="email" autoComplete="username" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <input className="field" type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} required />
          </div>
          {err && <Notice>{err}</Notice>}
          <div><button className="btn-solid disabled:opacity-50" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button></div>
        </form>
      )}
    </Card>
  );
}

function AiCard({ s, onDone }: { s: S; onDone: () => void }) {
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const on = s.ai.ai;

  const save = async (value: string | null) => {
    setBusy(true);
    setErr(null);
    try { await api.setApiKey(value); setKey(""); onDone(); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };

  return (
    <Card title="AI race engineer" sub="Live radio calls, answers and race recaps from Claude" status={<Badge ok={on}>{on ? `On · ${s.model}` : "Off"}</Badge>}>
      {s.api_key_hint ? (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted">Using your Claude API key ending <span className="font-mono text-text">{s.api_key_hint}</span>.</span>
          <button className="btn-ghost" disabled={busy} onClick={() => save(null)}>Remove key</button>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); save(key); }} className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            {on ? "Claude is connected through your computer's Claude sign-in. You can also paste an API key." :
              "Without a key, the engineer still answers from the timing data. Paste a Claude API key from the Claude Console to turn on the full engineer."}
          </p>
          <div className="flex gap-2">
            <input className="field flex-1 font-mono" type="password" placeholder="sk-ant-…" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
            <button className="rounded-full bg-white px-6 text-sm font-semibold text-black hover:bg-white/85 disabled:opacity-40" disabled={busy || key.trim().length < 10}>Save</button>
          </div>
          {err && <Notice>{err}</Notice>}
          <p className="text-xs text-dim">The key is stored only on this Mac, in Pitcom's settings file.</p>
        </form>
      )}
    </Card>
  );
}

function RemoveButton({ onConfirm }: { onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 3000);
    return () => clearTimeout(t);
  }, [sure]);
  return sure
    ? <button className="text-xs font-semibold text-bad" onClick={onConfirm}>Click again to remove</button>
    : <button className="text-xs text-muted hover:text-bad" onClick={() => setSure(true)}>Remove</button>;
}
