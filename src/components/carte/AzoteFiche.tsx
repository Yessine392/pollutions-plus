"use client";
// Fiche d'un lichen de la carte de l'azote déposé : la dose, d'où elle vient, les autres milieux au même endroit, le département.
import type { ReactNode } from "react";
import { type Azote, type Lichens, VERDICTS, classe, cssRvb, dose, kg, partAmmoniac, pct, teinteClasse, teinteDisque } from "@/lib/azote";
import { fmt } from "@/lib/pollutants";
import { LichenDessin } from "./AzotePanneau";
import Volet, { Titre } from "./Volet";

/** Charges critiques des autres milieux (Bobbink et al. 2022), en kg d'azote par hectare et par an. */
const AUTRES = [
  ["resineux", "Résineux", "3 à 15"],
  ["eau", "Lacs et étangs", "2 à 10 pour les plus pauvres en nutriments"],
  ["pelouse", "Pelouses et landes", "5 à 15 pour les landes sèches"],
] as const;

export default function AzoteFiche({ d, lichens, cle, boutons, onClose }: { d: Azote; lichens: Lichens; cle: string; boutons: ReactNode; onClose: () => void }) {
  const l = lichens.parCle.get(cle);
  if (!l) return null;
  const dep = d.departements[l.dep];
  const t = dose(l);
  const c = classe(t, d.seuils);
  const moyenne = d.milieux[0];
  const ecart = t / moyenne - 1;
  return (
    <Volet
      surtitre="Azote qui retombe sur les bois"
      titre={dep.nom}
      onClose={onClose}
      entete={
        <>
          <p className="mt-1 text-sm text-white/60">
            {cle.startsWith("m") ? "Une maille d'environ 8 km sur 11" : "Moyenne des bois alentour"}, calcul {d.annee}
          </p>
          <p className="mt-3 flex items-center gap-2 text-sm text-white/90">
            <span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/20" style={{ background: cssRvb(teinteClasse(c)) }} aria-hidden="true" />
            <span>
              <strong>{kg(t)} kg d&apos;azote par hectare</strong>, {VERDICTS[c]}
            </span>
          </p>
          {boutons}
        </>
      }
    >
      <section>
        <Titre n="01" sur="Ce qui retombe en un an sur les feuillus">
          {pct(partAmmoniac(l))} venus de l&apos;ammoniac
        </Titre>
        <div className="flex items-center gap-4">
          <LichenDessin nh={l.nh} no={l.no} plat={false} cote={96} />
          <dl className="flex-1 space-y-2 text-sm">
            {([["nh", "Ammoniac : élevages, engrais", l.nh], ["no", "Oxydes d'azote : moteurs, chauffage, usines", l.no]] as const).map(([q, mot, v]) => (
              <div key={q} className="flex items-baseline justify-between gap-3">
                <dt className="flex items-baseline gap-2 text-white/80">
                  <span className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/30" style={{ background: cssRvb(teinteDisque(q)) }} aria-hidden="true" />
                  {mot}
                </dt>
                <dd className="pp-num whitespace-nowrap text-white/90">{kg(v)} kg</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="mt-3 text-sm text-white/80">
          {Math.abs(ecart) < 0.05 ? "Autant que" : `${Math.abs(Math.round(ecart * 100))} % de ${ecart > 0 ? "plus" : "moins"} que`} la moyenne des bois de feuillus du pays ({fmt(moyenne, 1)} kg). Les dégâts peuvent commencer
          entre {d.seuils[0]} et {d.seuils[1]} kg selon le sol et le climat.
        </p>
      </section>
      <section>
        <Titre n="02" sur="Au même endroit, sur d'autres milieux">
          Les arbres en captent plus que l&apos;herbe
        </Titre>
        <dl className="space-y-2 text-sm">
          {AUTRES.map(([k, mot, seuil]) => (
            <div key={k} className="flex items-baseline justify-between gap-3">
              <dt className="text-white/80">
                {mot}
                <span className="block text-[11px] text-white/55">dose à risque : {seuil}</span>
              </dt>
              <dd className="pp-num whitespace-nowrap text-white/90">{kg(l[k])} kg</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-white/60">Doses calculées pour chaque milieu, qu&apos;il soit présent ici ou non.</p>
      </section>
      <section>
        <Titre n="03" sur="Le département">
          {dep.nom} : {l.dep === 0 ? "1er" : `${l.dep + 1}e`} sur {d.departements.length}
        </Titre>
        <p className="text-sm text-white/80">
          {kg(dose(dep))} kg par hectare en moyenne sur ses {fmt(dep.bois, 0)} km² de bois de feuillus, dont {pct(partAmmoniac(dep))} venus de l&apos;ammoniac.
        </p>
      </section>
      <section>
        <Titre n="04" sur="À savoir">
          Un calcul, pas une mesure
        </Titre>
        <p className="text-xs leading-relaxed text-white/70">
          Ce chiffre vient d&apos;un modèle européen, pas d&apos;un capteur posé dans ce bois. L&apos;azote peut venir de loin. Dépasser la dose à risque ne prouve pas qu&apos;un bois est abîmé :
          le risque augmente. Le lichen dessiné est un symbole, pas un relevé.
        </p>
      </section>
      <p className="border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
        Source :{" "}
        <a className="underline decoration-white/25 underline-offset-2 hover:text-white" href={d.url} target="_blank" rel="noreferrer">
          MET Norway, modèle EMEP
        </a>
        , CC BY 4.0 ; bois : CORINE Land Cover 2018. Moyennes : Pollutions +.
      </p>
    </Volet>
  );
}
