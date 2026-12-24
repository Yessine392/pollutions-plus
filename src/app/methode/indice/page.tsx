import type { Metadata } from "next";
import Link from "next/link";
import { cacheLife } from "next/cache";
import { SiteNav } from "@/components/usages/SiteNav";
import { GradeBadge } from "@/components/usages/ScoreCard";
import {
  AIR_SEUILS,
  CONTEXTE_KEYS,
  CONTEXTES,
  DOMAIN_KEYS,
  DOMAINS,
  GRADE_COLORS,
  GRADES,
  INDICE_VERSION,
  allIndices,
  type Grade,
} from "@/lib/indice";
import { WATER } from "@/lib/pollutants";

export const metadata: Metadata = {
  title: "Méthode de l'indice Pollutions+ : seuils, sources et limites",
  description:
    "Comment l'indice A à E de chaque commune est calculé : eau du robinet comparée aux limites de qualité, air comparé aux recommandations de l'OMS et aux valeurs limites européennes, note du domaine le plus défavorable.",
  alternates: { canonical: "/methode/indice" },
};

async function stats() {
  "use cache";
  cacheLife("days");
  const { list } = await allIndices();
  const par: Record<Grade, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  const parDom: Record<string, Record<Grade, number>> = { eau: { ...par }, air: { ...par } };
  let complet = 0;
  let partielle = 0;
  for (const x of list) {
    par[x.grade]++;
    if (x.complet) complet++;
    if (x.nonAnalyses.length) partielle++;
    for (const k of DOMAIN_KEYS) if (x.notes[k]) parDom[k][x.notes[k]!.grade]++;
  }
  const ex = ["75056", "69123", "13055", "35238", "59350"].map((c) => list.find((x) => x.code === c)).filter((x) => !!x);
  return { n: list.length, par, parDom, complet, partielle, exemples: ex };
}

const fr = (v: number) => v.toLocaleString("fr-FR");

function Barre({ counts, total }: { counts: Record<Grade, number>; total: number }) {
  return (
    <div className="flex h-7 w-full overflow-hidden rounded-lg ring-1 ring-white/10" role="img" aria-label={GRADES.map((g) => `${g} : ${counts[g]}`).join(", ")}>
      {GRADES.map((g) =>
        counts[g] ? (
          <div key={g} className="flex items-center justify-center text-[11px] font-bold text-[#0b0f17]" style={{ width: `${(counts[g] / total) * 100}%`, background: GRADE_COLORS[g] }}>
            {counts[g] / total > 0.04 ? g : ""}
          </div>
        ) : null,
      )}
    </div>
  );
}

export default async function Page() {
  const s = await stats();
  const nAir = GRADES.reduce((a, g) => a + s.parDom.air[g], 0);
  return (
    <main id="contenu" className="pp-page min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-10 text-white sm:px-10">
      <div className="mx-auto max-w-3xl pb-20">
        <SiteNav current="/methode/indice" />
        <p className="pp-eyebrow text-teal-300/80">Méthode · version {INDICE_VERSION}</p>
        <h1 className="mt-1 pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">Comment l&apos;indice est calculé</h1>
        <p className="mt-4 text-white/70">
          L&apos;indice Pollutions+ dit, pour chaque commune, à quel point ce que ses habitants boivent et respirent s&apos;approche des seuils
          sanitaires. Trois règles le gouvernent.
        </p>
        <ol className="mt-5 space-y-3">
          {[
            ["Des seuils fixes, jamais un classement.", "Chaque mesure est comparée à une limite de qualité ou à une recommandation de l'OMS. La note d'une commune ne change pas parce que les autres s'améliorent ou se dégradent."],
            ["Le domaine le plus défavorable fixe la note.", "Une eau excellente ne compense pas un air qui dépasse la valeur limite, et l'inverse. C'est la règle des indices de qualité de l'air (ATMO, indice européen)."],
            ["Ce qui n'est pas mesuré est dit, pas deviné.", "Quand l'air n'est pas mesuré près de la commune, la note est marquée provisoire (lettre entourée de pointillés) : elle ne peut que rester égale ou se dégrader."],
          ].map(([t, d], i) => (
            <li key={i} className="flex gap-4 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
              <span className="pp-display text-2xl leading-none text-teal-300">{i + 1}</span>
              <div>
                <p className="font-medium">{t}</p>
                <p className="mt-1 text-sm text-white/60">{d}</p>
              </div>
            </li>
          ))}
        </ol>

        <section id="eau" className="mt-12 scroll-mt-8">
          <h2 className="pp-display text-[1.75rem]">Eau du robinet</h2>
          <p className="mt-2 text-sm text-white/65">{DOMAINS.eau.how}</p>
          <table className="mt-4 w-full text-left text-sm">
            <thead className="text-xs text-white/45">
              <tr>
                <th className="py-1 pr-3 font-normal">Paramètre</th>
                <th className="py-1 pr-3 font-normal">Limite de qualité</th>
                <th className="py-1 font-normal">Source</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(WATER).map((w) => (
                <tr key={w.code} className="border-t border-white/5">
                  <td className="py-2 pr-3">{w.label}</td>
                  <td className="py-2 pr-3 tabular-nums">
                    {fr(w.limit)} {w.unit}
                  </td>
                  <td className="py-2 text-white/55">Code de la santé publique, arrêté du 11 janvier 2007 (directive UE 2020/2184)</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Paliers k="eau" />
          <p className="mt-3 text-xs text-white/45">
            Les paliers A et B (un quart, la moitié de la limite) sont des repères de précaution propres à Pollutions+ : la réglementation ne
            distingue que conforme et non conforme. Un dépassement de la limite de qualité n&apos;entraîne pas toujours une restriction de
            consommation : l&apos;ARS en décide au cas par cas.
          </p>
          <p className="mt-3 text-xs text-white/45">
            Les autres paramètres du contrôle sanitaire (bactéries, métaux, chaque pesticide pris séparément) ne sont pas notés un par un. Mais
            quand les non-conformités déclarées par l&apos;ARS dépassent 5 % des prélèvements sur 12 mois, et qu&apos;il y en a au moins deux, la note de l&apos;eau ne peut pas être
            meilleure que D. En dessous, elles sont affichées sur la fiche de la commune sans changer la note. Un écart isolé ne
            suffit donc pas, même dans un village où l&apos;eau est peu contrôlée.
          </p>
        </section>

        <section id="air" className="mt-12 scroll-mt-8">
          <h2 className="pp-display text-[1.75rem]">Air extérieur</h2>
          <p className="mt-2 text-sm text-white/65">{DOMAINS.air.how}</p>
          <table className="mt-4 w-full text-left text-sm tabular-nums">
            <thead className="text-xs text-white/45">
              <tr>
                <th className="py-1 pr-3 font-normal">µg/m³, moyenne annuelle</th>
                {GRADES.slice(0, 4).map((g) => (
                  <th key={g} className="py-1 pr-3 font-normal">
                    {g} jusqu&apos;à
                  </th>
                ))}
                <th className="py-1 font-normal">E</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(AIR_SEUILS).map(([k, a]) => (
                <tr key={k} className="border-t border-white/5">
                  <td className="py-2 pr-3">{a.label}</td>
                  {a.bounds.map((b, i) => (
                    <td key={i} className="py-2 pr-3">
                      {fr(b)}
                    </td>
                  ))}
                  <td className="py-2">&gt; {fr(a.bounds[3])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Paliers k="air" />
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-white/45">
            <li>A : lignes directrices de l&apos;OMS sur la qualité de l&apos;air (2021).</li>
            <li>B : valeurs limites annuelles de la directive européenne 2024/2881, applicables en 2030.</li>
            <li>C : cibles intermédiaires de l&apos;OMS (NO₂ et PM10 : 30 ; PM2,5 : 15).</li>
            <li>D et E : valeurs limites annuelles en vigueur en France (code de l&apos;environnement, article R221-1).</li>
            <li>
              Seules les stations de fond comptent : une station placée au bord d&apos;un boulevard ou d&apos;une usine mesure l&apos;air de ce lieu,
              pas celui de la commune. Une moyenne annuelle n&apos;est retenue que si 75 % des heures de l&apos;année sont mesurées, et seulement
              pour les deux dernières années complètes.
            </li>
            <li>L&apos;ozone n&apos;est pas noté : l&apos;OMS ne fixe pas de seuil annuel, il se juge sur les pics d&apos;été (voir la carte de l&apos;air).</li>
          </ul>
        </section>

        <section id="note" className="mt-12 scroll-mt-8">
          <h2 className="pp-display text-[1.75rem]">De la lettre au score sur 100</h2>
          <p className="mt-2 text-sm text-white/65">
            La lettre de la commune est celle du domaine le plus défavorable, et dans chaque domaine celle du paramètre le plus défavorable. Le
            score sur 100 suit la lettre (A de 81 à 100, B de 61 à 80, C de 41 à 60, D de 21 à 40, E de 0 à 20) et précise la position dans le
            palier : 100 veut dire rien de détecté, 81 veut dire juste sous la borne du palier B. Il sert à départager les communes de même
            lettre dans les classements.
          </p>
          <div className="mt-6 space-y-4">
            <div>
              <p className="mb-1.5 text-sm">
                Toutes les communes notées <span className="text-white/45">({fr(s.n)})</span>
              </p>
              <Barre counts={s.par} total={s.n} />
            </div>
            {DOMAIN_KEYS.map((k) => {
              const t = GRADES.reduce((a, g) => a + s.parDom[k][g], 0);
              return (
                <div key={k}>
                  <p className="mb-1.5 text-sm">
                    {DOMAINS[k].label} <span className="text-white/45">({fr(t)} communes mesurées)</span>
                  </p>
                  {t > 0 && <Barre counts={s.parDom[k]} total={t} />}
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-sm text-white/60">
            {fr(s.complet)} communes sur {fr(s.n)} ({Math.round((s.complet / Math.max(1, s.n)) * 100)} %) ont une note complète. La lettre des
            autres est provisoire : pas de station de fond à proximité ({fr(s.n - nAir)} communes), ou pas d&apos;analyse de PFAS ou de pesticides publiée
            pour la commune ({fr(s.partielle)} communes, souvent notées sur les seuls nitrates).
          </p>
          {s.exemples.length > 0 && (
            <ul className="mt-5 grid gap-2 sm:grid-cols-2">
              {s.exemples.map((x) => (
                <li key={x.code}>
                  <Link href={`/commune/${x.code}`} className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10 hover:bg-white/[0.07]">
                    <GradeBadge grade={x.grade} provisoire={!x.complet} />
                    <div className="min-w-0 text-sm">
                      <p className="font-medium">
                        {x.nom} <span className="text-white/45">· {x.score}/100</span>
                      </p>
                      <p className="truncate text-xs text-white/55">
                        {DOMAIN_KEYS.map((k) => `${DOMAINS[k].court} ${x.notes[k]?.grade ?? "non mesuré"}`).join(" · ")}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="contexte" className="mt-12 scroll-mt-8">
          <h2 className="pp-display text-[1.75rem]">Ce qui est montré sans entrer dans la note</h2>
          <p className="mt-2 text-sm text-white/65">
            Une usine, un ancien site pollué ou un sous-sol granitique sont des sources de danger, pas des mesures de ce que l&apos;on respire ou
            boit. Les compter dans une note pénaliserait les villes pour leur densité. Ils restent affichés sur chaque fiche, en clair, avec un
            point orange quand ils appellent une vigilance particulière.
          </p>
          <ul className="mt-4 space-y-2">
            {CONTEXTE_KEYS.map((k) => (
              <li key={k} className="rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/5">
                <p className="font-medium">{CONTEXTES[k].label}</p>
                <p className="mt-1 text-sm text-white/60">{CONTEXTES[k].how}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="limites" className="mt-12 scroll-mt-8">
          <h2 className="pp-display text-[1.75rem]">Limites</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-white/65">
            <li>L&apos;eau est agrégée par commune : une commune desservie par plusieurs réseaux prend la pire analyse de tous.</li>
            <li>Une station de fond représente un quartier ou une agglomération, pas chaque rue ; près d&apos;un grand axe, l&apos;air est plus chargé.</li>
            <li>
              Ne sont pas couverts, faute de données ouvertes à l&apos;échelle de la commune : air intérieur, bruit, pesticides dans l&apos;air,
              métaux et autres paramètres de l&apos;eau, alimentation.
            </li>
            <li>L&apos;indice est un résumé, pas un diagnostic médical. En cas de doute sur votre eau, l&apos;ARS et votre mairie sont les interlocuteurs.</li>
          </ul>
        </section>

        <section id="versions" className="mt-12 scroll-mt-8">
          <h2 className="pp-display text-[1.75rem]">Ce qui a changé avec la version 2</h2>
          <p className="mt-2 text-sm text-white/65">
            La première version faisait la moyenne de cinq notes, dont trois étaient des rangs parmi les communes (NO₂ vu par satellite, nombre
            de sites industriels à 10 km, nombre de sols pollués à 3 km). Elle mesurait surtout la densité urbaine : Paris sortait en E avec une
            eau conforme, et un thème non mesuré disparaissait de la moyenne sans le dire. La version 2 ne garde que des mesures comparées à des
            seuils, prend le domaine le plus défavorable et affiche ce qui manque. La version 2.1 (décembre 2026) ajoute les non-conformités de l&apos;ARS à la note de l&apos;eau. L&apos;API indique la version dans <code className="font-mono text-teal-200">indice.version</code>.
          </p>
        </section>
      </div>
    </main>
  );
}

function Paliers({ k }: { k: "eau" | "air" }) {
  return (
    <ul className="mt-4 space-y-1.5">
      {GRADES.map((g) => (
        <li key={g} className="flex items-center gap-3 text-sm">
          <GradeBadge grade={g} size="sm" />
          <span className="text-white/75">{DOMAINS[k].paliers[g]}</span>
        </li>
      ))}
    </ul>
  );
}
