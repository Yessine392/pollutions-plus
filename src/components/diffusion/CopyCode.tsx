"use client";

import { useState } from "react";

/** Bloc de code avec un bouton de copie. */
export function CopyCode({ code, label = "Copier" }: { code: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="relative">
      <pre tabIndex={0} className="overflow-x-auto rounded-2xl bg-black/40 p-4 pt-11 font-mono text-xs leading-relaxed text-white/85 ring-1 ring-white/10">
        <code>{code}</code>
      </pre>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard?.writeText(code);
          setOk(true);
          setTimeout(() => setOk(false), 1800);
        }}
        className="absolute right-2 top-2 rounded-full bg-white/10 px-3 py-1 text-xs text-white/85 ring-1 ring-white/15 hover:bg-white/20"
        aria-live="polite"
      >
        {ok ? "Copié ✓" : label}
      </button>
    </div>
  );
}
