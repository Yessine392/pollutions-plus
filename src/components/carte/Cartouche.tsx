"use client";

// Cartouche éditorial posé sur la carte, à la manière des « salles des cartes » de mapped.earth :
//   un surtitre en capitales espacées, un grand titre en serif, une ligne en machine à écrire qui dit
//   ce qui est montré, une phrase qui dit comment c'est codé (« … rien d'autre n'est codé »),
//   puis le chiffre qui compte, grand, avec son unité et son contexte, et une légende en filet.
// Le texte est posé à même la carte (ombre portée douce, voile radial), sans boîte.

export type CartoucheData = {
  surtitre: string;
  titre: string;
  ligne: string;
  codage: string;
  chiffre?: { valeur: string; unite: string; contexte: string } | null;
  legende?: { stops: string[]; gauche: string; droite: string; repere?: number } | null;
  aide: string;
};

export default function Cartouche({
  data,
  relief,
  coupe,
  frise = false,
}: {
  data: CartoucheData;
  /** Une frise temporelle occupe le bas de l'écran (téléphone : le cartouche se pose au-dessus) */
  frise?: boolean;
  /** Bouton « Relief » : seulement quand des aplats par territoire sont affichés */
  relief?: { on: boolean; onToggle: () => void } | null;
  /** Bouton « Coupe » : tracer une ligne et lire le profil des valeurs le long de celle-ci */
  coupe?: { on: boolean; onToggle: () => void } | null;
}) {
  return (
    <>
    {/* Téléphone : un cartouche réduit en bas à gauche (titre et chiffre clé), sans boîte */}
    <div
      aria-hidden="true"
      className={`pp-cartouche pointer-events-none absolute left-3 z-[1] max-w-[62vw] lg:hidden ${frise ? "bottom-[150px]" : "bottom-[calc(env(safe-area-inset-bottom)+16px)]"}`}
    >
      <p className="pp-eyebrow pp-cartouche-eyebrow !text-[9.5px]">{data.surtitre}</p>
      <p className="pp-display mt-0.5 text-[19px] leading-[1.05] text-white">{data.titre}</p>
      {data.chiffre && (
        <p className="mt-1 flex items-baseline gap-1.5">
          <span className="pp-display pp-cartouche-num text-[20px] leading-none">{data.chiffre.valeur}</span>
          <span className="text-[11px] leading-tight text-white/75">{data.chiffre.unite}</span>
        </p>
      )}
    </div>
    <aside aria-label="Ce que montre la carte" className="pp-cartouche pointer-events-none absolute left-[400px] top-5 z-[1] hidden w-[330px] 2xl:w-[440px] lg:block">
      <div key={data.titre + data.surtitre} className="pp-fade">
        <p className="pp-eyebrow pp-cartouche-eyebrow">{data.surtitre}</p>
        <h2 title={data.codage} className="pp-display mt-1.5 text-[30px] leading-[1.04] 2xl:text-[40px] tracking-[-0.025em] text-white">{data.titre}</h2>
        <p className="pp-mono mt-2 text-[11px] uppercase tracking-[0.16em] text-white/70">{data.ligne}</p>
        <p className="mt-2 hidden max-w-[38ch] text-[13px] leading-snug text-white/60 2xl:block">{data.codage}</p>
      </div>
      {data.chiffre && (
        <div key={data.chiffre.valeur + data.chiffre.unite} title={data.chiffre.contexte} className="pp-fade mt-4 flex items-baseline gap-2">
          <span className="pp-display pp-cartouche-num text-[28px] leading-none 2xl:text-[34px]">{data.chiffre.valeur}</span>
          <span className="text-[13px] text-white/75">{data.chiffre.unite}</span>
        </div>
      )}
      {data.chiffre && <p className="mt-1 hidden max-w-[42ch] text-[12px] leading-snug text-white/50 2xl:block">{data.chiffre.contexte}</p>}
      {data.legende && (
        <div className="mt-3 w-[200px]">
          <div className="relative h-[5px] rounded-full" style={{ background: `linear-gradient(90deg, ${data.legende.stops.join(",")})` }}>
            {data.legende.repere != null && (
              <span className="absolute -top-[3px] h-[11px] w-[1.5px] -translate-x-1/2 rounded bg-white shadow-[0_0_6px_white]" style={{ left: `${data.legende.repere * 100}%` }} />
            )}
          </div>
          <div className="pp-mono mt-1 flex justify-between text-[10px] text-white/50">
            <span>{data.legende.gauche}</span>
            <span>{data.legende.droite}</span>
          </div>
        </div>
      )}
      <div className="mt-3 flex items-center gap-3">
        {relief && (
          <button
            type="button"
            role="switch"
            aria-checked={relief.on}
            onClick={relief.onToggle}
            className="pp-cartouche-btn pointer-events-auto"
            data-active={relief.on}
            title="Chaque territoire s'élève à la hauteur de sa valeur"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 17l5-3 4 2 4-5 5 3v4H3z" />
              <path d="M8 14V8M12 16V6M16 11V4" />
            </svg>
            Relief
          </button>
        )}
        {coupe && (
          <button
            type="button"
            aria-pressed={coupe.on}
            onClick={coupe.onToggle}
            className="pp-cartouche-btn pointer-events-auto"
            data-active={coupe.on}
            title="Tracer une ligne sur la carte et lire le profil des valeurs le long de celle-ci"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M4 20L20 4" />
              <circle cx="4" cy="20" r="2" fill="currentColor" />
              <circle cx="20" cy="4" r="2" fill="currentColor" />
            </svg>
            Coupe
          </button>
        )}
        <p className="pp-mono hidden text-[10px] tracking-[0.06em] text-white/40 2xl:block">{data.aide}</p>
      </div>
    </aside>
    </>
  );
}
