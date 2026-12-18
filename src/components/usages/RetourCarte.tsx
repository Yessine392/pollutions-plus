"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { CARTE_KEY, VUE_LABEL } from "@/lib/parcours";

type Dernier = { q: string; vue: string; lieu?: string };

const lire = (): string | null => {
  try {
    return sessionStorage.getItem(CARTE_KEY);
  } catch {
    return null;
  }
};
const abonner = (f: () => void) => {
  window.addEventListener("storage", f);
  return () => window.removeEventListener("storage", f);
};

/** La dernière vue de la carte de cet onglet (rangée par la carte elle-même), ou null. */
export function useDerniereCarte(): Dernier | null {
  const raw = useSyncExternalStore(abonner, lire, () => null);
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Dernier;
    return typeof d.q === "string" ? d : null;
  } catch {
    return null;
  }
}

/**
 * Bouton de retour vers la carte : rouvre exactement la vue quittée (polluant, échelle, lieu),
 * ou la carte d'accueil si on arrive directement sur la page.
 */
export function RetourCarte({ className = "" }: { className?: string }) {
  const d = useDerniereCarte();
  const href = d ? `/?${d.q}` : "/";
  const detail = d ? [VUE_LABEL[d.vue], d.lieu?.split(",")[0]].filter(Boolean).join(" · ") : "";
  return (
    <Link
      href={href}
      className={`group inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-sm font-medium text-slate-900 shadow-[0_0_0_4px_rgb(255_255_255/0.06)] transition hover:bg-teal-200 ${className}`}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Z" />
        <path d="M9 4v13.5M15 6.5V20" />
      </svg>
      <span>{d ? "Retour à la carte" : "Ouvrir la carte"}</span>
      {detail && <span className="hidden max-w-[12rem] truncate text-slate-600 sm:inline">{detail}</span>}
    </Link>
  );
}
