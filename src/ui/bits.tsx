import { useState } from "react";
export function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="copy" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* the address stays selectable */ } }} aria-label={`Copy ${label.toLowerCase()} ${text}`}>
      <span className="k">{label}</span><code>{text}</code><span className="did" aria-live="polite">{done ? "Copied" : "Copy"}</span>
    </button>
  );
}

/** The coin's address in the top bar, always in full. */
export function TopCA({ mint }: { mint: string }) {
  const [done, setDone] = useState(false);
  return <button className="topca" onClick={async () => { try { await navigator.clipboard.writeText(mint); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* the address stays selectable */ } }} aria-label={`Copy contract address ${mint}`}><span>CA</span><code>{mint}</code><b aria-live="polite">{done ? "Copied" : "Copy"}</b></button>;
}
