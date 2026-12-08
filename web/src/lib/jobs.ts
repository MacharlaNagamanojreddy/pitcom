import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Job } from "./types";

/** Download-and-process jobs for sessions, polled until they finish. Opens the session when ready. */
export function useJobs() {
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const timers = useRef<Record<string, number>>({});
  useEffect(() => () => Object.values(timers.current).forEach(clearInterval), []);
  const open = (slug: string) => { location.hash = `#/s/${slug}`; };
  async function prepare(slug: string) {
    const j = await api.prepare(slug).catch((e) => ({ slug, state: "error", message: String(e.message), error: null }) as Job);
    setJobs((s) => ({ ...s, [slug]: j }));
    if (j.state === "ready") return open(slug);
    if (j.state === "error") return;
    clearInterval(timers.current[slug]);
    timers.current[slug] = window.setInterval(async () => {
      const jj = await api.job(slug).catch(() => null);
      if (!jj) return;
      setJobs((s) => ({ ...s, [slug]: jj }));
      if (jj.state === "ready" || jj.state === "error") {
        clearInterval(timers.current[slug]);
        if (jj.state === "ready") open(slug);
      }
    }, 1500);
  }
  return { jobs, prepare, open };
}
