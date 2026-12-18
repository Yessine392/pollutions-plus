import type { Metadata } from "next";
import Link from "next/link";
import { CommuneSearch } from "@/components/usages/CommuneSearch";
import { type Bloc, Recit } from "@/components/usages/Recit";
import { Big, Defiler, Eyebrow, H, Legende, P, RecitPage, Sens, Sources, Suite, Titre } from "@/components/usages/RecitUi";
import { ShareBar } from "@/components/usages/ShareBar";
import { fmt } from "@/lib/pollutants";
import { type Couche, FRANCE } from "@/lib/recit-types";
import { recitPesticides } from "@/lib/recits";

export const metadata: Metadata = {
  title: "Pesticides : les vignobles en tête des achats, le glyphosate dans les rivières · Pollutions+",
  description:
    "Un récit en carte : les pesticides achetés par code postal en France, les grands crus en tête par hectare, le glyphosate et l'AMPA dans les rivières et les pesticides dans l'eau du robinet.",
  alternates: { canonical: "/recits/pesticides" },
};

const n = (v: number) => v.toLocaleString("fr-FR");
const t = (kg: number) => n(Math.round(kg / 1000));
// Codes postaux de villages viticoles connus, pour nommer l'appellation quand ils sont dans le haut du classement
const CRUS: Record<string, string> = {
  "34850": "Picpoul de Pinet",
  "33330": "Saint-Émilion",
  "84230": "Châteauneuf-du-Pape",
  "69910": "Morgon",
  "69115": "Chiroubles",
  "51200": "Épernay",
  "21590": "Santenay",
  "33180": "Saint-Estèphe",
  "33500": "Pomerol",
  "68630": "les villages d'Alsace",
  "68980": "les villages d'Alsace",
};
const LIBOURNAIS = { center: [-0.2, 44.93] as [number, number], zoom: 8.6 };
const CHAMPAGNE = { center: [4.0, 49.1] as [number, number], zoom: 8.1 };

function Top({ items }: { items: { nom: string; plus: number; kgkm2: number }[] }) {
  return (
    <ol className="mt-3 space-y-1 text-sm">
      {items.map((x, i) => (
        <li key={i} className="flex justify-between gap-3">
          <span className="truncate">
            {x.nom}
            {x.plus > 0 && <span className="text-white/35"> et {x.plus} autre{x.plus > 1 ? "s" : ""}</span>}
          </span>
          <span className="shrink-0 tabular-nums text-amber-300">{n(Math.round(x.kgkm2))} kg/km²</span>
        </li>
      ))}
    </ol>
  );
}

export default async function Page() {
  const d = await recitPesticides();
  const crus = [
    ...new Set(
      d.top
        .slice(8, 20)
        .flatMap((x) => x.cp.split("+"))
        .map((cp) => CRUS[cp])
        .filter(Boolean),
    ),
  ];
  const pctGly = d.glyN ? Math.round((d.glyQ / d.glyN) * 100) : 0;
  const pctAmpa = d.ampaN ? Math.round((d.ampa01 / d.ampaN) * 100) : 0;
  const pctRob = d.robN ? Math.round((d.robOver / d.robN) * 1000) / 10 : 0;

  const couches: Couche[] = [
    { id: "achats", pts: d.pts, seuils: [50, 200, 500, 1000], couleurs: ["#334155", "#65a30d", "#facc15", "#f97316", "#f43f5e"], fort: 1000, taille: 1.3 },
    { id: "gly", pts: d.glyPts, seuils: [0, 0.1], couleurs: ["#334155", "#38bdf8", "#f43f5e"], fort: 0.1 },
  ];

  const blocs: Bloc[] = [
    {
      etape: { vue: FRANCE },
      contenu: (
        <>
          <Eyebrow tone="text-lime-300/80">Récit · Champs</Eyebrow>
          <Titre>Pesticides : ce que disent les registres de vente</Titre>
          <P>
            Chaque achat de pesticide agricole est déclaré, avec le code postal de l&apos;acheteur. Ces registres sont publics. Ils disent
            combien, quoi, et où : pas exactement où le produit est épandu, mais où siège l&apos;exploitation qui l&apos;achète.
          </P>
          <Defiler />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { achats: null } },
      contenu: (
        <>
          <Big tone="text-lime-300">{t(d.total[0])} t</Big>
          <H>
            de substances actives achetées en {d.annee ?? "un an"}
            {d.estime ? " (environ)" : ""}
          </H>
          <P>
            Dont {t(d.total[1])} tonnes classées cancérogènes, mutagènes ou toxiques pour la reproduction (CMR), et {t(d.total[2])} tonnes
            de glyphosate. Chaque point est un code postal, coloré par les kilos achetés par km² de territoire.
          </P>
          <Legende
            items={[
              ["#334155", "moins de 50 kg/km²"],
              ["#65a30d", "50 à 200 kg/km²"],
              ["#facc15", "200 à 500 kg/km²"],
              ["#f97316", "500 à 1 000 kg/km²"],
              ["#f43f5e", "plus de 1 000 kg/km²"],
            ]}
          />
          <p className="mt-3 text-xs text-white/40">Valeur médiane : {n(d.medKm2)} kg/km².</p>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { achats: 500 }, halo: "achats" },
      contenu: (
        <>
          <H>En tête, beaucoup de villages de vignoble</H>
          <P>Les codes postaux où l&apos;on achète le plus de pesticides par km² :</P>
          <Top items={d.top.slice(0, 8)} />
          {crus.length >= 3 && (
            <P>
              Plus bas dans les vingt premiers : {crus.join(", ")}. La liste se lit comme une carte des vins.
            </P>
          )}
          <P>
            La vigne est fragile face aux champignons (mildiou, oïdium). En 2019, une parcelle de vigne recevait en moyenne 18 traitements
            dans la saison, dont 14 fongicides, selon l&apos;enquête nationale sur les pratiques viticoles.
          </P>
          <p className="mt-2 text-xs text-white/40">
            Un très gros chiffre sur un petit code postal peut aussi venir d&apos;un acheteur unique (coopérative, prestataire) qui traite des
            parcelles ailleurs.
          </p>
        </>
      ),
    },
    {
      etape: { vue: LIBOURNAIS, couches: { achats: null }, halo: "achats" },
      contenu: (
        <>
          <H>Saint-Émilion, Pomerol, Libourne</H>
          <P>
            Dans un rayon de 15 km autour du Libournais, {n(d.libournais.n)} codes postaux ont acheté {t(d.libournais.kg)} tonnes de
            substances en un an.
          </P>
          <Top items={d.libournais.top.slice(0, 4)} />
        </>
      ),
    },
    {
      etape: { vue: CHAMPAGNE, couches: { achats: null }, halo: "achats" },
      contenu: (
        <>
          <H>La Champagne, entre Reims et Épernay</H>
          <P>
            Dans un rayon de 25 km, {n(d.champagne.n)} codes postaux : {t(d.champagne.kg)} tonnes. Les départements qui achètent le plus au
            total :{" "}
            {d.depsTop.slice(0, 4).map((x, k) => (
              <span key={x.code}>
                {k > 0 && ", "}
                <Link href={`/territoire/dep/${x.code}`} className="text-white hover:text-lime-300">
                  {x.nom}
                </Link>{" "}
                ({t(x.kg)} t)
              </span>
            ))}
            .
          </P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { gly: null }, halo: "gly" },
      contenu: (
        <>
          <Big tone="text-sky-300">{pctGly} %</Big>
          <H>des rivières surveillées contiennent du glyphosate</H>
          <P>
            Quantifié au moins une fois dans {n(d.glyQ)} points de rivière sur {n(d.glyN)} en deux ans ; {n(d.gly01)} ont dépassé 0,1 µg/L
            (en rouge). Son résidu, l&apos;AMPA, dépasse ce seuil dans {pctAmpa} % des points.
          </P>
          <Sens ancre="pesticides">
            0,1 µg/L, c&apos;est la limite par pesticide pour l&apos;eau du robinet. Ce n&apos;est pas un seuil de toxicité mais un seuil de
            qualité : la loi veut une eau potable presque sans pesticides. Une rivière n&apos;est pas de l&apos;eau du robinet, mais
            c&apos;est souvent là que l&apos;on puise.
          </Sens>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { achats: 1000 }, halo: "achats" },
      contenu: (
        <>
          <Big tone="text-rose-400">{n(d.robOver)}</Big>
          <H>communes ont eu une eau du robinet au-dessus de 0,5 µg/L de pesticides au total</H>
          <P>
            Sur {n(d.robN)} communes où le total des pesticides a été mesuré en un an ({fmt(pctRob, 1)} %). Ce sont souvent des résidus de
            produits anciens ou de dégradation, qui persistent bien après l&apos;épandage.
          </P>
          <h2 className="mt-6 text-xl font-semibold">Et chez vous ?</h2>
          <div className="mt-3">
            <CommuneSearch />
          </div>
          <div className="mt-5">
            <ShareBar
              title="Pesticides : les vignobles en tête des achats · Pollutions+"
              text={`${t(d.total[0])} tonnes de pesticides achetées en France en ${d.annee ?? "un an"}, les grands vignobles en tête par km². La carte :`}
              path="/recits/pesticides"
            />
          </div>
          <Sources>
            Sources : OFB, banque nationale des ventes de produits phytopharmaceutiques (BNV-D, achats {d.annee ?? ""} par code postal de
            l&apos;acheteur) ; Hub&apos;Eau, qualité des cours d&apos;eau et contrôle sanitaire de l&apos;eau potable (ARS). Traitements
            de la vigne : Agreste, enquête pratiques culturales en viticulture 2019.
          </Sources>
          <Suite sauf="/recits/pesticides" />
        </>
      ),
    },
  ];

  return (
    <RecitPage path="/recits/pesticides">
      <Recit blocs={blocs} couches={couches} accent="bg-lime-300" />
    </RecitPage>
  );
}
