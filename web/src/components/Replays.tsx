import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { LibraryItem } from "../lib/types";
import { ReplayCard } from "./HomeDash";

export default function Replays() {
  const [lib, setLib] = useState<LibraryItem[] | null>(null);
  useEffect(() => { api.library().then((r) => setLib(r.sessions)).catch(() => setLib([])); }, []);
  return (
    <main className="mx-auto w-full max-w-[1520px] px-8 pt-10 pb-16">
      <div className="reveal mb-8 flex flex-wrap items-end justify-between gap-4">
        <h1 className="page-title">Replays</h1>
        <a href="#/schedule" className="btn-solid">Get another session</a>
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {!lib && [0, 1, 2].map((i) => <div key={i} className="h-[270px] animate-pulse rounded-[22px] bg-panel" />)}
        {lib?.map((s, i) => <ReplayCard key={s.slug} s={s} i={i} />)}
      </div>
      {lib && lib.length === 0 && (
        <div className="surface p-12 text-center">
          <div className="font-display text-2xl font-bold">No replays yet</div>
          <p className="mt-2 text-muted">Open the schedule and pick any finished session to download it.</p>
        </div>
      )}
    </main>
  );
}
