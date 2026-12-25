"use client";

// Vue Industrie : interrupteurs des deux cartes des usines, les vannes (rejets dans l'eau) et les poids (rejets dans l'air).
import { POIDS, type Usines, VANNES } from "@/lib/usines";

const ICONES = {
  vannes: (
    <g fill="none" stroke={VANNES.volant} strokeWidth="1.8">
      <circle cx="8" cy="8" r="6.2" />
      <path d="M8 2v12M2 8h12" />
      <circle cx="8" cy="8" r="1.2" fill={VANNES.volant} />
    </g>
  ),
  poids: (
    <g fill={POIDS[0].couleur}>
      <circle cx="8" cy="3" r="2" />
      <path d="M7.2 4.5h1.6v2H7.2zM4 6.5h8l.6 8.5H3.4z" />
    </g>
  ),
};
const TEXTES = {
  vannes: ["Vannes : les usines qui rejettent directement dans l'eau, et le trajet de ces rejets jusqu'à la mer.", "Cliquer un volant ouvre sa fiche."],
  poids: ["Poids : ce que chaque usine rejette dans l'air, pesé polluant par polluant.", "Cliquer un poids ouvre la fiche de l'usine."],
};

export default function UsinesToggles({ actif, onChoix }: { actif: Usines | null; onChoix: (u: Usines | null) => void }) {
  return (["vannes", "poids"] as const).map((u) => {
    const on = actif === u;
    return (
      <button
        key={u}
        onClick={() => onChoix(on ? null : u)}
        aria-pressed={on}
        data-testid={`usines-${u}`}
        className={`pp-toggle flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-xs ring-1 transition ${on ? "bg-amber-500/10 ring-amber-300/30" : "bg-white/5 ring-white/10"}`}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-4 w-4 shrink-0" style={{ opacity: on ? 1 : 0.6 }}>
          {ICONES[u]}
        </svg>
        <span className="flex-1 text-white/75">
          {TEXTES[u][0]} <span className="text-white/45">Remplace les autres sites. {TEXTES[u][1]}</span>
        </span>
        <span className="text-white/40">{on ? "masquer" : "afficher"}</span>
      </button>
    );
  });
}
