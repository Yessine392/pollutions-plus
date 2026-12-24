import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CommuneSearch } from "@/components/usages/CommuneSearch";
import { type Bloc, Recit } from "@/components/usages/Recit";
import { Barres, Big, Defiler, Eyebrow, H, Legende, P, RecitPage, Sens, Sources, Suite, Titre } from "@/components/usages/RecitUi";
import { ShareBar } from "@/components/usages/ShareBar";
import { ARTIF_BLOCS } from "@/lib/papier";
import { type Couche, FRANCE } from "@/lib/recit-types";
import { recitSols } from "@/lib/recits";

export const metadata: Metadata = {
  title: "Quand les champs deviennent villes : les sols consommés · Pollutions+",
  description:
    "Un récit en carte : les champs, prairies et forêts urbanisés en France depuis 2011, pour quoi faire, à quel rythme, et ces communes qui s'étendent alors qu'elles perdent des habitants.",
  alternates: { canonical: "/recits/sols" },
};

const n = (v: number) => v.toLocaleString("fr-FR");
const TOULOUSE = { center: [1.44, 43.75] as [number, number], zoom: 7.5 };
const PARTS = [
  ["hab", "logements", "#e9906a"],
  ["act", "entrepôts, usines, bureaux, commerces", "#d6b46a"],
  ["infra", "routes et voies ferrées", "#94a3b8"],
  ["autre", "usage mixte ou inconnu", "#64748b"],
] as const;

export default async function Page() {
  const d = await recitSols();
  if (!d) notFound();
  const debut = d.annees[0];
  const hauteGaronne = d.deps.find((x) => x.code === "31");
  const couches: Couche[] = [{ id: "moins", pts: d.moinsPts, seuils: [5, 20], couleurs: ["#7c6a9c", "#c084fc", "#f5d0fe"], fort: 20 }];

  const blocs: Bloc[] = [
    {
      etape: { vue: FRANCE, rendu: "artif-sombre" },
      contenu: (
        <>
          <Eyebrow tone="text-orange-300/80">Récit · Sols</Eyebrow>
          <Titre>Quand les champs deviennent villes</Titre>
          <P>
            Un lotissement au bout du village, un entrepôt près de l&apos;échangeur, une route pour les relier. Pris un par un, ces chantiers
            se remarquent à peine. Sur cette carte, on les a empilés.
          </P>
          <Defiler />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "artif-sombre" },
      contenu: (
        <>
          <Big tone="text-orange-300">{n(d.ha)}</Big>
          <H>hectares de champs, de prairies et de forêts urbanisés depuis {debut}</H>
          <P>
            C&apos;est {d.paris} fois la surface de Paris. Ici, chaque bloc vaut dix hectares : plus la pile est haute, plus la ville a avancé.
          </P>
          <Legende
            items={[
              [ARTIF_BLOCS.sombre[0], "peu de sol consommé alentour"],
              [ARTIF_BLOCS.sombre[2], "environ 1 % du sol, à 15 km à la ronde"],
              [ARTIF_BLOCS.sombre[5], "4 % ou plus"],
            ]}
          />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "artif-sombre", force: 0.6 },
      contenu: (
        <>
          <Big tone="text-orange-300">{d.parJour} ha</Big>
          <H>par jour en {d.derniere}</H>
          <P>
            Le rythme ralentit : {n(d.der)} hectares en {d.derniere}, le plus bas depuis {debut}. La loi demande de diviser par deux, entre 2021
            et 2031, la moyenne des dix années précédentes. Depuis 2021, la baisse est de {d.baisse21} % en moyenne, et de {d.baisseDer} %
            pour la seule année {d.derniere}.
          </P>
          <Barres
            annees={d.annees}
            valeurs={d.annuel}
            couleur={(a) => (a >= 2021 ? "#e9906a" : "#8a6f62")}
            texte={(v) => `${n(v)} ha`}
            titre="Hectares consommés chaque année"
            repere={{ v: d.cible, label: `objectif moyen 2021-2031 : ${n(d.cible)} ha` }}
          />
          <P>Le Cerema y voit aussi l&apos;effet de la chute des mises en chantier depuis 2020. Reste à savoir si la baisse durera.</P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "artif-sombre", force: 0.6 },
      contenu: (
        <>
          <Big tone="text-orange-300">{d.parts.hab} %</Big>
          <H>pour se loger</H>
          <P>L&apos;habitat prend l&apos;essentiel, loin devant l&apos;activité économique et les routes.</P>
          <div className="mt-4 flex h-4 overflow-hidden rounded-full" aria-hidden>
            {PARTS.map(([k, , c]) => (
              <span key={k} style={{ width: `${d.parts[k]}%`, background: c }} />
            ))}
          </div>
          <Legende items={PARTS.map(([k, l, c]) => [c, `${l} : ${d.parts[k]} %`])} />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "artif-sombre", force: 0.25, couches: { moins: null } },
      contenu: (
        <>
          <Big tone="text-fuchsia-300">{n(d.moinsN)}</Big>
          <H>communes s&apos;étendent en perdant des habitants</H>
          <P>
            Entre les recensements de 2011 et de 2022, leur population a baissé. Elles ont pourtant urbanisé {n(d.moinsHa)} hectares, soit{" "}
            {d.moinsPart} % de tout ce que le pays a consommé sur ces années.
          </P>
          <P>Des ménages plus petits demandent plus de logements, même à population stable, et une zone d&apos;activité ne compte pas ses habitants.</P>
          <Legende
            items={[
              ["#7c6a9c", "1 à 5 hectares consommés (moins : non dessiné)"],
              ["#c084fc", "5 à 20 hectares"],
              ["#f5d0fe", "plus de 20 hectares"],
            ]}
          />
        </>
      ),
    },
    {
      etape: { vue: TOULOUSE, rendu: "artif-sombre" },
      contenu: (
        <>
          <H>Autour des grandes villes, des montagnes</H>
          {hauteGaronne && (
            <P>
              Au centre de la carte, Toulouse. Les piles les plus claires, là où la plus grande part du sol a été consommée, débordent
              largement de la ville. La Haute-Garonne a perdu {n(hauteGaronne.ha)} hectares depuis {debut}.
            </P>
          )}
          <p className="mt-4 text-sm text-white/55">Les départements qui ont le plus consommé :</p>
          <ol className="mt-1 space-y-1 text-sm">
            {d.deps.map((x) => (
              <li key={x.code} className="flex justify-between gap-3">
                <span>{x.nom}</span>
                <span className="tabular-nums text-orange-300">{n(x.ha)} ha</span>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-white/55">Et les communes, outre-mer compris :</p>
          <ol className="mt-1 space-y-1 text-sm">
            {d.top.slice(0, 5).map((x) => (
              <li key={x.code} className="flex justify-between gap-3">
                <Link href={`/commune/${x.code}`} className="hover:text-orange-300">
                  {x.nom} <span className="text-white/35">{x.code.startsWith("97") ? x.code.slice(0, 3) : x.code.slice(0, 2)}</span>
                </Link>
                <span className="tabular-nums text-orange-300">{n(x.ha)} ha</span>
              </li>
            ))}
          </ol>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "artif-sombre", force: 0.6 },
      contenu: (
        <>
          <Big tone="text-orange-300">{n(d.ocs)} %</Big>
          <H>du sol français est déjà artificialisé</H>
          <P>
            Près de la moitié de cette surface, soit {n(d.imp)} % du pays, est imperméable : toits, bitume, béton. Le reste
            comprend les pelouses, les jardins et les sols tassés.
          </P>
          <Sens ancre="artif">
            Un sol imperméable n&apos;absorbe plus la pluie, et les crues gonflent plus vite. Un sol vivant filtre l&apos;eau, stocke du
            carbone et nourrit. Le refaire est long et coûteux.
          </Sens>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "artif-sombre" },
      contenu: (
        <>
          <H>Et dans votre commune ?</H>
          <P>
            La fiche de votre commune donne les hectares consommés année après année, leur usage, et la part du sol déjà imperméable.
          </P>
          <div className="mt-5">
            <CommuneSearch />
          </div>
          <Link
            href="/?vue=territoire&p=artif"
            className="mt-4 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm text-white/85 ring-1 ring-white/10 hover:bg-white/15"
          >
            Survoler les piles sur la carte →
          </Link>
          <div className="mt-5">
            <ShareBar
              title="Quand les champs deviennent villes · Pollutions+"
              text={`${n(d.ha)} hectares de champs et de forêts urbanisés en France depuis ${debut}, soit ${d.paris} fois Paris. La carte :`}
              path="/recits/sols"
            />
          </div>
          <Sources>
            Sources : Cerema, consommation d&apos;espaces naturels, agricoles et forestiers {debut}-{d.derniere} (fichiers fonciers), outre-mer
            compris ; la carte montre l&apos;Hexagone et la Corse. Un espace consommé n&apos;est pas entièrement bétonné, et les centrales
            solaires au sol sont comptées. Population : Insee, 2011 et 2022. Sol artificialisé et imperméable : IGN, OCS GE, via Mon Diagnostic
            Artificialisation.
          </Sources>
          <Suite sauf="/recits/sols" />
        </>
      ),
    },
  ];

  return (
    <RecitPage path="/recits/sols">
      <Recit blocs={blocs} couches={couches} rendus={["artif-sombre"]} accent="bg-orange-300" />
    </RecitPage>
  );
}
