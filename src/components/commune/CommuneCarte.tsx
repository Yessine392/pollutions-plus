"use client";

import Link from "next/link";
import { EmbedMapLoader } from "@/components/diffusion/EmbedMapLoader";

/**
 * Aperçu de carte en tête de la fiche commune : la commune marquée au milieu de ses voisines
 * (PFAS au robinet), et le passage vers la grande carte posée sur le même lieu.
 */
export function CommuneCarte({ insee, lat, lon, nom, href }: { insee: string; lat: number; lon: number; nom: string; href: string }) {
  return (
    <div data-theme="sombre" className="relative h-64 overflow-hidden rounded-3xl ring-1 ring-white/10 sm:h-80">
      <EmbedMapLoader theme="pfas" center={[lon, lat]} zoom={9.2} insee={insee} legende lien={href} apercu />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
        <p className="rounded-full bg-[#070a12]/80 px-3 py-1 text-xs text-white/75 ring-1 ring-white/10 backdrop-blur">
          PFAS au robinet autour de {nom}
        </p>
      </div>
      <Link
        href={href}
        className="absolute bottom-10 right-3 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-900 shadow-lg hover:bg-teal-200"
      >
        Ouvrir la grande carte ici <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
