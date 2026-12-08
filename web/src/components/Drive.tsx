import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { challenges, latAt, makeScene, progressAt, result, standings, type Challenge, type Scene } from "../lib/drive/ghosts";
import { placeCar, profile, progress, step, type Car, type Level } from "../lib/drive/physics";
import { Engine, gear } from "../lib/drive/sound";
import { at } from "../lib/drive/track";
import { View } from "../lib/drive/view";
import { flag } from "../lib/flags";
import { cardDrive, loadFonts } from "../lib/paint";
import type { LibraryItem, SessionData } from "../lib/types";
import { ShareCard, ShareIcon, type CardSpec } from "./Share";
import { teamBackdrop } from "./Pic";
import TrackSvg from "./TrackSvg";

const MINE = "#f4f4f6";

/* ------------------------------------------------------------------ choosing a race */

export default function Drive({ slug }: { slug: string | null }) {
  const [lib, setLib] = useState<LibraryItem[] | null>(null);
  const [data, setData] = useState<SessionData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState<{ ch: Challenge; level: Level; n: number } | null>(null);
  const [level, setLevel] = useState<Level>("easy");
  useEffect(() => { api.library().then((r) => setLib(r.sessions.filter((s) => s.race))).catch((e) => setErr(e.message)); }, []);
  useEffect(() => {
    setData(null); setErr(null); setPick(null);
    if (!slug) return;
    let live = true;
    api.session(slug).then((d) => live && setData(d)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [slug]);
  const list = useMemo(() => (data ? challenges(data) : []), [data]);

  if (pick && data) return <Game key={pick.n} data={data} ch={pick.ch} level={pick.level} onAgain={() => setPick({ ...pick, n: pick.n + 1 })} onQuit={() => setPick(null)} />;

  return (
    <main className="mx-auto w-full max-w-[1520px] px-8 pt-10 pb-16">
      <div className="reveal mb-8 max-w-2xl">
        <h1 className="page-title">{slug && data ? data.meta.event : "Drive the real race"}</h1>
        <p className="mt-3 text-[16px] text-white/65">{slug ? "Every other car drives exactly as it did on the day. You get one more." : "Pick a Grand Prix and join it. Every other car drives exactly as it did on the day."}</p>
      </div>
      {err && <div className="surface p-8 text-muted">{err}</div>}
      {!slug && (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {lib?.map((s, i) => (
            <a key={s.slug} href={`#/drive/${s.slug}`} className="reveal group relative block h-[290px] overflow-hidden rounded-[22px] no-underline ring-1 ring-white/10" style={{ ...teamBackdrop(s.podium?.[0]?.color ?? "#e10600", 130), animationDelay: `${i * 60}ms` }}>
              <div className="carbon absolute inset-0" />
              {s.track && <TrackSvg x={s.track.x} y={s.track.y} width={3} stroke="#fff" className="track-draw absolute top-2 right-6 size-[210px]" />}
              <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black to-transparent" />
              <div className="absolute inset-x-6 bottom-5"><div className="text-sm text-white/65">{flag(s.country)} {s.year}</div><div className="font-display text-3xl font-bold">{s.event}</div></div>
            </a>
          ))}
          {lib?.length === 0 && <div className="surface p-10 text-muted">Download a race from the schedule first.</div>}
        </div>
      )}
      {slug && !data && !err && <div className="p-10 text-muted"><span className="spinner mr-2" />Getting the cars ready…</div>}
      {slug && data && (
        <>
          <div className="reveal mb-6 grid max-w-3xl grid-cols-3 gap-3">
            {([["easy", "Easy", "It brakes for you"], ["normal", "Normal", "You brake, it helps you steer"], ["pro", "Expert", "No help at all"]] as const).map(([v, l, d]) => (
              <button key={v} aria-pressed={level === v} onClick={() => setLevel(v)} className={cn("rounded-2xl px-5 py-4 text-left transition-colors", level === v ? "bg-white text-black" : "bg-white/[0.06] hover:bg-white/[0.11]")}>
                <div className="font-display text-xl font-bold">{l}</div><div className={cn("text-sm", level === v ? "text-black/60" : "text-white/60")}>{d}</div>
              </button>
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
            {list.map((ch, i) => (
              <button key={ch.mode} onClick={() => setPick({ ch, level, n: 1 })} className="reveal group relative h-[300px] overflow-hidden rounded-[22px] text-left ring-1 ring-white/10" style={{ ...teamBackdrop(["#e10600", "#3671c6", "#ff8000"][i % 3], 140), animationDelay: `${i * 80}ms` }}>
                <div className="carbon absolute inset-0" />
                <TrackSvg x={data.track.x} y={data.track.y} width={2.4} stroke="rgba(255,255,255,.35)" className="absolute top-0 right-4 size-[200px]" />
                <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black via-black/70 to-transparent" />
                <div className="absolute inset-x-6 bottom-6">
                  <div className="font-display text-3xl font-bold">{ch.title}</div>
                  <p className="mt-1.5 text-[15px] text-white/75">{ch.line}</p>
                  <span className="btn-solid mt-4 group-hover:bg-white/85">Race</span>
                </div>
              </button>
            ))}
            {list.length === 0 && <div className="surface p-10 text-muted">This race doesn't have two clear laps to drive. Try another one.</div>}
          </div>
          <p className="mt-8 text-sm text-muted">Arrow keys or WASD to drive. C changes the view, M mutes, R restarts, Esc leaves.</p>
        </>
      )}
    </main>
  );
}

/* ------------------------------------------------------------------ the race */

interface Hud { pos: number; total: number; lap: number; laps: number; time: number; speed: number; gear: number; off: boolean; tow: boolean; tower: { code: string; gap: string; pos: number; me: boolean }[]; ahead: string | null }
type Phase = "lights" | "race" | "done";
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

function Game({ data, ch, level, onAgain, onQuit }: { data: SessionData; ch: Challenge; level: Level; onAgain: () => void; onQuit: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [lights, setLights] = useState(0);
  const [phase, setPhase] = useState<Phase>("lights");
  const [hud, setHud] = useState<Hud | null>(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [end, setEnd] = useState<{ order: { code: string; t: number }[]; time: number } | null>(null);
  const [card, setCard] = useState<CardSpec | null>(null);
  const live = useRef({ paused: false, muted: false, cam: 0, over: false });
  const snd = useRef<Engine | null>(null);
  live.current.paused = paused || !!card;

  useEffect(() => {            // let the loading message paint before the heavy work
    const t = setTimeout(() => { try { setScene(makeScene(data, ch)); } catch (e) { setFail((e as Error).message); } }, 60);
    return () => clearTimeout(t);
  }, [data, ch]);

  useEffect(() => { live.current.muted = muted; snd.current?.mute(muted); }, [muted]);
  useEffect(() => { snd.current?.pause(paused || !!card); }, [paused, card]);

  useEffect(() => {
    if (!scene || !cv.current) return;
    let cleanup = () => {};
    let raf = 0, stopped = false, view: View | null = null;
    const keys = new Set<string>();
    const USED = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD", "Space", "KeyC", "KeyM", "KeyR", "KeyP", "Escape"];
    const down = (e: KeyboardEvent) => {
      if (!USED.includes(e.code) || e.metaKey || e.ctrlKey || document.querySelector("[role=dialog]")) return;
      const onButton = (e.target as HTMLElement).tagName === "BUTTON";
      if (onButton && e.code === "Space") return;
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      keys.add(e.code);
      if (e.code === "Escape") { if (live.current.over) onQuit(); else setPaused((p) => !p); }
      else if (e.code === "KeyP") setPaused((p) => !p);
      else if (e.code === "KeyC") live.current.cam = (live.current.cam + 1) % 3;
      else if (e.code === "KeyM") setMuted((m) => !m);
      else if (e.code === "KeyR") onAgain();
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const blur = () => { keys.clear(); if (!live.current.over) setPaused(true); };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", blur);

    const sc = scene, T = sc.track, grip = sc.grip[level], ideal = profile(T, grip);
    const car: Car = placeCar(T, sc.at, sc.speed, sc.lat);
    const d = sc.data;
    if (location.search.includes("drivetest")) Object.assign(window, { __drive: { car, at: (x: number) => at(T, x) } });   // for automated tests

    (async () => {
      await loadFonts();
      if (stopped || !cv.current) return;
      try { view = new View(cv.current, T, sc.ghosts.map((g) => ({ code: g.code, color: d.drivers[g.code].color })), MINE); }
      catch { setFail("This Mac couldn't start 3D graphics."); return; }
      try { snd.current = new Engine(); snd.current.mute(live.current.muted); } catch { /* silent is fine */ }
      const el = cv.current, V = view;
      const fit = () => V.size(el.clientWidth, el.clientHeight);
      fit();
      const ro = new ResizeObserver(fit);
      ro.observe(el);

      let t = sc.start, prep = 0, going = false, done = 0, acc = 0, last = performance.now(), hudAt = 0, shownLights = 0, myEnd: number | null = null;
      const past: { p: number; t: number }[] = [];
      const placeGhosts = () => {
        const mineP = progress(T, car);
        for (const g of sc.ghosts) {
          const m = V.cars.get(g.code)!;
          const on = t < g.gone + 3;
          m.group.visible = on;
          if (!on) continue;
          const p = progressAt(g, t), q = at(T, p, latAt(g, t) * 0.75);
          V.put(m, q.x, q.y, q.h);
          const dist = Math.hypot(q.x - car.x, q.y - car.y);
          const op = going && dist < 14 ? Math.max(0.28, dist / 14) : 1;
          for (const mat of m.mats) mat.opacity = op;
          if (m.label) {
            m.label.visible = dist < 220 && dist > 6;
            const k = Math.max(1.1, Math.min(7, dist * 0.035));
            m.label.scale.set(k * 3.2, k, 1);
            m.label.position.y = 1.9 + k * 0.6;
          }
        }
        // Slipstream from any real car close in front.
        let tow = 0;
        for (const g of sc.ghosts) {
          if (t >= g.gone) continue;
          const gap = ((progressAt(g, t) - mineP) % T.length + T.length) % T.length;
          if (gap > 4 && gap < 55 && Math.abs(latAt(g, t) * 0.75 - car.lat) < 3) tow = Math.max(tow, 1 - gap / 60);
        }
        car.tow = tow;
      };

      const tick = (now: number) => {
        if (stopped) return;
        raf = requestAnimationFrame(tick);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (live.current.paused) { V.render(); return; }
        if (!going) {
          prep += dt;
          const n = Math.max(0, Math.min(5, Math.floor((prep - 0.6) / 0.7)));
          if (n !== shownLights) { shownLights = n; setLights(n); snd.current?.beep(false); }
          if (prep > 0.6 + 5 * 0.7 + 0.9) { going = true; setLights(0); setPhase("race"); snd.current?.beep(true); }
        } else {
          const inp = {
            throttle: keys.has("ArrowUp") || keys.has("KeyW") ? 1 : 0,
            brake: keys.has("ArrowDown") || keys.has("KeyS") || keys.has("Space") ? 1 : 0,
            steer: (keys.has("ArrowLeft") || keys.has("KeyA") ? 1 : 0) - (keys.has("ArrowRight") || keys.has("KeyD") ? 1 : 0),
          };
          if (done) { inp.throttle = 0; inp.brake = 0.15; inp.steer = 0; }
          acc += dt;
          while (acc >= 1 / 120) {
            step(car, inp, 1 / 120, T, grip, ideal, done ? "easy" : level);
            t += 1 / 120; acc -= 1 / 120;
            if (myEnd == null && progress(T, car) >= sc.goal) {
              myEnd = t; done = now;
              const order = result(sc, t);
              live.current.over = true;
              setTimeout(() => { if (!stopped) { setEnd({ order, time: order.find((o) => o.code === "YOU")!.t - sc.start }); setPhase("done"); } }, 1600);
            }
          }
          snd.current?.set(car.v, inp.throttle, car.off);
        }
        placeGhosts();
        const p = progress(T, car);
        V.put(V.me, car.x, car.y, car.h, -car.steer * Math.min(1, car.v / 40) * 0.025);
        V.me.lamp.visible = car.braking;
        V.drawGuide(car.s, car.v, ideal, level !== "pro" && !done);
        V.chase(car.x + (car.off && car.v > 8 ? (Math.random() - 0.5) * 0.12 : 0), car.y, car.h, car.v, dt, live.current.cam);
        V.render();

        if (now - hudAt > 90) {
          hudAt = now;
          const st = standings(sc, t, p, myEnd), k = st.findIndex((x) => x.code === "YOU");
          past.push({ p, t });
          if (past.length > 900) past.shift();
          const secs = (a: number, b: number) => `${(Math.abs(a - b) / Math.max(22, car.v)).toFixed(1)}`;
          const from = Math.max(0, Math.min(k - 3, st.length - 6));
          const ahead = k > 0 && myEnd == null && st[k - 1].p < sc.goal + 1 ? st[k - 1] : null;
          setHud({
            pos: k + 1, total: st.length, lap: Math.max(1, Math.min(sc.laps, Math.floor((p - (sc.goal - sc.laps * T.length)) / T.length) + 1)), laps: sc.laps, time: (myEnd ?? t) - sc.start,
            speed: Math.round(car.v * 3.6), gear: gear(car.v).n, off: car.off, tow: car.tow > 0.15, ahead: ahead ? `${d.drivers[ahead.code].last} +${secs(ahead.p, p)}` : null,
            tower: st.slice(from, from + 6).map((x, i) => ({ code: x.code, pos: from + i + 1, me: x.code === "YOU", gap: x.code === "YOU" || myEnd != null || x.p > sc.goal ? "" : `${x.p > p ? "−" : "+"}${secs(x.p, p)}` })),
          });
          drawMini(mini.current, sc, t, car);
        }
      };
      raf = requestAnimationFrame(tick);
      cleanup = () => ro.disconnect();
    })();
    return () => {
      stopped = true; cancelAnimationFrame(raf); cleanup(); view?.dispose(); snd.current?.close(); snd.current = null;
      window.removeEventListener("keydown", down, true); window.removeEventListener("keyup", up, true); window.removeEventListener("blur", blur);
    };
  }, [scene, level, onAgain, onQuit]);

  const closeCard = useCallback(() => setCard(null), []);
  const pos = end ? end.order.findIndex((o) => o.code === "YOU") + 1 : 0;
  const name = (c: string) => (c === "YOU" ? "You" : data.drivers[c].last);
  const verdict = end && scene ? says(end.order, pos, name) : null;

  return (
    <div className="fixed inset-0 z-40 bg-[#14161d]">
      <canvas ref={cv} className="block size-full" />
      {!scene && !fail && <div className="absolute inset-0 flex items-center justify-center text-lg text-white/70"><span className="spinner mr-3" />Building the circuit…</div>}
      {fail && <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 text-lg">{fail}<button className="btn-solid" onClick={onQuit}>Back</button></div>}

      {hud && phase !== "done" && (
        <div className="pointer-events-none absolute inset-0 select-none">
          <div className="absolute top-7 left-8 flex items-end gap-6 drop-shadow-[0_2px_8px_rgba(0,0,0,.7)]">
            <div className="font-display text-[92px] leading-[0.8] font-black">P{hud.pos}</div>
            <div className="pb-1"><div className="font-display text-2xl leading-tight font-bold">Lap {hud.lap} of {hud.laps}</div><div className="num text-lg text-white/80">{clock(Math.max(0, hud.time))}</div></div>
          </div>
          <div className="absolute top-40 left-8 w-[200px] overflow-hidden rounded-xl bg-black/55 backdrop-blur-md">
            {hud.tower.map((r) => (
              <div key={r.code} className={cn("flex items-center gap-2.5 px-3 py-1.5 font-display text-[17px] font-bold", r.me && "bg-white text-black")}>
                <span className={cn("w-6 text-center", !r.me && "text-white/60")}>{r.pos}</span>
                <i className="h-4 w-1 rounded-full" style={{ background: r.me ? "#e10600" : data.drivers[r.code].color }} />
                <span>{r.code}</span><span className="num ml-auto text-sm font-normal opacity-75">{r.gap}</span>
              </div>
            ))}
          </div>
          <canvas ref={mini} width={420} height={320} className="absolute top-6 right-8 h-[160px] w-[210px]" />
          <div className="absolute right-8 bottom-7 text-right drop-shadow-[0_2px_8px_rgba(0,0,0,.7)]">
            <div className="font-display text-[84px] leading-[0.85] font-black tabular-nums">{hud.speed}</div>
            <div className="text-white/75">km/h, gear {hud.gear}</div>
          </div>
          {hud.ahead && phase === "race" && <div className="absolute bottom-8 left-8 rounded-full bg-black/55 px-5 py-2.5 text-lg backdrop-blur-md"><span className="text-white/65">Next: </span><b>{hud.ahead}</b></div>}
          <div className="absolute inset-x-0 bottom-28 flex justify-center">
            {hud.off ? <span className="rounded-full bg-accent px-5 py-2 text-lg font-semibold">Off the track</span> : hud.tow && phase === "race" ? <span className="rounded-full bg-white/90 px-5 py-2 text-lg font-semibold text-black">Slipstream</span> : null}
          </div>
        </div>
      )}

      {phase === "lights" && scene && (
        <div className="pointer-events-none absolute inset-x-0 top-[16%] flex flex-col items-center gap-6">
          <div className="flex gap-3.5">{[1, 2, 3, 4, 5].map((k) => <span key={k} className="rounded-2xl bg-black/80 p-3"><i className="block size-14 rounded-full" style={{ background: lights >= k ? "radial-gradient(circle at 38% 34%, #ff5a4d, #e10600 55%, #8f0400)" : "#232329" }} /></span>)}</div>
          <div className="max-w-xl rounded-2xl bg-black/60 px-7 py-4 text-center text-lg backdrop-blur-md">{ch.line}<div className="mt-1.5 text-sm text-white/65">Hold the up arrow to go. Left and right to steer.{level !== "easy" && " Down to brake: watch for the line turning red."}</div></div>
        </div>
      )}

      {paused && phase !== "done" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/65">
          <div className="mb-3 font-display text-5xl font-bold">Paused</div>
          <button autoFocus className="btn-solid w-56 justify-center" onClick={() => setPaused(false)}>Carry on</button>
          <button className="btn-glass w-56 justify-center" onClick={onAgain}>Start again</button>
          <button className="btn-glass w-56 justify-center" onClick={onQuit}>Leave the race</button>
        </div>
      )}

      {phase === "done" && end && scene && verdict && (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-black/50 to-black/85 p-8">
          <div className="reveal grid w-full max-w-[1000px] grid-cols-[1.15fr_1fr] gap-10">
            <div className="flex flex-col justify-center">
              <div className="font-display text-[190px] leading-[0.8] font-black">P{pos}</div>
              <div className="mt-8 font-display text-4xl leading-tight font-bold">{verdict}</div>
              <div className="mt-2 text-lg text-white/65">You started {ordinal(scene.startPos)}. Your time was {clock(end.time)}.</div>
              <div className="mt-8 flex gap-3">
                <button autoFocus className="btn-solid" onClick={onAgain}>Race again</button>
                <button className="btn-glass gap-2" onClick={() => setCard({ name: `${data.meta.event} ${data.meta.year} I finished P${pos}`, draw: (g) => cardDrive(g, data, ch.title, pos, end.order, verdict) })}><ShareIcon />Share</button>
                <button className="btn-glass" onClick={onQuit}>Done</button>
              </div>
            </div>
            <div className="overflow-hidden rounded-2xl bg-black/60 backdrop-blur-md">
              {end.order.slice(Math.max(0, Math.min(pos - 6, end.order.length - 10)), Math.max(10, pos + 4)).slice(0, 10).map((o) => {
                const k = end.order.indexOf(o), me = o.code === "YOU";
                return (
                  <div key={o.code} className={cn("flex items-center gap-4 px-5 py-2.5 font-display text-xl font-bold", me && "bg-white text-black")}>
                    <span className={cn("w-7 text-center", !me && "text-white/55")}>{k + 1}</span><i className="h-5 w-1 rounded-full" style={{ background: me ? "#e10600" : data.drivers[o.code].color }} />
                    <span>{name(o.code)}</span><span className="num ml-auto text-base font-normal opacity-75">{k === 0 ? clock(o.t - scene.start) : `+${(o.t - end.order[0].t).toFixed(1)}`}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {phase !== "done" && <div className="absolute top-5 left-1/2 flex -translate-x-1/2 gap-2">
        <button tabIndex={-1} className="rounded-full bg-black/45 px-4 py-1.5 text-sm text-white/75 hover:text-white" onClick={() => setPaused(true)}>Pause</button>
        <button tabIndex={-1} className="rounded-full bg-black/45 px-4 py-1.5 text-sm text-white/75 hover:text-white" onClick={(e) => { setMuted((m) => !m); e.currentTarget.blur(); }}>{muted ? "Sound on" : "Mute"}</button>
      </div>}
      {card && <ShareCard card={card} onClose={closeCard} />}
    </div>
  );
}

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

function says(order: { code: string; t: number }[], pos: number, name: (c: string) => string) {
  const me = order[pos - 1], next = order[pos], front = order[pos - 2];
  if (pos === 1 && next) return `You beat ${name(next.code)} by ${(next.t - me.t).toFixed(1)}s`;
  if (pos <= 3 && next) return `On the podium, ${(next.t - me.t).toFixed(1)}s clear of ${name(next.code)}`;
  return front ? `${(me.t - front.t).toFixed(1)}s behind ${name(front.code)}` : "";
}

function drawMini(cv: HTMLCanvasElement | null, sc: Scene, t: number, car: Car) {
  const g = cv?.getContext("2d");
  if (!g || !cv) return;
  const T = sc.track;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < T.n; i += 4) { x0 = Math.min(x0, T.x[i]); x1 = Math.max(x1, T.x[i]); y0 = Math.min(y0, T.y[i]); y1 = Math.max(y1, T.y[i]); }
  const k = Math.min((cv.width - 50) / (x1 - x0), (cv.height - 50) / (y1 - y0)), ox = (cv.width - (x1 - x0) * k) / 2, oy = (cv.height - (y1 - y0) * k) / 2;
  const P = (x: number, y: number): [number, number] => [ox + (x - x0) * k, cv.height - oy - (y - y0) * k];
  g.clearRect(0, 0, cv.width, cv.height);
  g.beginPath();
  for (let i = 0; i <= T.n; i += 4) { const [u, v] = P(T.x[i % T.n], T.y[i % T.n]); if (i) g.lineTo(u, v); else g.moveTo(u, v); }
  g.closePath(); g.lineJoin = "round";
  g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 15; g.stroke(); g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 6; g.stroke();
  for (const q of sc.ghosts) {
    if (t >= q.gone) continue;
    const p = at(T, progressAt(q, t)), [u, v] = P(p.x, p.y);
    g.beginPath(); g.arc(u, v, 7, 0, 7); g.fillStyle = sc.data.drivers[q.code].color; g.fill(); g.lineWidth = 2; g.strokeStyle = "#000"; g.stroke();
  }
  const [u, v] = P(car.x, car.y);
  g.beginPath(); g.arc(u, v, 11, 0, 7); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 5; g.strokeStyle = "#e10600"; g.stroke();
}
