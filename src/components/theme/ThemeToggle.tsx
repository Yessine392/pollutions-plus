"use client";

import { useSyncExternalStore } from "react";
import { THEME_DEFAUT, choisirTheme, lireTheme, suivreTheme, type Theme } from "@/lib/theme";

const CHOIX: { t: Theme; label: string; icone: React.ReactNode }[] = [
  {
    t: "papier",
    label: "Mode clair",
    icone: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
      </>
    ),
  },
  { t: "sombre", label: "Mode foncé", icone: <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /> },
];

/** Soleil / lune : celui en cours est rempli. Au téléphone, faute de place, seul l'autre choix est montré. */
export default function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = useSyncExternalStore(suivreTheme, lireTheme, () => THEME_DEFAUT);
  return (
    <div className={`inline-flex shrink-0 rounded-full bg-white/10 p-0.5 ring-1 ring-white/10 max-sm:p-0 ${className}`} role="group" aria-label="Apparence du site">
      {CHOIX.map((c) => {
        const on = c.t === theme;
        return (
          <button
            key={c.t}
            type="button"
            aria-pressed={on}
            aria-label={c.label}
            title={c.label}
            onClick={() => !on && choisirTheme(c.t)}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition max-sm:h-11 max-sm:w-11 ${on ? "bg-white text-black max-sm:hidden" : "text-white/65 hover:text-white"}`}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {c.icone}
            </svg>
          </button>
        );
      })}
    </div>
  );
}
