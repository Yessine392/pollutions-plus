"use client";
// Fiche d'un lieu où l'on mesure les pesticides dans l'air : ses douze mois, puis les substances qui pèsent le plus.
import type { ReactNode } from "react";
import { FAMILLES_AIR, type LieuAir, MOIS_LONGS, dominanteAir, moyenneAir, ng, periodeAir, pic, somme, teintesMoulins } from "@/lib/moulins";
import Volet, { Titre } from "./Volet";

const DOC = "https://www.data.gouv.fr/datasets/base-de-donnee-de-surveillance-de-pesticides-dans-l-air-par-les-aasqa-a-partir-de-2002";

export default function FicheMoulin({ l, source, onClose, boutons }: { l: LieuAir; source: string; onClose: () => void; boutons: ReactNode }) {
  const t = teintesMoulins();
  const p = pic(l);
  const haut = p?.total ?? 1;
  const moy = somme(moyenneAir(l));
  return (
    <Volet
      surtitre="Pesticides dans l'air"
      titre={l.nom}
      onClose={onClose}
      entete={
        <>
          <p className="mt-1 text-sm text-white/60">
            {l.n} prélèvements, {periodeAir(l.annees)}
          </p>
          {p && (
            <p className="mt-3 flex items-center gap-2 text-sm text-white/90">
              <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/20" style={{ background: t[dominanteAir(p.v)] }} aria-hidden="true" />
              <span>
                Pic en {MOIS_LONGS[p.mois]}, surtout des {FAMILLES_AIR[dominanteAir(p.v)]}
              </span>
            </p>
          )}
          {boutons}
        </>
      }
    >
      <section>
        <Titre n="01" sur={`Mois par mois · ${periodeAir(l.annees)}`}>
          {p ? `Jusqu'à ${ng(p.total)}` : "Rien de quantifié"}
        </Titre>
        <div className="flex h-32 items-end gap-1" role="img" aria-label={l.mois.map((v, m) => `${MOIS_LONGS[m]} : ${v ? ng(somme(v)) : "pas de mesure"}`).join(" ; ")}>
          {l.mois.map((v, m) => (
            <span key={m} title={`${MOIS_LONGS[m]} : ${v ? ng(somme(v)) : "pas de mesure"}`} className="flex h-full flex-1 flex-col-reverse">
              {v ? (
                [2, 1, 0].map((f) => <span key={f} style={{ height: `${(100 * v[f]) / haut}%`, background: t[f] }} />)
              ) : (
                <span className="border-t border-dashed border-white/40" />
              )}
            </span>
          ))}
        </div>
        <div className="mt-1 flex gap-1 text-center text-[10px] text-white/45" aria-hidden="true">
          {MOIS_LONGS.map((m) => (
            <span key={m} className="flex-1 uppercase">
              {m[0]}
            </span>
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/75">
          {FAMILLES_AIR.map((f, i) => (
            <li key={f} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: t[i] }} aria-hidden="true" />
              <span className="first-letter:uppercase">{f}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] leading-relaxed text-white/45">
          Moyenne des mois mesurés : {ng(moy)}.{l.mois.includes(null) ? " Trait pointillé : aucun prélèvement ce mois-là." : ""}
          {l.annees.length === 1 ? ` Une seule année de mesures : ${l.annees[0]} a pu être inhabituelle.` : " Tous les mois n'ont pas été mesurés chaque année."}
        </p>
      </section>
      {l.subst.length > 0 && (
        <section>
          <Titre n="02" sur="Substances">
            Ce qui pèse le plus
          </Titre>
          <ul className="space-y-3 text-sm">
            {l.subst.map(([nom, f, part, freq]) => (
              <li key={nom}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-white/90">{nom}</span>
                  <span className="pp-num text-white/80">{part} %</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/10" aria-hidden="true">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(1.5, part)}%`, background: t[f] }} />
                </div>
                <p className="mt-1 text-[11px] text-white/45">
                  {FAMILLES_AIR[f].slice(0, -1).replace(/^./, (c) => c.toUpperCase())}, quantifié dans {freq < 1 ? "moins de 1" : freq} % des prélèvements
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-relaxed text-white/45">Part de la somme mesurée sur ce lieu, tous prélèvements confondus.</p>
        </section>
      )}
      <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
        Il n&apos;existe pas de seuil sanitaire réglementaire pour les pesticides dans l&apos;air. Le glyphosate, le soufre et le cuivre, cherchés à part, ne sont pas comptés. Source :{" "}
        <a className="underline decoration-white/25 underline-offset-2 hover:text-white" href={DOC} target="_blank" rel="noreferrer">
          {source}
        </a>
        .
      </p>
    </Volet>
  );
}
