import type { Metadata } from "next";
import Link from "next/link";
import { CommuneSearch } from "@/components/usages/CommuneSearch";
import { type Bloc, Recit } from "@/components/usages/Recit";
import { Big, Defiler, Eyebrow, H, Legende, P, RecitPage, Sens, Sources, Suite, Titre } from "@/components/usages/RecitUi";
import { ShareBar } from "@/components/usages/ShareBar";
import { type Couche, FRANCE } from "@/lib/recit-types";
import { recitFriches } from "@/lib/recits";

export const metadata: Metadata = {
  title: "Friches industrielles et sols pollués : le sol se souvient · Pollutions+",
  description:
    "Un récit en carte : les anciens sites industriels recensés en France (CASIAS), les sols pollués suivis par l'État (ex-BASOL) et les secteurs d'information sur les sols, commune par commune.",
  alternates: { canonical: "/recits/friches" },
};

const n = (v: number) => v.toLocaleString("fr-FR");
const LYON = { center: [4.86, 45.75] as [number, number], zoom: 10.2 };

export default async function Page() {
  const d = await recitFriches();
  const pctCom = d.totalCom ? Math.round((d.communes / d.totalCom) * 100) : 0;
  const v = d.villes[0];

  const couches: Couche[] = [
    { id: "cas", pts: d.casPts, seuils: [0.5, 2, 10], couleurs: ["#3f3f46", "#a16207", "#f59e0b", "#fde68a"], fort: 10 },
    { id: "sols", pts: d.solPts, seuils: [1], couleurs: ["#94a3b8", "#f43f5e"], fort: 1, taille: 0.9 },
    { id: "sis", pts: d.sisPts, seuils: [], couleurs: ["#c084fc"], fort: 0, taille: 0.8 },
  ];

  const blocs: Bloc[] = [
    {
      etape: { vue: FRANCE },
      contenu: (
        <>
          <Eyebrow tone="text-amber-300/80">Récit · Sols</Eyebrow>
          <Titre>Le sol se souvient</Titre>
          <P>
            Une usine ferme, un garage disparaît, une station-service est rasée. On construit des logements, une école, un jardin. Ce que
            l&apos;activité a laissé dans le sol, lui, reste.
          </P>
          <P>L&apos;État tient l&apos;inventaire de ces lieux. Il est public, mais on le regarde rarement.</P>
          <Defiler />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { cas: null } },
      contenu: (
        <>
          <Big tone="text-amber-300">{n(d.total)}</Big>
          <H>anciens sites industriels et activités de service recensés</H>
          <P>
            Usines, ateliers, dépôts de carburant, garages, pressings, décharges : l&apos;inventaire historique CASIAS en compte dans{" "}
            {n(d.communes)} communes, soit {pctCom} % des communes de France. Chaque point est une commune, colorée par le nombre de sites
            au km².
          </P>
          <Legende
            items={[
              ["#3f3f46", "moins de 0,5 site par km²"],
              ["#a16207", "0,5 à 2"],
              ["#f59e0b", "2 à 10"],
              ["#fde68a", "plus de 10 sites par km²"],
            ]}
          />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { cas: 2 }, halo: "cas" },
      contenu: (
        <>
          <H>Les villes, d&apos;abord</H>
          <P>Les communes qui comptent le plus d&apos;anciens sites :</P>
          <ol className="mt-3 space-y-1 text-sm">
            {d.villes.slice(0, 7).map((x) => (
              <li key={x.code} className="flex justify-between gap-3">
                <Link href={`/commune/${x.code}`} className="hover:text-amber-300">
                  {x.nom} <span className="text-white/35">{x.code.slice(0, 2)}</span>
                </Link>
                <span className="tabular-nums text-amber-300">{n(x.n)} sites</span>
              </li>
            ))}
          </ol>
          {v && (
            <P>
              À {v.nom}, cela fait {n(Math.round(v.n / v.km2))} anciens sites par km² en moyenne : des siècles d&apos;histoire industrielle
              sous les quartiers d&apos;aujourd&apos;hui.
            </P>
          )}
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { sols: null }, halo: "sols" },
      contenu: (
        <>
          <Big tone="text-rose-400">{n(d.sols)}</Big>
          <H>sites où l&apos;État constate ou suspecte une pollution des sols</H>
          <P>
            Ici, ce n&apos;est plus un inventaire historique : ce sont des dossiers ouverts par l&apos;administration. {n(d.statuts.enCours)}{" "}
            sont encore en cours de traitement ou de surveillance (en rouge), {n(d.statuts.cloturee)} sont clôturés (en gris).
          </P>
          <p className="mt-4 text-sm text-white/55">Ce qu&apos;on y trouve le plus souvent :</p>
          <ul className="mt-1 space-y-1 text-sm">
            {d.polluants.slice(0, 6).map(([p, k]) => (
              <li key={p} className="flex justify-between gap-3">
                <span>{p}</span>
                <span className="tabular-nums text-white/60">{n(k)} sites</span>
              </li>
            ))}
          </ul>
        </>
      ),
    },
    {
      etape: { vue: LYON, couches: { cas: null, sols: null, sis: null } },
      contenu: (
        <>
          <H>Lyon et Villeurbanne, à la loupe</H>
          <P>
            En fond, la densité d&apos;anciens sites par commune. En rouge, les pollutions encore suivies ; en violet, les secteurs
            d&apos;information sur les sols. Les anciens quartiers ouvriers, le couloir de la chimie au sud : la carte raconte deux siècles
            d&apos;industrie.
          </P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { sis: null } },
      contenu: (
        <>
          <Big tone="text-violet-300">{n(d.sis)}</Big>
          <H>secteurs d&apos;information sur les sols</H>
          <P>
            Des terrains que l&apos;État sait pollués. Avant d&apos;y construire, de changer leur usage ou de les vendre, il faut le dire et,
            pour un projet, faire étudier le sol. Parmi eux, au moins {n(d.usinesGaz)} anciennes usines à gaz, qui ont éclairé les villes
            au XIX<sup>e</sup> siècle et laissé goudrons et hydrocarbures derrière elles.
          </P>
          <Sens ancre="sols">
            Un ancien site recensé n&apos;est pas forcément pollué, et un sol pollué n&apos;est pas forcément dangereux : tout dépend de ce
            qu&apos;on en fait. Le risque vient surtout du contact avec la terre, des légumes du potager et des vapeurs qui remontent dans
            les bâtiments.
          </Sens>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { cas: 10, sols: 1 }, halo: "sols" },
      contenu: (
        <>
          <H>Et sous vos pieds ?</H>
          <P>
            La fiche de votre commune liste les sols pollués à moins de 3 km. La vue Territoire de la carte montre les anciens sites commune
            par commune.
          </P>
          <div className="mt-5">
            <CommuneSearch />
          </div>
          <Link
            href="/?vue=territoire&p=casias"
            className="mt-4 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm text-white/85 ring-1 ring-white/10 hover:bg-white/15"
          >
            Ouvrir la vue Territoire →
          </Link>
          <div className="mt-5">
            <ShareBar
              title="Friches industrielles et sols pollués · Pollutions+"
              text={`${n(d.total)} anciens sites industriels recensés en France, ${n(d.statuts.enCours)} pollutions des sols encore suivies. La carte :`}
              path="/recits/friches"
            />
          </div>
          <Sources>
            Sources : Géorisques (BRGM, ministère de la Transition écologique) : carte des anciens sites industriels et activités de service
            (CASIAS), information de l&apos;administration sur les sites pollués (ex-BASOL), secteurs d&apos;information sur les sols (SIS).
          </Sources>
          <Suite sauf="/recits/friches" />
        </>
      ),
    },
  ];

  return (
    <RecitPage path="/recits/friches">
      <Recit blocs={blocs} couches={couches} accent="bg-amber-300" />
    </RecitPage>
  );
}
