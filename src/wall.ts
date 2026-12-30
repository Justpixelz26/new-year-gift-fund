import { useEffect, useState } from "react";
export type Note = { id: number; name: string; body: string; city: string; moment: number };
export type Wall = { on: boolean; total: number; messages: Note[] };
export function useWall(every = 15_000) {
  const [wall, setWall] = useState<Wall | null>(null);
  useEffect(() => {
    if (import.meta.env.VITE_PREVIEW === "1") return;
    let on = true, timer = 0;
    const load = async () => {
      try { const r = await fetch("/api/wall"); if (r.ok && on) setWall(await r.json()); } catch { /* keep the last good list */ }
      if (on) timer = window.setTimeout(load, document.hidden ? every * 5 : every);
    };
    load(); return () => { on = false; clearTimeout(timer); };
  }, [every]);
  return wall;
}
export const coinPage = (mint: string) => `https://pump.fun/coin/${mint}`;
