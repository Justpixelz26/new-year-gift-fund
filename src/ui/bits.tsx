import { useState } from "react";
export function Copy({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="copy" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* the address stays selectable */ } }} aria-label={`Copy ${label.toLowerCase()} ${text}`}>
      <span className="k">{label}</span><code>{text}</code><span className="did" aria-live="polite">{done ? "Copied" : "Copy"}</span>
    </button>
  );
}
