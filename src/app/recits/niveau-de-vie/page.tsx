import type { Metadata } from "next";
import { CommuneSearch } from "@/components/usages/CommuneSearch";
import { type BlocMaisons, RecitMaisons } from "@/components/usages/RecitMaisons";
import { Defiler, Eyebrow, H, P, RecitPage, Sens, Sources, Suite, Titre } from "@/components/usages/RecitUi";
import { ShareBar } from "@/components/usages/ShareBar";
import LegendeToits from "@/components/usages/LegendeToits";
import { recitNiveauVie } from "@/lib/recits";

const title = "Qui vit à côté des usines ? Niveau de vie et pollution · Pollutions+";
const description =
  "Un récit en maisons : une pour 50 000 habitants, sur une France déformée selon sa population. Qui vit près d'un site Seveso, qui respire l'air le plus chargé, en ville et à la campagne.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/recits/niveau-de-vie" },
  openGraph: { title, description, url: "/recits/niveau-de-vie" },
  twitter: { title, description },
};

const pc = (v: number) => `${Math.round(v * 100)}\u00a0%`;

export default async function Page() {
  const d = await recitNiveauVie();
  const { usine, air } = d.parts;

  const blocs: BlocMaisons[] = [
    {
      scene: { genre: "carte", forme: "vraie" },
      contenu: (
        <>
          <Eyebrow tone="text-orange-300/80">Récit · Habitants</Eyebrow>
          <Titre>Qui vit à côté des usines ?</Titre>
          <P>Chaque maison compte pour 50 000 habitants. La couleur de son toit dit le niveau de vie de leur commune.</P>
          <LegendeToits bornes={d.bornes} />
          <P>Sur une carte ordinaire, les villes s&apos;entassent et les campagnes prennent toute la place.</P>
          <Defiler />
        </>
      ),
    },
    {
      scene: { genre: "carte", forme: "deformee" },
      contenu: (
        <>
          <H>Donnons la même place à chacun</H>
          <P>
            La France gonfle là où l&apos;on habite et se resserre ailleurs. L&apos;Île-de-France, le Nord et la vallée du Rhône prennent la
            place de leurs habitants.
          </P>
          <P>Une maison peut glisser de quelques rangs pour ne pas en recouvrir une autre.</P>
        </>
      ),
    },
    {
      scene: { genre: "carte", forme: "deformee", garder: "usine" },
      contenu: (
        <>
          <H>Une cheminée, un site Seveso</H>
          <P>
            Raffineries, dépôts, chimie : {d.sites.toLocaleString("fr-FR")} sites sont classés Seveso en métropole, parce qu&apos;un accident
            y serait grave. Restent ici les maisons des communes dont la mairie est à moins de 5 km de l&apos;un d&apos;eux.
          </P>
          <P>
            En Seine-Saint-Denis, c&apos;est le cas de {pc(d.seineSaintDenis.usine)} des habitants. Dans le Rhône, de {pc(d.rhone.modestes)} de
            ceux des communes les plus modestes, contre {pc(d.rhone.aises)} dans les plus aisées.
          </P>
        </>
      ),
    },
    {
      scene: { genre: "rangs", tri: "usine" },
      contenu: (
        <>
          <H>Rangeons-les par niveau de vie</H>
          <P>
            Cinq groupes de 13 millions d&apos;habitants, du plus modeste au plus aisé. En bas, avec leur cheminée, ceux qui vivent près
            d&apos;un site Seveso.
          </P>
          <P>
            <strong className="text-white">
              {pc(usine.tout[0])} chez les plus modestes, {pc(usine.tout[4])} chez les plus aisés.
            </strong>{" "}
            L&apos;écart reste le même quand on compare des communes de même taille et de même densité.
          </P>
        </>
      ),
    },
    {
      scene: { genre: "rangs", tri: "usine", separer: true },
      contenu: (
        <>
          <H>À la campagne, l&apos;écart s&apos;inverse</H>
          <P>
            En ville, la part baisse à chaque marche, de {pc(usine.ville[0])} à {pc(usine.ville[4])}. C&apos;est là que vivent {pc(d.ville[0])} des
            habitants du groupe le plus modeste.
          </P>
          <P>
            À la campagne, les sites sont rares, et ce sont les communes aisées qui en ont le plus souvent un à proximité :{" "}
            {pc(usine.campagne[4])}, contre {pc(usine.campagne[0])}.
          </P>
        </>
      ),
    },
    {
      scene: { genre: "rangs", tri: "air" },
      contenu: (
        <>
          <H>L&apos;air, lui, touche les deux bouts</H>
          <P>
            Le sol gris marque un air au-dessus du repère de l&apos;OMS pour le dioxyde d&apos;azote : {pc(air.tout[0])} des plus modestes,{" "}
            {pc(air.tout[2])} au milieu, {pc(air.tout[4])} des plus aisés.
          </P>
          <P>
            C&apos;est un effet de ville : les deux extrêmes y vivent plus souvent. Dans les Hauts-de-Seine, où {pc(d.hautsDeSeine.aises)} des
            habitants vivent dans une commune du groupe le plus aisé, {d.hautsDeSeine.air > 0.995 ? "tous" : pc(d.hautsDeSeine.air)}{" "}
            respirent un air au-dessus du repère.
          </P>
          <Sens ancre="no2">Le repère de l&apos;OMS est de 10 µg/m³ en moyenne sur l&apos;année. La limite légale en France est de 40, et passera à 20 en 2030.</Sens>
        </>
      ),
    },
    {
      scene: { genre: "carte", forme: "deformee", toits: [0, 4] },
      contenu: (
        <>
          <H>Ce que ces cartes ne disent pas</H>
          <P>
            <strong className="text-white">Un lien n&apos;est pas une cause.</strong> Les usines ont-elles fait baisser les loyers, ou se
            sont-elles installées près des quartiers ouvriers ? Ces données ne permettent pas de trancher.
          </P>
          <P>
            Le niveau de vie est celui de la commune entière, pas de chaque quartier. Vivre à 5 km d&apos;un site Seveso ne veut pas dire
            respirer ses rejets. Et {(d.sansNiveau * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % des habitants vivent dans
            une commune trop petite pour que l&apos;Insee la publie.
          </P>
          <P>Pour l&apos;eau du robinet, nous avons cherché le même lien avec les nitrates, les pesticides et les PFAS : il est nul ou très faible.</P>
        </>
      ),
    },
    {
      scene: { genre: "carte", forme: "deformee" },
      contenu: (
        <>
          <H>Et votre commune ?</H>
          <P>Sur la carte, chaque commune a sa maison. Sa fiche donne la qualité de l&apos;air et de l&apos;eau, et les sites autour.</P>
          <div className="mt-5">
            <CommuneSearch />
          </div>
          <div className="mt-5">
            <ShareBar
              title="Qui vit à côté des usines ? · Pollutions+"
              text={`${pc(usine.tout[0])} des habitants des communes les plus modestes vivent près d'un site Seveso, contre ${pc(usine.tout[4])} dans les plus aisées. La carte :`}
              path="/recits/niveau-de-vie"
            />
          </div>
          <Sources>
            Sources : Insee, Filosofi {d.annee} (niveau de vie médian de la commune) et grille de densité ; Ineris et Ecolab, NO₂ de fond, moyenne{" "}
            {d.air[0]}-{d.air[1]} ; Géorisques, sites Seveso ; geo.api.gouv.fr, population et mairies. Métropole seulement. Paris, Lyon et Marseille
            par arrondissement, avec le NO₂ de la ville entière. Les pourcentages sont calculés sur les habitants ; les maisons les arrondissent
            par paquets de 50 000.
          </Sources>
          <Suite sauf="/recits/niveau-de-vie" />
        </>
      ),
    },
  ];

  return (
    <RecitPage path="/recits/niveau-de-vie">
      <RecitMaisons blocs={blocs} parts={d.parts} />
    </RecitPage>
  );
}
