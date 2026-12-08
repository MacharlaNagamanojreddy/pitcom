import type { HomeData, Standings, GhostData, Job, LibraryItem, ModelAccuracy, Moment, RaceReport, SeasonEvent, SessionData, SimResult, Strategy, StrategyInfo, Telemetry } from "./types";

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  if (!r.ok) {
    let msg = r.statusText;
    try {
      const detail = (await r.json()).detail;
      if (typeof detail === "string") msg = detail;
      else if (Array.isArray(detail)) msg = detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(". ") || msg;
    } catch { /* not json */ }
    throw new Error(msg);
  }
  return r.json() as Promise<T>;
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export interface Settings {
  version: string;
  ai: { ai: boolean; model: string | null; reason: string | null };
  api_key_hint: string | null;
  model: string;
  f1tv: { needed: boolean; signed_in: boolean; expires_at?: number };
  data_dir: string;
  data_mb: number;
  cache_mb: number;
  sessions: number;
}

const raw = (body?: Blob): RequestInit => ({ method: "POST", headers: { "Content-Type": body?.type || "application/octet-stream", "X-Pitcom": "1" }, body });
const q = encodeURIComponent;

export const api = {
  commentary: (slug: string, lines: string[]) => req<{ lines: string[] }>(`/api/sessions/${slug}/commentary`, post({ lines })),
  report: (slug: string) => req<RaceReport>(`/api/sessions/${slug}/report`),
  accuracy: () => req<ModelAccuracy>("/api/model/accuracy"),
  moments: (slug: string) => req<{ moments: Moment[] }>(`/api/sessions/${slug}/moments`),
  savePng: (name: string, b: Blob) => req<{ path: string }>(`/api/share/png?name=${q(name)}`, raw(b)),
  copyPng: (b: Blob) => req<{ ok: boolean }>("/api/share/copy", raw(b)),
  reveal: (path: string) => req<{ ok: boolean }>(`/api/share/reveal?path=${q(path)}`, raw()),
  clipStart: (name: string, w: number, h: number, fps: number) => req<{ id: string }>(`/api/share/clip?name=${q(name)}&w=${w}&h=${h}&fps=${fps}`, raw()),
  clipFrame: (id: string, b: Blob) => req<{ ok: boolean }>(`/api/share/clip/${id}/frame`, raw(b)),
  clipFinish: (id: string) => req<{ path: string }>(`/api/share/clip/${id}/finish`, raw()),
  clipCancel: (id: string) => req<{ ok: boolean }>(`/api/share/clip/${id}/cancel`, raw()),
  settings: () => req<Settings>("/api/settings"),
  setApiKey: (api_key: string | null) => req<Settings>("/api/settings/ai", post({ api_key })),
  f1tvLogin: (email: string, password: string) => req<Settings["f1tv"]>("/api/f1tv/login", post({ email, password })),
  f1tvLogout: () => req<Settings["f1tv"]>("/api/f1tv/logout", { method: "POST" }),
  deleteSession: (slug: string) => req<{ ok: boolean }>(`/api/sessions/${slug}`, { method: "DELETE" }),
  status: () => req<{ ai: boolean; model: string | null; reason: string | null; offline: boolean; f1tv: boolean; version: string }>("/api/status"),
  library: () => req<{ sessions: LibraryItem[] }>("/api/library"),
  home: () => req<HomeData>("/api/home"),
  standings: (year: number) => req<Standings & { year: number }>(`/api/standings/${year}`),
  season: (year: number) => req<{ year: number; events: SeasonEvent[] }>(`/api/seasons/${year}`),
  prepare: (slug: string) => req<Job>(`/api/sessions/${slug}/prepare`, { method: "POST" }),
  job: (slug: string) => req<Job>(`/api/sessions/${slug}/job`),
  session: (slug: string) => req<SessionData>(`/api/sessions/${slug}`),
  telemetry: (slug: string, code: string, from: number, to: number) =>
    req<Telemetry>(`/api/sessions/${slug}/telemetry/${code}?t_from=${from}&t_to=${to}`),
  ghost: (slug: string, a: string, b: string, lapA?: string, lapB?: string) =>
    req<GhostData>(`/api/sessions/${slug}/ghost?a=${a}&b=${b}${lapA ? `&lap_a=${lapA}` : ""}${lapB ? `&lap_b=${lapB}` : ""}`),
  strategy: (slug: string, code: string) => req<StrategyInfo>(`/api/sessions/${slug}/strategy/${code}`),
  simulate: (slug: string, code: string, s: Strategy) => req<SimResult>(`/api/sessions/${slug}/strategy/${code}`, post(s)),
  ask: (slug: string, body: { t: number; question: string; focus: string | null; persona: string; history: { role: string; content: string }[] }) =>
    req<{ answer: string; ai: boolean; note?: string }>(`/api/sessions/${slug}/ask`, post(body)),
  radio: (slug: string, body: { t: number; events: { text: string }[]; focus: string | null; persona: string }) =>
    req<{ text: string | null }>(`/api/sessions/${slug}/radio`, post(body)),
  story: (slug: string) => req<{ story: string; ai: boolean; note?: string }>(`/api/sessions/${slug}/story`),
};
