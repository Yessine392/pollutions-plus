"use client";

// Fiche d'une usine : ce qu'elle déclare rejeter dans l'eau et dans l'air (cartes « Vannes » et « Poids »).
import type { ReactNode } from "react";
import Volet, { Titre } from "@/components/carte/Volet";
import { fmtMass } from "@/lib/pollutants";
import { iconeRejet, nomMilieu } from "@/lib/rejets";
import { POIDS, type Registre, type RejetsEau, VANNES, ajoutLisible, ligneEau, teinteAjout, tonnesUsine } from "@/lib/usines";

const lien = "underline underline-offset-2 hover:text-white";
export default function UsineFiche({ d, i, eau, nom, boutons, onClose }: { d: Registre; i: number; eau: RejetsEau | null; nom: string; boutons: ReactNode; onClose: () => void }) {
  const v = (c: string) => d.rows[i][d.columns.indexOf(c)];
  const id = String(v("id"));
  const k = eau?.rows.findIndex((r) => r[0] === id) ?? -1;
  const s = eau && k >= 0 ? ligneEau(eau, k) : null;
  const air = POIDS.map((p) => ({ p, t: Number(v(p.cle) ?? 0) / 1000 })).sort((a, b) => b.t - a.t);
  const peses = air.filter((a) => a.t > 0);
  const autres = (v("top") as [string, string, number][]).filter(([, , kg]) => kg > 0);
  let n = 0;
  const rang = () => `0${++n}`;
  return (
    <Volet
      surtitre="Usine · registre des rejets"
      titre={nom}
      onClose={onClose}
      entete={
        <>
          <p className="mt-1 text-sm text-white/60">{[v("commune"), v("activite")].filter(Boolean).join(" · ")}</p>
          <p className="mt-3 flex items-center gap-2 text-sm text-white/90">
            <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/20" style={{ background: s ? VANNES.volant : (peses[0]?.p.couleur ?? "#888") }} aria-hidden="true" />
            <span>
              En {d.annee} :{" "}
              <strong>
                {[s && `${tonnesUsine(s.t)} dans l'eau`, peses.length > 0 && `${tonnesUsine(peses.reduce((a, b) => a + b.t, 0))} dans l'air`].filter(Boolean).join(", ") || "aucune quantité pesée ici"}
              </strong>
            </span>
          </p>
          {boutons}
        </>
      }
    >
      {s && eau && (
        <section>
          <Titre n={rang()} sur="Directement dans l'eau">
            {tonnesUsine(s.t)} de matières polluantes
          </Titre>
          <p className="text-xs leading-relaxed text-white/70">
            {s.riviere && `Elles partent vers ${s.riviere}. `}
            C&apos;est la demande chimique en oxygène (DCO) : l&apos;oxygène que ces matières retirent à l&apos;eau en se dégradant, aux dépens des poissons.
          </p>
          {!s.mer && (
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-white/50">Ajout au débit moyen</dt>
              <dd className="text-white/90">
                {s.mgl == null ? (
                  "non chiffré"
                ) : (
                  <>
                    <span className="mr-2 inline-block h-2 w-2 rounded-full ring-1 ring-black/20" style={{ background: teinteAjout(s.mgl) }} aria-hidden="true" />
                    {ajoutLisible(s.mgl)}
                  </>
                )}
              </dd>
              {s.cumul > s.t && (
                <>
                  <dt className="text-white/50">Avec les usines en amont</dt>
                  <dd className="pp-num text-white/90">{tonnesUsine(s.cumul)}</dd>
                </>
              )}
            </dl>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-white/45">
            {s.mgl == null && !s.mer && "Le cours d'eau est trop petit pour estimer son débit avec assez de précision. "}
            Le registre ne chiffre ce rejet qu&apos;à partir de {eau.seuil_t} tonnes par an.
          </p>
        </section>
      )}
      <section>
        <Titre n={rang()} sur="Dans l'air">
          {peses.length ? `${tonnesUsine(peses.reduce((a, b) => a + b.t, 0))} sur les cinq polluants pesés` : "Rien au-dessus des seuils"}
        </Titre>
        <ul className="space-y-2 text-sm">
          {air.map(({ p, t }) => (
            <li key={p.cle}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-white/80">
                  <span className="mr-2 inline-block h-2 w-2 rounded-full ring-1 ring-black/20" style={{ background: p.couleur }} aria-hidden="true" />
                  {p.nom}
                </span>
                <span className={t ? "pp-num text-white/90" : "text-xs text-white/45"}>{t ? tonnesUsine(t) : `sous ${p.seuil} t, ou rien`}</span>
              </div>
              {t > 0 && (
                <div className="mt-1 h-1 rounded-full bg-white/10" aria-hidden="true">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(1.5, (t / air[0].t) * 100)}%`, background: p.couleur }} />
                </div>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] leading-relaxed text-white/45">Un poids n&apos;existe qu&apos;au-dessus d&apos;un seuil, différent pour chaque polluant. À masse égale, leurs effets sur la santé ne sont pas les mêmes.</p>
      </section>
      {autres.length > 0 && (
        <section>
          <Titre n={rang()} sur="Tout ce qui est déclaré">
            {autres.length > 1 ? `Les ${autres.length} plus grosses quantités` : "Une seule quantité"}
          </Titre>
          <ul className="space-y-1.5 text-xs">
            {autres.map(([m, nomP, kg]) => (
              <li key={`${m}${nomP}`} className="flex items-baseline justify-between gap-3">
                <span className="text-white/80">
                  <span aria-hidden="true">{iconeRejet(m)}</span> {nomP} <span className="text-white/45">({nomMilieu(m)})</span>
                </span>
                <span className="pp-num shrink-0 text-white/90">{fmtMass(kg)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
        Source :{" "}
        <a className={lien} href={`https://www.georisques.gouv.fr/risques/installations/donnees/details/${id}`} target="_blank" rel="noreferrer">
          Géorisques, installation {id}
        </a>
        , quantités déclarées par l&apos;exploitant au registre national pour {d.annee}.{s && !s.mer && " Débit moyen de la rivière : HydroRIVERS, un modèle."}
      </p>
    </Volet>
  );
}
