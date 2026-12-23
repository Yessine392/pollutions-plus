"use client";

/** Quatre coins qui s'écartent (entrer) ou se resserrent (sortir). */
export function IconePleinEcran({ actif, className = "h-[17px] w-[17px]", couleur = "#333" }: { actif: boolean; className?: string; couleur?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke={couleur} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={actif ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
    </svg>
  );
}

/**
 * Masquer et rouvrir le panneau de gauche. Ouvert : une languette sur son bord droit (ordinateur).
 * Masqué : une pastille en haut à gauche, avec la sortie du plein écran quand il est actif.
 */
export default function PanneauBoutons({
  ferme,
  onBascule,
  pleinEcran,
  onPleinEcran,
}: {
  ferme: boolean;
  onBascule: () => void;
  pleinEcran: boolean;
  onPleinEcran: () => void;
}) {
  if (!ferme)
    return (
      <button type="button" onClick={onBascule} className="pp-languette absolute left-[376px] top-1/2 z-[21] hidden -translate-y-1/2 sm:flex" aria-label="Masquer le panneau" title="Masquer le panneau">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>
    );
  const pastille = "glass pointer-events-auto flex h-10 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium text-white/90 transition hover:text-white";
  return (
    <div className="pp-fade pointer-events-none absolute left-3 top-3 z-[21] flex gap-2 sm:left-5 sm:top-5">
      <button type="button" onClick={onBascule} className={pastille} aria-label="Afficher le panneau" title="Afficher le panneau">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
          <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
          <path d="M9.5 4.5v15" />
        </svg>
        Panneau
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>
      {pleinEcran && (
        <button type="button" onClick={onPleinEcran} className={pastille} title="Quitter le plein écran (Échap)">
          <IconePleinEcran actif couleur="currentColor" className="h-4 w-4" />
          <span>
            Quitter<span className="hidden sm:inline"> le plein écran</span>
          </span>
        </button>
      )}
    </div>
  );
}
