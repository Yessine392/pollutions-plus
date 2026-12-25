import Link from "next/link";
import { CARTE_DE } from "@/lib/parcours";

/**
 * Pastille flottante « Explorer sur la carte » des récits et visualisations :
 * le même sujet, ouvert sur la carte interactive, où l'on peut chercher sa commune.
 */
export function CartePill({ path }: { path: string }) {
  const c = CARTE_DE[path];
  if (!c) return null;
  return (
    <Link
      href={c.href}
      className="pp-carte-pill fixed bottom-4 right-4 z-30 inline-flex max-w-[calc(100%-2rem)] items-center gap-2.5 rounded-full bg-white py-2 pl-3 pr-4 text-sm font-medium text-slate-900 shadow-[0_10px_40px_-10px_rgb(0_0_0/0.7)] transition hover:bg-teal-200 print:hidden sm:bottom-6 sm:right-6"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Z" />
        <path d="M9 4v13.5M15 6.5V20" />
      </svg>
      <span className="truncate">
        Explorer sur la carte<span className="hidden font-normal text-slate-600 sm:inline"> · {c.label}</span>
      </span>
    </Link>
  );
}
