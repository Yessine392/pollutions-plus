import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CommuneSearch } from "@/components/usages/CommuneSearch";
import { type Bloc, Recit } from "@/components/usages/Recit";
import { Barres, Big, Defiler, Eyebrow, H, Legende, P, RecitPage, Sens, Sources, Suite, Titre } from "@/components/usages/RecitUi";
import { ShareBar } from "@/components/usages/ShareBar";
import { type Couche, FRANCE } from "@/lib/recit-types";
import { recitNuit } from "@/lib/recits";

export const metadata: Metadata = {
  title: "La nuit revient : la France qui éteint ses lumières · Pollutions+",
  description:
    "Un récit en carte : la lumière nocturne des communes françaises vue par satellite depuis 2014, l'hiver où des milliers de villages ont éteint leurs rues, et ce que le satellite ne voit pas.",
  alternates: { canonical: "/recits/nuit" },
};

const n = (v: number) => v.toLocaleString("fr-FR");
const pc = (v: number) => `${v > 0 ? "+" : "−"} ${Math.abs(v)} %`;
const PARIS = { center: [2.4, 48.8] as [number, number], zoom: 7.7 };
const AVANT = "#7c8db5";
const HIVER = "#5cc8ff";
const APRES = "#c4a5ff";

export default async function Page() {
  const d = await recitNuit();
  if (!d) notFound();
  const [debut, fin] = [d.annees[0], d.annees[d.annees.length - 1]];
  const eteintes = d.villes.slice(0, 5);
  const allumees = d.villes.slice(-3).reverse();
  const reperes = [...eteintes, ...allumees].map((v): [number, number, string, string] => [v.lon, v.lat, v.nom, pc(v.evol)]);

  const couches: Couche[] = [
    { id: "ext", pts: d.extPts, seuils: [2021, 2022], couleurs: [AVANT, HIVER, APRES], fort: 9999, taille: 1.05 },
    { id: "ral", pts: d.ralPts, seuils: [], couleurs: ["#ffb454"], fort: 0, taille: 0.8 },
  ];

  const blocs: Bloc[] = [
    {
      etape: { vue: FRANCE, rendu: "nuit" },
      contenu: (
        <>
          <Eyebrow tone="text-yellow-200/80">Récit · Nuit</Eyebrow>
          <Titre>La nuit revient</Titre>
          <P>
            Chaque nuit, un satellite survole la France endormie et mesure la lumière qui s&apos;en échappe. Depuis {debut}, il voit le pays
            s&apos;assombrir.
          </P>
          <P>C&apos;est l&apos;une des rares pollutions qui s&apos;arrêtent dès qu&apos;on appuie sur un interrupteur.</P>
          <Defiler />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "nuit" },
      contenu: (
        <>
          <Big tone="text-yellow-200">{pc(d.evol)}</Big>
          <H>de lumière en cœur de nuit entre {debut} et {fin}</H>
          <P>
            En or, la lumière qui reste. En bleu, celle qui a disparu depuis {debut}. Chaque point est une part de la lumière d&apos;une
            commune, posée au hasard à l&apos;intérieur de ses limites.
          </P>
          <Barres
            annees={d.annees}
            valeurs={d.parAn}
            couleur={(a) => (a >= 2023 ? "#5b8def" : "#f5c451")}
            texte={(v) => String(v)}
            titre={`Lumière vue du ciel, ${debut} = 100`}
          />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "nuit", force: 0.35, couches: { ext: null } },
      contenu: (
        <>
          <Big tone="text-sky-300">{n(d.extinctions)}</Big>
          <H>communes ont éteint leurs rues en cœur de nuit</H>
          <P>
            C&apos;est ce que détecte l&apos;algorithme du Cerema, sur {n(d.suivies)} communes assez lumineuses pour être suivies. En 2022,
            le prix de l&apos;énergie s&apos;envole : {n(d.hiver)} communes éteignent entre septembre et décembre seulement.
          </P>
          <Legende
            items={[
              [AVANT, "extinction avant 2022"],
              [HIVER, "en 2022"],
              [APRES, "depuis 2023"],
            ]}
          />
          <P>{n(d.partielles)} communes ont réduit ou rénové leur éclairage, parfois en plus d&apos;une extinction.</P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "nuit", force: 0.35, couches: { ral: null } },
      contenu: (
        <>
          <Big tone="text-amber-300">{n(d.rallumages)}</Big>
          <H>ont rallumé depuis</H>
          <P>
            Le mouvement tient. {n(d.extinctions - d.rallumages)} communes continuent d&apos;éteindre d&apos;après le satellite, et{" "}
            {n(Math.round(d.habitants / 1e5) / 10)} millions de personnes y habitent.
          </P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "nuit", reperes },
      contenu: (
        <>
          <H>Les grandes villes ne vont pas au même pas</H>
          <P>Évolution de la lumière entre {debut} et {fin}, parmi les villes de plus de 100 000 habitants de l&apos;Hexagone :</P>
          <ul className="mt-3 space-y-1 text-sm">
            {[...eteintes, ...allumees].map((v, i) => (
              <li key={v.code} className={`flex justify-between gap-3 ${i === eteintes.length ? "border-t border-white/10 pt-2" : ""}`}>
                <Link href={`/commune/${v.code}`} className="hover:text-yellow-200">
                  {v.nom} <span className="text-white/35">{v.code.slice(0, 2)}</span>
                  {v.ext && <span className="ml-2 text-xs text-sky-300">extinction totale détectée</span>}
                </Link>
                <span className={`tabular-nums ${i < eteintes.length ? "text-sky-300" : "text-amber-300"}`}>{pc(v.evol)}</span>
              </li>
            ))}
          </ul>
        </>
      ),
    },
    {
      etape: { vue: PARIS, rendu: "nuit" },
      contenu: (
        <>
          <Big tone="text-yellow-200">{d.idfLumiere} %</Big>
          <H>de la lumière de l&apos;Hexagone vient d&apos;Île-de-France</H>
          <P>La région n&apos;occupe que {d.idfSurface} % du territoire. Les communes les plus lumineuses du pays y sont, dans l&apos;ordre :</P>
          <ol className="mt-3 list-inside list-decimal space-y-1 text-sm">
            {d.vives.map((v) => (
              <li key={v.code}>
                <Link href={`/commune/${v.code}`} className="hover:text-yellow-200">
                  {v.nom} <span className="text-white/35">{v.code.slice(0, 2)}</span>
                </Link>
              </li>
            ))}
          </ol>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "nuit", force: 0.7 },
      contenu: (
        <>
          <H>Ce que le satellite ne voit pas</H>
          <P>
            Il passe au milieu de la nuit : les vitrines et les rues éclairées en soirée lui échappent. Et il est aveugle à la lumière bleue,
            que les LED blanches émettent en quantité. Remplacer une vieille lampe orange par une LED peut donc faire baisser la mesure sans
            que la rue soit plus sombre.
          </P>
          <P>
            Une partie de la baisse vient sans doute de là. Des observateurs du ciel, dans le monde entier, voient même disparaître les
            étoiles : pour eux, le ciel s&apos;est éclairci de 9,6 % par an en moyenne entre 2011 et 2022.
          </P>
          <Sens ancre="lumiere">
            64 % des invertébrés et 28 % des vertébrés vivent au moins en partie la nuit. Pour nous, la lumière bleue du soir dérègle
            l&apos;horloge biologique et le sommeil.
          </Sens>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, rendu: "nuit" },
      contenu: (
        <>
          <H>Et chez vous, voit-on les étoiles ?</H>
          <P>
            La lumière a baissé de moitié ou plus dans {n(d.moitie)} communes, sur {n(d.comparees)} assez lumineuses pour être comparées. Elle
            a augmenté dans {n(d.hausse)}. La carte dit où se situe la vôtre.
          </P>
          <div className="mt-5">
            <CommuneSearch />
          </div>
          <Link
            href="/?vue=territoire&p=lumiere-ext"
            className="mt-4 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm text-white/85 ring-1 ring-white/10 hover:bg-white/15"
          >
            Voir qui éteint sur la carte →
          </Link>
          <div className="mt-5">
            <ShareBar
              title="La nuit revient · Pollutions+"
              text={`${n(d.extinctions)} communes françaises ont éteint leurs rues en cœur de nuit. Vue du ciel, la lumière a baissé de ${Math.abs(d.evol)} % depuis ${debut}. La carte :`}
              path="/recits/nuit"
            />
          </div>
          <Sources>
            Sources : Cerema, avec DarkSkyLab et l&apos;OFB, cartographie nationale des pratiques d&apos;éclairage nocturne (satellite VIIRS,{" "}
            {debut} à {fin}). Total national : radiance moyenne de chaque commune multipliée par sa surface. Les extinctions sont des
            détections probables, pas des déclarations des mairies. Ciel mondial : Kyba et al., Science, 2023. Vie nocturne : centre de
            ressources Trame verte et bleue.
          </Sources>
          <Suite sauf="/recits/nuit" />
        </>
      ),
    },
  ];

  return (
    <RecitPage path="/recits/nuit">
      <Recit blocs={blocs} couches={couches} rendus={["nuit"]} accent="bg-yellow-200" />
    </RecitPage>
  );
}
