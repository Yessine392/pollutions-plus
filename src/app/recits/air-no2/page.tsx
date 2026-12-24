import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { type Bloc, Recit } from "@/components/usages/Recit";
import { Big, Defiler, Eyebrow, H, Legende, P, RecitPage, Sens, Sources, Suite, Titre } from "@/components/usages/RecitUi";
import { ShareBar } from "@/components/usages/ShareBar";
import { fmt } from "@/lib/pollutants";
import { type Couche, FRANCE, type Grille } from "@/lib/recit-types";
import { recitNo2 } from "@/lib/recits";

export const metadata: Metadata = {
  title: "Dioxyde d'azote : ce que le satellite voit au-dessus des villes · Pollutions+",
  description:
    "Un récit en carte : le NO₂ mesuré par le satellite Sentinel-5P au-dessus de la France, les grandes villes comparées à la campagne, et les usines qui rejettent le plus d'oxydes d'azote.",
  alternates: { canonical: "/recits/air-no2" },
};

const n = (v: number) => v.toLocaleString("fr-FR");
const date = (s: string) => new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const PARIS = { center: [2.4, 48.85] as [number, number], zoom: 7.6 };
const LARGE = { center: [5.0, 46.6] as [number, number], zoom: 4.7 };
const GRILLE: Grille = { url: "/data/no2_sat.json", seuils: [40, 60, 90, 130], couleurs: ["#1e3a8a", "#7c3aed", "#f97316", "#fde047"] };

export default async function Page() {
  const d = await recitNo2();
  if (!d) notFound();
  const top = d.villes[0];
  const rural = d.campagne.find((c) => c.v != null);
  const ratio = top && rural?.v ? top.v / rural.v : null;
  const italie = d.maxPt.lon > 6.6 && d.maxPt.lat < 46.2;

  const couches: Couche[] = [{ id: "ind", pts: d.indPts, seuils: [100, 1000], couleurs: ["#94a3b8", "#fb923c", "#f43f5e"], fort: 1000, taille: 1.3 }];
  const leg: [string, string][] = [
    ["#1e3a8a", `40 à 60 ${d.unite}`],
    ["#7c3aed", "60 à 90"],
    ["#f97316", "90 à 130"],
    ["#fde047", `plus de 130 ${d.unite}`],
  ];

  const blocs: Bloc[] = [
    {
      etape: { vue: FRANCE },
      contenu: (
        <>
          <Eyebrow>Récit · Air</Eyebrow>
          <Titre>Ce que voit le satellite</Titre>
          <P>
            Chaque jour, le satellite européen Sentinel-5P survole la France et mesure le dioxyde d&apos;azote (NO₂) dans toute la basse
            atmosphère, du sol à une dizaine de kilomètres d&apos;altitude. Ce gaz sort des pots d&apos;échappement et des cheminées. Il ne vit que quelques heures : là où on le voit,
            c&apos;est là qu&apos;on l&apos;émet.
          </P>
          <Defiler />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, grille: true },
      contenu: (
        <>
          <Big>{d.jours} jours</Big>
          <H>de mesures, superposées en une seule image</H>
          <P>
            Du {date(d.debut)} au {date(d.fin)}. Les zones sans couleur sont sous {n(GRILLE.seuils[0])} {d.unite} ; la valeur médiane de la carte est
            de {n(d.med)} {d.unite}. Les villes s&apos;allument comme des braises.
          </P>
          <Legende items={leg} />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, grille: true },
      contenu: (
        <>
          {ratio && <Big tone="text-amber-300">× {fmt(ratio, 0)}</Big>}
          <H>
            Au-dessus de {top?.nom}, {ratio ? "plusieurs fois plus de NO₂ qu'au-dessus de la campagne" : "le maximum français"}
          </H>
          <ol className="mt-3 space-y-1 text-sm">
            {d.villes.map((v) => (
              <li key={v.nom} className="flex justify-between gap-3">
                <span>{v.nom}</span>
                <span className="tabular-nums text-amber-300">
                  {n(v.v)} {d.unite}
                </span>
              </li>
            ))}
            {d.campagne.map(
              (c) =>
                c.v != null && (
                  <li key={c.nom} className="flex justify-between gap-3 text-white/50">
                    <span>{c.nom}</span>
                    <span className="tabular-nums">
                      {n(c.v)} {d.unite}
                    </span>
                  </li>
                ),
            )}
          </ol>
          <p className="mt-2 text-xs text-white/40">Moyenne des mailles dans un carré d&apos;environ 10 km autour du centre-ville.</p>
        </>
      ),
    },
    {
      etape: { vue: PARIS, grille: true },
      contenu: (
        <>
          <H>L&apos;Île-de-France, vue de l&apos;espace</H>
          <P>
            Autour de Paris, la tache déborde largement sur la banlieue et suit les grands axes. En ville, la première source d&apos;oxydes
            d&apos;azote, c&apos;est le trafic routier, et surtout les moteurs diesel.
          </P>
          <P>
            Le satellite mesure toute la colonne d&apos;air, pas ce que l&apos;on respire au bord de la route. Au pied des grands axes, les
            stations au sol mesurent des concentrations bien plus fortes qu&apos;en fond urbain.
          </P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, grille: true, couches: { ind: null }, halo: "ind" },
      contenu: (
        <>
          <Big tone="text-orange-300">{n(d.noxTot)} t</Big>
          <H>d&apos;oxydes d&apos;azote déclarés par {n(d.indN)} sites industriels</H>
          <P>Les plus gros émetteurs déclarés au registre national{d.annee ? ` en ${d.annee}` : ""} :</P>
          <ol className="mt-3 space-y-1 text-sm">
            {d.topNox.map((x, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="truncate">
                  {x.nom} <span className="text-white/35">{x.commune}</span>
                </span>
                <span className="shrink-0 tabular-nums text-orange-300">{n(x.t)} t</span>
              </li>
            ))}
          </ol>
          <P>Aciéries, centrales thermiques (dont celles des îles d&apos;outre-mer, hors de cette carte), raffineries, cimenteries.</P>
        </>
      ),
    },
    ...(italie
      ? [
          {
            etape: { vue: LARGE, grille: true },
            contenu: (
              <>
                <H>La maille la plus chargée n&apos;est pas en France</H>
                <P>
                  Elle est en plaine du Pô, autour de Milan : {n(d.maxPt.v)} {d.unite}. Coincée entre les Alpes et l&apos;Apennin, l&apos;air
                  y stagne. La pollution n&apos;a pas de frontière, mais le relief compte autant que les émissions.
                </P>
              </>
            ),
          },
        ]
      : []),
    {
      etape: { vue: FRANCE, grille: true },
      contenu: (
        <>
          <H>Pourquoi c&apos;est important</H>
          <Sens ancre="no2">
            Le NO₂ irrite les bronches et aggrave l&apos;asthme. Santé publique France lui attribue environ 7 000 décès par an
            (2016-2019). L&apos;OMS recommande de ne pas dépasser 10 µg/m³ en moyenne annuelle ; la limite européenne passera de 40 à 20
            µg/m³ en 2030.
          </Sens>
          <P>
            La vue Air de la carte montre les concentrations au sol, heure par heure, et les stations de mesure officielles près de chez vous.
          </P>
          <Link
            href="/?vue=air"
            className="mt-4 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm text-white/85 ring-1 ring-white/10 hover:bg-white/15"
          >
            Ouvrir la vue Air →
          </Link>
          <div className="mt-5">
            <ShareBar
              title="Dioxyde d'azote : ce que le satellite voit au-dessus des villes · Pollutions+"
              text={`Vu de l'espace, il y a ${ratio ? `${fmt(ratio, 0)} fois` : "bien"} plus de NO₂ au-dessus de ${top?.nom ?? "la ville"} qu'au-dessus de la campagne. La carte :`}
              path="/recits/air-no2"
            />
          </div>
          <Sources>
            Sources : NO₂ troposphérique, contient des données Copernicus Sentinel-5P (TROPOMI) modifiées ; registre français des émissions polluantes (IREP, Géorisques) ;
            Santé publique France (évaluation 2021) ; OMS, lignes directrices 2021 ; directive (UE) 2024/2881.
          </Sources>
          <Suite sauf="/recits/air-no2" />
        </>
      ),
    },
  ];

  return (
    <RecitPage path="/recits/air-no2">
      <Recit blocs={blocs} couches={couches} grille={GRILLE} accent="bg-teal-300" />
    </RecitPage>
  );
}
