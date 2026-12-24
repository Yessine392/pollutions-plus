"use client";
// Fiche d'un carreau de la bâche de l'ammoniac : ce qui s'en échappe, d'où il vient, et le département autour.
import type { ReactNode } from "react";
import { type Ammoniac, type Bache, carreauDe, css, densDep, parKm2, partBat, pct, teinteAmmoniac, tonnes } from "@/lib/ammoniac";
import { fmt } from "@/lib/pollutants";
import Volet, { Titre } from "./Volet";

const COTE = { 1: "d'environ 8 km sur 11", 3: "d'environ 22 km de côté" } as const;

/** Barre partagée : bâtiments d'élevage, puis champs. */
function Partage({ bat, champs }: { bat: number; champs: number }) {
  const p = partBat({ bat, champs });
  return (
    <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
      <span style={{ width: `${p * 100}%`, background: css(teinteAmmoniac(3.5, 0.5)) }} />
      <span className="flex-1" style={{ background: css(teinteAmmoniac(3.5, 0.08)) }} />
    </div>
  );
}

export default function AmmoniacFiche({ d, bache, cle, boutons, onClose }: { d: Ammoniac; bache: Bache; cle: string; boutons: ReactNode; onClose: () => void }) {
  const c = carreauDe(bache, cle);
  if (!c) return null;
  const dep = d.departements[c.dep];
  const moyenne = (d.bat + d.champs) / d.km2;
  const fois = c.dens / moyenne;
  const rien = c.bat + c.champs < 100;
  return (
    <Volet
      surtitre="Ammoniac de l'agriculture"
      titre={dep.nom}
      onClose={onClose}
      entete={
        <>
          <p className="mt-1 text-sm text-white/60">
            Un carreau {COTE[c.l]}, estimation {d.annee}
          </p>
          <p className="mt-3 flex items-center gap-2 text-sm text-white/90">
            <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/20" style={{ background: css(teinteAmmoniac(c.dens, c.part)) }} aria-hidden="true" />
            <span>
              <strong>{parKm2(c.dens)} t par km²</strong>
              {rien ? "" : fois >= 1.15 ? `, ${fmt(fois, 1)} fois la moyenne du pays` : fois > 0.85 ? ", dans la moyenne du pays" : `, sous la moyenne du pays (${parKm2(moyenne)})`}
            </span>
          </p>
          {boutons}
        </>
      }
    >
      <section>
        <Titre n="01" sur="Ce qui s'en échappe en un an">
          {rien ? "Presque pas d'ammoniac agricole" : `${tonnes(c.bat + c.champs)}, dont ${pct(c.part)} des bâtiments`}
        </Titre>
        {!rien && (
          <>
            <Partage bat={c.bat} champs={c.champs} />
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-white/80">Bâtiments d&apos;élevage et fosses</dt>
                <dd className="pp-num whitespace-nowrap text-white/90">{tonnes(c.bat)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-white/80">Engrais, épandage des fumiers et lisiers, pâture</dt>
                <dd className="pp-num whitespace-nowrap text-white/90">{tonnes(c.champs)}</dd>
              </div>
            </dl>
          </>
        )}
      </section>
      <section>
        <Titre n="02" sur="Le département">
          {dep.nom} : {c.dep === 0 ? "1er" : `${c.dep + 1}e`} sur {d.departements.length} par km²
        </Titre>
        <p className="text-sm text-white/80">
          {tonnes((dep.bat + dep.champs) * 1000)} par an, soit {parKm2(densDep(dep))} t par km² ({parKm2(moyenne)} en moyenne en métropole).
        </p>
        <Partage bat={dep.bat} champs={dep.champs} />
      </section>
      <section>
        <Titre n="03" sur="À savoir">
          Une estimation, pas une mesure
        </Titre>
        <p className="text-xs leading-relaxed text-white/70">
          Ce chiffre vient des cheptels et des engrais, répartis sur une grille : il ne désigne aucune exploitation et ne dit pas ce que l&apos;on respire ici. Dans
          l&apos;air, l&apos;ammoniac se combine à d&apos;autres gaz et forme des particules fines, parfois loin de son point de départ.
        </p>
      </section>
      <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
        Source :{" "}
        <a className="underline decoration-white/25 underline-offset-2 hover:text-white" href={d.url} target="_blank" rel="noreferrer">
          EMEP/CEIP
        </a>
        , d&apos;après l&apos;inventaire officiel de la France, CC BY 4.0. Regroupement par carreaux : Pollutions +.
      </p>
    </Volet>
  );
}
