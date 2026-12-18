"use client";

import { useState } from "react";

/** Bouton « Essayer » : appelle la route d'exemple et affiche le début de la réponse. */
export function ApiTry({ url }: { url: string }) {
  const [state, setState] = useState<{ loading: boolean; text: string | null; ms?: number; status?: number }>({ loading: false, text: null });
  const run = async () => {
    setState({ loading: true, text: null });
    const t0 = performance.now();
    try {
      const r = await fetch(url);
      const j = await r.json();
      let text = JSON.stringify(j, null, 2);
      const lines = text.split("\n");
      if (lines.length > 60) text = `${lines.slice(0, 60).join("\n")}\n  … (${(lines.length - 60).toLocaleString("fr-FR")} lignes de plus)`;
      setState({ loading: false, text, ms: Math.round(performance.now() - t0), status: r.status });
    } catch {
      setState({ loading: false, text: "La requête a échoué.", status: 0 });
    }
  };
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={run}
          disabled={state.loading}
          className="rounded-full bg-teal-300 px-3.5 py-1 text-sm font-medium text-slate-950 hover:bg-teal-200 disabled:opacity-60"
        >
          {state.loading ? "Requête…" : "Essayer"}
        </button>
        <a href={url} target="_blank" rel="noreferrer" className="text-sm text-white/60 underline decoration-white/25 hover:text-white">
          Ouvrir la réponse
        </a>
        {state.status != null && state.status > 0 && (
          <span className="text-xs tabular-nums text-white/60" aria-live="polite">
            HTTP {state.status} · {state.ms} ms
          </span>
        )}
      </div>
      {state.text && (
        <pre tabIndex={0} className="mt-3 max-h-80 overflow-auto rounded-2xl bg-black/40 p-4 font-mono text-xs leading-relaxed text-teal-100/90 ring-1 ring-white/10">
          {state.text}
        </pre>
      )}
    </div>
  );
}
