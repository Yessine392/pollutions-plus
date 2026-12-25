"use client";

import { useEffect, useRef, useState } from "react";
import type { EauKey } from "@/lib/pollutants";
import LegendeBallons from "./LegendeBallons";
import LegendeGouttes from "./LegendeGouttes";
import LegendeMaisons from "./LegendeMaisons";

// Cartouche éditorial posé sur la carte, à la manière des « salles des cartes » de mapped.earth :
//   un surtitre en capitales espacées, un grand titre en serif, une ligne en machine à écrire qui dit
//   ce qui est montré, une phrase qui dit comment c'est codé (« … rien d'autre n'est codé »),
//   puis le chiffre qui compte, grand, avec son unité et son contexte, et une légende en filet.
// Le texte est posé à même la carte (ombre portée douce, voile radial), sans boîte.

export type CartoucheData = {
  surtitre: string;
  titre: string;
  ligne: string;
  /** De quand datent les données (src/lib/fraicheur.ts), quand la ligne ne le dit pas déjà */
  date?: string | null;
  codage: string;
  /** compteur : le chiffre roule jusqu'à sa nouvelle valeur au lieu d'apparaître (relecture des mois) */
  chiffre?: { valeur: string; unite: string; contexte: string; compteur?: number } | null;
  /** paliers : marches nommées (« très bon » → « très mauvais »), actif = la marche du chiffre clé */
  legende?: {
    stops: string[];
    gauche: string;
    droite: string;
    repere?: number;
    paliers?: { couleur: string; mot: string; seuil: string }[];
    actif?: number;
  } | null;
  /** Carte en gouttes : une ligne de légende par polluant */
  gouttes?: readonly EauKey[] | null;
  /** Carte en maisons : sa légende, avec les bornes des groupes de niveau de vie */
  maisons?: { bornes: number[]; clair: boolean } | null;
  /** Barre de répartition : la part de chaque plus gros émetteur, du plus grand au plus petit (somme ≤ 1) */
  /** carte en ballons : tonnes que vaut un ballon à l'échelle en cours */
  ballon?: number;
  parts?: { valeurs: number[]; texte: string } | null;
  aide: string;
};

// Compteur qui roule (≈ 0,6 s, décélération) de l'ancienne valeur à la nouvelle, comme les cumuls de mapped.earth
function Compteur({ valeur }: { valeur: number }) {
  const [affiche, setAffiche] = useState(valeur);
  const depuis = useRef(valeur);
  useEffect(() => {
    const de = depuis.current;
    if (de === valeur) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      depuis.current = valeur;
      const id = requestAnimationFrame(() => setAffiche(valeur));
      return () => cancelAnimationFrame(id);
    }
    const t0 = performance.now();
    let id = 0;
    const pas = (t: number) => {
      const k = Math.min(1, (t - t0) / 600);
      const v = Math.round(de + (valeur - de) * (1 - Math.pow(1 - k, 3)));
      depuis.current = v;
      setAffiche(v);
      if (k < 1) id = requestAnimationFrame(pas);
    };
    id = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(id);
  }, [valeur]);
  return <>{affiche.toLocaleString("fr-FR")}</>;
}

function Parts({ p }: { p: NonNullable<CartoucheData["parts"]> }) {
  return (
    <div className="pp-parts mt-3 max-w-[300px]">
      <div className="flex h-[14px] w-full" aria-hidden="true">
        {p.valeurs.map((v, i) => (
          <span key={i} className="pp-part" style={{ width: `${v * 100}%`, opacity: 1 - (0.5 * i) / p.valeurs.length }} />
        ))}
        <span className="pp-part-reste flex-1" />
      </div>
      <p className="mt-1.5 text-[12.5px] leading-snug text-white/80">{p.texte}</p>
    </div>
  );
}

/** Le plus long mot tient-il dans une colonne ? Au-delà, la légende passe en liste : un mot coupé (« éclat-s ») ne se lit pas. */
const LETTRE = 5.2; // chasse de la police à 9,5 px, espacement compris
function tient(p: { mot: string }[], largeur: number) {
  const long = Math.max(...p.flatMap((x) => x.mot.split(/[\s\u00ad-]/)).map((m) => m.length));
  return long * LETTRE <= (largeur - 3 * (p.length - 1)) / p.length;
}

function Paliers({ l }: { l: NonNullable<CartoucheData["legende"]> }) {
  const p = l.paliers!;
  // des familles, pas des marches : à partir de sept, chaque nom à côté de sa couleur
  if (p.length > 6 && p.every((x) => x.mot && !x.seuil))
    return (
      <ul className="mt-3 grid w-[288px] max-w-full grid-cols-2 xl:grid-cols-3 gap-x-3 gap-y-1.5">
        {p.map((x) => (
          <li key={x.mot} className="flex items-center gap-1.5 whitespace-nowrap text-[11.5px] text-white/80">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] ring-1 ring-black/20" style={{ background: x.couleur }} aria-hidden="true" />
            {x.mot}
          </li>
        ))}
      </ul>
    );
  const largeur = p.length > 4 ? 288 : 236;
  // le cartouche fait 220 px de large sous 1280 px (voir plus bas)
  const liste = !tient(p, largeur) ? "toujours" : !tient(p, 220) ? "etroit" : undefined;
  return (
    <div className="pp-paliers mt-3 max-w-full" style={{ width: largeur }} data-liste={liste}>
      <div className="pp-paliers-rang flex gap-[3px]">
        {p.map((x, i) => (
          <div key={i} className="pp-palier min-w-0 flex-1" data-actif={l.actif === i || undefined}>
            <span className="pp-palier-seuil">{x.seuil}</span>
            <span className="pp-palier-bloc" style={{ background: x.couleur, color: x.couleur }} />
            <span className="pp-palier-mot">{x.mot}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Cartouche({
  data,
  relief,
  aPlat,
  coupe,
  frise = false,
  panneauFerme = false,
}: {
  data: CartoucheData;
  /** Une frise temporelle occupe le bas de l'écran (téléphone : le cartouche se pose au-dessus) */
  frise?: boolean;
  /** Téléphone : le volet du bas porte déjà ce titre ; il ne revient sur la carte qu'en plein écran */
  panneauFerme?: boolean;
  /** Bouton « Relief » : seulement quand des aplats par territoire sont affichés */
  relief?: { on: boolean; onToggle: () => void } | null;
  /** Bouton « À plat » : la version sans volumes des cartes du territoire */
  aPlat?: { on: boolean; onToggle: () => void } | null;
  /** Bouton « Coupe » : tracer une ligne et lire le profil des valeurs le long de celle-ci */
  coupe?: { on: boolean; onToggle: () => void } | null;
}) {
  return (
    <>
    {/* Tablette, et téléphone en plein écran : un cartouche réduit en bas à gauche (titre et chiffre clé), sans boîte */}
    <div
      aria-hidden="true"
      className={`pp-cartouche pointer-events-none absolute left-3 z-[1] max-w-[62vw] max-sm:bottom-[calc(var(--pp-bas)+60px)] sm:left-[var(--pp-gauche)] sm:max-w-[36vw] lg:hidden ${panneauFerme ? "" : "max-sm:hidden"} ${frise ? "sm:bottom-[150px]" : "sm:bottom-4"}`}
    >
      <p className="pp-eyebrow pp-cartouche-eyebrow !text-[9.5px]">{data.surtitre}</p>
      <p className="pp-display mt-0.5 text-[19px] leading-[1.05] text-white">{data.titre}</p>
      {data.chiffre && (
        <p className="mt-1 flex items-baseline gap-1.5">
          <span className="pp-display pp-cartouche-num whitespace-nowrap text-[20px] leading-none">{data.chiffre.compteur != null ? <Compteur valeur={data.chiffre.compteur} /> : data.chiffre.valeur}</span>
          <span className="text-[11px] leading-tight text-white/75">{data.chiffre.unite}</span>
        </p>
      )}
      <p className="pp-mono mt-1 text-[10px] leading-tight text-white/60">{data.date ?? data.ligne}</p>
    </div>
    <aside aria-label="Ce que montre la carte" className="pp-cartouche pointer-events-none absolute left-[var(--pp-gauche)] top-[104px] z-[1] xl:top-[var(--pp-cartouche-haut)] hidden w-[220px] xl:w-[330px] 2xl:w-[440px] lg:block">
      <div key={data.titre + data.surtitre} className="pp-fade">
        <p className="pp-eyebrow pp-cartouche-eyebrow">{data.surtitre}</p>
        <h2 title={data.codage} className="pp-display mt-1.5 text-[23px] leading-[1.04] xl:text-[30px] 2xl:text-[40px] tracking-[-0.025em] text-white">{data.titre}</h2>
        <p className="pp-mono mt-2 text-[11px] uppercase tracking-[0.16em] text-white/70">{data.ligne}</p>
        {data.date && <p data-fraicheur className="pp-mono mt-1 text-[11px] tracking-[0.04em] text-white/60">{data.date}</p>}
        <p className="mt-2 hidden max-w-[38ch] text-[13px] leading-snug text-white/60 2xl:block">{data.codage}</p>
      </div>
      {data.chiffre && (
        <div
          key={data.chiffre.compteur != null ? "compteur" : data.chiffre.valeur + data.chiffre.unite}
          title={data.chiffre.contexte}
          className="pp-fade mt-4 flex items-baseline gap-2"
          data-compteur={data.chiffre.compteur != null || undefined}
        >
          <span className="pp-display pp-cartouche-num whitespace-nowrap text-[28px] leading-none 2xl:text-[34px]">
            {data.chiffre.compteur != null ? <Compteur valeur={data.chiffre.compteur} /> : data.chiffre.valeur}
          </span>
          <span className="text-[13px] text-white/75">{data.chiffre.unite}</span>
        </div>
      )}
      {data.chiffre && (
        <p className={`mt-1 max-w-[42ch] text-[12px] leading-snug text-white/50 ${data.chiffre.compteur != null ? "pp-mono uppercase tracking-[0.08em] !text-[10.5px]" : "hidden 2xl:block"}`}>
          {data.chiffre.contexte}
        </p>
      )}
      {data.parts && <Parts p={data.parts} />}
      {data.gouttes && <LegendeGouttes cles={data.gouttes} className="mt-3" />}
      {data.ballon && <LegendeBallons tonnes={data.ballon} className="mt-3" />}
      {data.maisons && <LegendeMaisons {...data.maisons} className="mt-3" />}
      {data.legende?.paliers ? (
        <Paliers l={data.legende} />
      ) : data.legende && (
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
        {aPlat && (
          <button
            type="button"
            role="switch"
            aria-checked={aPlat.on}
            onClick={aPlat.onToggle}
            className="pp-cartouche-btn pointer-events-auto"
            data-active={aPlat.on}
            title="Voir la même carte sans volumes, à plat"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 7l9 5-9 5-9-5z" />
            </svg>
            À plat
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
