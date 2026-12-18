"use client";

import Link from "next/link";
import { useState } from "react";
import { MAX_LIEUX, retirer, suivre, useLieux } from "@/lib/lieux";

/** « Suivre cette commune » : l'ajoute à Mes lieux (gardé dans ce navigateur, sans compte). */
export function FollowButton({ code, nom, size = "md" }: { code: string; nom: string; size?: "sm" | "md" }) {
  const lieux = useLieux();
  const [plein, setPlein] = useState(false);
  const on = lieux.some((l) => l.code === code);
  const base =
    size === "sm"
      ? "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs"
      : "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm";
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={on}
        onClick={() => {
          if (on) retirer(code);
          else setPlein(!suivre({ code, nom }));
        }}
        className={`${base} font-medium ring-1 transition ${
          on ? "bg-amber-300/15 text-amber-200 ring-amber-300/40 hover:bg-amber-300/25" : "bg-white/10 text-white/85 ring-white/10 hover:bg-white/15"
        }`}
      >
        <svg viewBox="0 0 24 24" className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" strokeLinejoin="round" />
        </svg>
        {on ? "Commune suivie" : "Suivre cette commune"}
      </button>
      {on && size === "md" && (
        <Link href="/mes-lieux" className="text-xs text-white/55 underline decoration-white/25 hover:text-white">
          Mes lieux et alertes
        </Link>
      )}
      {plein && (
        <span role="status" className="text-xs text-rose-300">
          {MAX_LIEUX} lieux au plus : retirez-en un dans Mes lieux.
        </span>
      )}
    </span>
  );
}
