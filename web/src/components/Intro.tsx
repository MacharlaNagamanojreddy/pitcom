import Logo from "./Logo";
import { useEffect, useState } from "react";

const LENGTH_MS = 2300;

/** Opening animation, once per launch: start lights, lights out, then the Pitcom mark. Any key or click skips it. */
export default function Intro({ onDone }: { onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    let end = 0;
    const leave = () => { if (!end) { setLeaving(true); end = window.setTimeout(onDone, 380); } };
    const skip = (e: Event) => { e.preventDefault(); e.stopPropagation(); leave(); };
    const t = window.setTimeout(leave, LENGTH_MS);
    window.addEventListener("keydown", skip, true);
    window.addEventListener("click", skip, true);
    return () => { clearTimeout(t); clearTimeout(end); window.removeEventListener("keydown", skip, true); window.removeEventListener("click", skip, true); };
  }, [onDone]);
  return (
    <div className={`intro ${leaving ? "intro-out" : ""}`} aria-hidden>
      <div className="intro-lights">{[0, 1, 2, 3, 4].map((k) => <span key={k}><i style={{ animationDelay: `${0.12 + k * 0.17}s, 1.1s` }} /><i style={{ animationDelay: `${0.12 + k * 0.17}s, 1.1s` }} /></span>)}</div>
      <div className="intro-logo">
        <Logo size={104} />
        <span>Pitcom</span>
      </div>
      <div className="intro-sweep" />
    </div>
  );
}
