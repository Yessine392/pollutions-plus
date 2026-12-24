"use client";

import { useSyncExternalStore } from "react";
import { Maison } from "@/components/carte/LegendeMaisons";
import { lireTheme, suivreTheme } from "@/lib/theme";

/** Les cinq toits du récit et leurs bornes, accordés au thème de la page. */
export default function LegendeToits({ bornes }: { bornes: number[] }) {
  const theme = useSyncExternalStore(suivreTheme, lireTheme, () => "papier" as const);
  const e = (v: number) => v.toLocaleString("fr-FR");
  return (
    <figure className="mt-4">
      <div className="grid grid-cols-5 gap-1.5">
        {[0, 1, 2, 3, 4].map((toit) => (
          <div key={toit} className="text-center">
            <Maison aspect={{ toit, air: false, usine: false }} clair={theme === "papier"} className="mx-auto h-11 w-full" />
            <span className="mt-1 block text-[11px] leading-tight tabular-nums text-white/65">{toit === 0 ? "moins de" : toit === 4 ? "plus de" : "à"}</span>
            <span className="block text-[11px] leading-tight tabular-nums text-white/65">{e(bornes[toit === 4 ? 3 : toit])} €</span>
          </div>
        ))}
      </div>
      <figcaption className="mt-2 text-xs text-white/50">Niveau de vie médian, par personne et par an</figcaption>
    </figure>
  );
}
