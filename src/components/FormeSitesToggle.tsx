"use client";

// Vue Industrie : interrupteurs des cartes « buvard » (sols pollués) et « briques » (sites du plastique).
import { BRIQUES, ENCRES, ORDRE_BRIQUES } from "@/lib/cinqTeintes";
import { encrePapier } from "@/lib/pollutants";
import type { FormeSites } from "./PollutionMap";

const TEXTES: Record<FormeSites, { quoi: string; suite: string }> = {
  buvard: { quoi: "Sols pollués en gouttes d'encre : un anneau par famille de polluants.", suite: "Remplace les autres sites. Cliquer une goutte la sépare, puis ouvre le site." },
  briques: { quoi: "Sites du plastique en briques : une par site, une de plus par accident.", suite: "Remplace les autres sites. Cliquer une pile l'approche, puis ouvre le site." },
};

export default function FormeSitesToggle({ forme, on, onToggle }: { forme: FormeSites; on: boolean; onToggle: () => void }) {
  const theme = encrePapier() ? "papier" : "sombre";
  const { quoi, suite } = TEXTES[forme];
  return (
    <button
      onClick={onToggle}
      aria-pressed={on}
      data-testid={`${forme}-toggle`}
      className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs ring-1 transition ${on ? "bg-amber-500/10 ring-amber-300/30" : "bg-white/5 ring-white/10"}`}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 shrink-0" style={{ opacity: on ? 1 : 0.55 }}>
        {forme === "buvard"
          ? [6, 3, 1, 0].map((k, i) => <circle key={k} cx="8" cy="8" r={[7.6, 5.8, 4.2, 2.4][i]} fill={ENCRES[k][theme]} />)
          : ORDRE_BRIQUES.slice(1).map((c, i) => <path key={c} d={`M2 ${15 - i * 4.4}v-4h2.2v-1h3v1h1.6v-1h3v1H14v4z`} fill={BRIQUES[c][theme]} />)}
      </svg>
      <span className="flex-1 text-white/75">
        {quoi} <span className="text-white/45">{suite}</span>
      </span>
      <span className="text-white/40">{on ? "masquer" : "afficher"}</span>
    </button>
  );
}
