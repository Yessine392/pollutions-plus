import type { Metadata } from "next";
import Link from "next/link";
import { CommuneSearch } from "@/components/usages/CommuneSearch";
import { type Bloc, Recit } from "@/components/usages/Recit";
import { Big, Defiler, Eyebrow, H, Legende, P, RecitPage, Sens, Sources, Suite, Titre } from "@/components/usages/RecitUi";
import { ShareBar } from "@/components/usages/ShareBar";
import { fmt } from "@/lib/pollutants";
import { type Couche, FRANCE } from "@/lib/recit-types";
import { recitNitrates } from "@/lib/recits";

export const metadata: Metadata = {
  title: "Nitrates : la Bretagne, les grandes plaines et l'eau du robinet · Pollutions+",
  description:
    "Un récit en carte : les nitrates des engrais et des lisiers dans les rivières bretonnes, les nappes phréatiques et l'eau du robinet des grandes plaines céréalières, commune par commune.",
  alternates: { canonical: "/recits/nitrates" },
};

const n = (v: number) => v.toLocaleString("fr-FR");
const BZH = { center: [-3.0, 48.15] as [number, number], zoom: 7.1 };
const PLAINES = { center: [3.3, 49.0] as [number, number], zoom: 6.4 };

export default async function Page() {
  const d = await recitNitrates();
  const ratio = d.medFr ? d.medBzh / d.medFr : 0;
  const pctBzh25 = d.rivBzhN ? Math.round((d.rivBzh25 / d.rivBzhN) * 100) : 0;
  const pctFr25 = d.rivN ? Math.round((d.rivOver25 / d.rivN) * 100) : 0;
  const pctNap50 = d.napN ? Math.round((d.nap50 / d.napN) * 1000) / 10 : 0;

  const couches: Couche[] = [
    { id: "riv", pts: d.rivPts, seuils: [10, 25, 50], couleurs: ["#334155", "#38bdf8", "#fbbf24", "#f43f5e"], fort: 40 },
    { id: "nap", pts: d.napPts, seuils: [10, 25, 50], couleurs: ["#334155", "#a78bfa", "#fbbf24", "#f43f5e"], fort: 50 },
    { id: "rob", pts: d.robPts, seuils: [50], couleurs: ["#fbbf24", "#f43f5e"], fort: 50, taille: 1.2 },
  ];
  const legRiv: [string, string][] = [
    ["#334155", "10 mg/L ou moins"],
    ["#38bdf8", "de 10 à 25 mg/L"],
    ["#fbbf24", "de 25 à 50 mg/L"],
    ["#f43f5e", "plus de 50 mg/L"],
  ];

  const blocs: Bloc[] = [
    {
      etape: { vue: FRANCE },
      contenu: (
        <>
          <Eyebrow tone="text-sky-300/80">Récit · Eau</Eyebrow>
          <Titre>Nitrates : l&apos;engrais qui coule de source</Titre>
          <P>
            Les nitrates viennent surtout des engrais azotés et des effluents d&apos;élevage épandus sur les champs. Ce que les cultures
            n&apos;absorbent pas part avec la pluie : dans les rivières, puis dans les nappes, puis au robinet.
          </P>
          <P>On a suivi le trajet avec les analyses officielles publiées en open data. Ce n&apos;est pas qu&apos;une histoire bretonne.</P>
          <Defiler />
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { riv: null } },
      contenu: (
        <>
          <Big tone="text-sky-300">{n(d.rivN)}</Big>
          <H>points de rivière analysés depuis deux ans</H>
          <P>
            Chaque point est une station de mesure, colorée par la teneur moyenne en nitrates. Dans {pctFr25} % d&apos;entre elles, la
            moyenne dépasse 25 mg/L, la moitié de la limite de l&apos;eau potable.
          </P>
          <Legende items={legRiv} />
        </>
      ),
    },
    {
      etape: { vue: BZH, couches: { riv: null }, halo: "riv" },
      contenu: (
        <>
          <Big tone="text-amber-300">× {fmt(ratio, 1)}</Big>
          <H>La rivière bretonne type est nettement plus chargée que la moyenne</H>
          <P>
            Teneur moyenne médiane : {fmt(d.medBzh, 1)} mg/L dans les {n(d.rivBzhN)} stations de Bretagne, contre {fmt(d.medFr, 1)} mg/L
            pour l&apos;ensemble de la France. {pctBzh25} % des stations bretonnes dépassent 25 mg/L en moyenne.
          </P>
          <P>
            C&apos;est ce surplus d&apos;azote qui nourrit les marées d&apos;algues vertes sur les plages. Il agit bien en dessous de
            50 mg/L : la limite de l&apos;eau potable n&apos;est pas un seuil écologique.
          </P>
          {d.piresRivBzh.length > 0 && (
            <>
              <p className="mt-4 text-sm text-white/55">Pics les plus élevés mesurés en Bretagne :</p>
              <ol className="mt-1 space-y-1 text-sm">
                {d.piresRivBzh.slice(0, 4).map((p) => (
                  <li key={p.nom} className="flex justify-between gap-3">
                    <span className="truncate">{p.nom}</span>
                    <span className="shrink-0 tabular-nums text-rose-300">{fmt(p.v, 0)} mg/L</span>
                  </li>
                ))}
              </ol>
              <p className="mt-2 text-xs text-white/40">Valeurs ponctuelles d&apos;une seule analyse, publiées telles quelles.</p>
            </>
          )}
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { rob: null }, halo: "rob" },
      contenu: (
        <>
          <Big tone="text-rose-400">{n(d.robOverN)}</Big>
          <H>communes ont reçu au moins une fois une eau du robinet au-dessus de 50 mg/L</H>
          <P>
            Sur {n(d.robN)} communes contrôlées en un an. En jaune, celles qui ont dépassé 40 mg/L ({n(d.rob40)} au total) : elles frôlent
            la limite.
          </P>
          <P>
            Surprise : la Bretagne n&apos;en compte {d.robBzhOver === 0 ? "aucune" : d.robBzhOver === 1 ? "qu'une seule" : `que ${n(d.robBzhOver)}`}. L&apos;eau y est surtout prise en rivière puis traitée et
            mélangée, et les captages les plus touchés ont été abandonnés : le robinet est protégé, les rivières beaucoup moins.
          </P>
          <Sens ancre="nitrates">
            Au-dessus de 50 mg/L, les autorités sanitaires déconseillent l&apos;eau aux femmes enceintes et aux nourrissons ; au-dessus de
            100 mg/L, à toute la population. Les nitrates peuvent gêner le transport de l&apos;oxygène dans le sang des bébés.
          </Sens>
        </>
      ),
    },
    {
      etape: { vue: PLAINES, couches: { rob: null }, halo: "rob" },
      contenu: (
        <>
          <H>Le vrai point chaud : les grandes plaines céréalières</H>
          <P>Les départements qui comptent le plus de communes au-dessus de la limite :</P>
          <ol className="mt-3 space-y-1 text-sm">
            {d.depsOver.slice(0, 6).map((x) => (
              <li key={x.code} className="flex justify-between gap-3">
                <Link href={`/territoire/dep/${x.code}`} className="hover:text-sky-300">
                  {x.nom} <span className="text-white/35">{x.code}</span>
                </Link>
                <span className="tabular-nums text-rose-300">{n(x.n)} communes</span>
              </li>
            ))}
          </ol>
          <P>
            {d.depsOver
              .slice(0, 5)
              .map((x) => x.nom)
              .join(", ")}{" "}
            : surtout des terres de grandes cultures, où l&apos;eau potable est pompée dans des nappes qui reçoivent l&apos;azote des
            champs depuis des décennies.
          </P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { nap: null }, halo: "nap" },
      contenu: (
        <>
          <Big tone="text-violet-300">{n(d.nap50)}</Big>
          <H>points de nappe phréatique au-dessus de 50 mg/L</H>
          <P>
            Sur {n(d.napN)} points d&apos;eau souterraine analysés, soit {fmt(pctNap50, 1)} %. Et {n(d.nap25)} dépassent déjà 25 mg/L.
          </P>
          <P>
            L&apos;eau met souvent des années, parfois des décennies, à traverser le sol jusqu&apos;à la nappe. Ce qu&apos;on y mesure
            aujourd&apos;hui est en partie l&apos;héritage des épandages d&apos;hier ; ce qu&apos;on épand aujourd&apos;hui, nos enfants le
            boiront.
          </P>
        </>
      ),
    },
    {
      etape: { vue: FRANCE, couches: { rob: 50 }, halo: "rob" },
      contenu: (
        <>
          <H>Et chez vous ?</H>
          <P>La fiche de votre commune donne la pire valeur de nitrates mesurée au robinet, la date et le nombre d&apos;analyses.</P>
          <div className="mt-5">
            <CommuneSearch />
          </div>
          <div className="mt-5">
            <ShareBar
              title="Nitrates : la Bretagne, les grandes plaines et l'eau du robinet · Pollutions+"
              text={`${n(d.robOverN)} communes françaises ont eu une eau du robinet au-dessus de la limite de nitrates en un an. La carte :`}
              path="/recits/nitrates"
            />
          </div>
          <Sources>
            Sources : Hub&apos;Eau, contrôle sanitaire de l&apos;eau potable (ARS, 12 derniers mois), qualité des cours d&apos;eau (agences
            de l&apos;eau, OFB) et des nappes (ADES) depuis {d.debut ?? "deux ans"}. Bretagne : stations situées dans les Côtes-d&apos;Armor,
            le Finistère, l&apos;Ille-et-Vilaine et le Morbihan. Repères santé : ministère de la Santé et ARS.
          </Sources>
          <Suite sauf="/recits/nitrates" />
        </>
      ),
    },
  ];

  return (
    <RecitPage path="/recits/nitrates">
      <Recit blocs={blocs} couches={couches} accent="bg-sky-300" />
    </RecitPage>
  );
}
