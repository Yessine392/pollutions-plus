import type { Metadata } from "next";
import Link from "next/link";
import { CommuneSearch } from "@/components/usages/CommuneSearch";
import { SiteNav } from "@/components/usages/SiteNav";
import { DOMAIN_KEYS, DOMAINS, GRADE_COLORS, GRADES } from "@/lib/indice";
import { classements } from "@/lib/usages";

export const metadata: Metadata = {
  title: "Ma commune en un coup d'œil : eau, air, industrie, sols · Pollutions+",
  description:
    "Tapez votre adresse : l'indice Pollutions+ résume l'eau du robinet, l'air mesuré par la station la plus proche, la rivière voisine, l'industrie et les sols pollués autour de chez vous.",
  alternates: { canonical: "/ma-commune" },
};

const VILLES: [string, string][] = [
  ["Paris", "75056"],
  ["Marseille", "13055"],
  ["Lyon", "69123"],
  ["Toulouse", "31555"],
  ["Nice", "06088"],
  ["Nantes", "44109"],
  ["Montpellier", "34172"],
  ["Strasbourg", "67482"],
  ["Bordeaux", "33063"],
  ["Lille", "59350"],
  ["Rennes", "35238"],
  ["Grenoble", "38185"],
];

export default async function Page() {
  const { repartition, total } = await classements();
  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-3xl">
        <SiteNav current="/ma-commune" />
        <header className="pt-6">
          <p className="text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Ma commune en un coup d&apos;œil</p>
          <h1 className="mt-2 pp-display text-[2.6rem] leading-[1.05] sm:text-6xl">Qu&apos;y a-t-il autour de chez vous ?</h1>
          <p className="mt-4 max-w-2xl text-lg text-white/60">
            L&apos;eau du robinet, la rivière la plus proche, l&apos;air, les industriels et les sols pollués : un indice pour l&apos;eau et
            l&apos;air, et le contexte autour, tirés des données publiques officielles.
          </p>
        </header>

        <div className="mt-8">
          <CommuneSearch autoFocus />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {VILLES.map(([nom, code]) => (
            <Link key={code} href={`/commune/${code}`} className="rounded-full bg-white/5 px-3 py-1 text-sm text-white/70 ring-1 ring-white/10 hover:bg-white/10 hover:text-white">
              {nom}
            </Link>
          ))}
        </div>

        <section className="mt-14">
          <h2 className="text-xl font-semibold">Comment se répartissent les {total.toLocaleString("fr-FR")} communes</h2>
          <div className="mt-4 flex h-10 overflow-hidden rounded-2xl">
            {GRADES.map((g, i) => (
              <div
                key={g}
                className="flex items-center justify-center text-sm font-bold text-[#0b0f17]"
                style={{ width: `${(repartition[i] / total) * 100}%`, background: GRADE_COLORS[g] }}
                title={`${g} : ${repartition[i]} communes`}
              >
                {repartition[i] / total > 0.04 ? g : ""}
              </div>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-5 text-center text-xs text-white/50">
            {GRADES.map((g, i) => (
              <span key={g}>
                {g} · {Math.round((repartition[i] / total) * 100)} %
              </span>
            ))}
          </div>
        </section>

        <section className="mt-14 grid gap-3 sm:grid-cols-3">
          {[
            ["/comparer", "Comparer", "Jusqu'à quatre communes côte à côte."],
            ["/classements", "Classements", "Départements et communes, du plus au moins exposé."],
            ["/recits", "Récits", "PFAS, nitrates, pesticides, friches, NO₂ : cinq enquêtes en carte."],
          ].map(([href, t, d]) => (
            <Link key={href} href={href} className="rounded-3xl bg-white/[0.04] p-5 ring-1 ring-white/10 transition hover:bg-white/[0.08]">
              <p className="font-medium">{t} →</p>
              <p className="mt-1 text-sm text-white/55">{d}</p>
            </Link>
          ))}
        </section>

        <section id="methode" className="mt-14 scroll-mt-8 pb-16">
          <h2 className="text-xl font-semibold">Comment l&apos;indice est calculé</h2>
          <p className="mt-3 text-white/65">
            L&apos;eau du robinet est comparée aux limites de qualité, l&apos;air aux recommandations de l&apos;OMS et aux valeurs limites
            européennes. La lettre est celle du domaine le plus défavorable : un bon résultat ailleurs ne compense pas un dépassement. Rien
            n&apos;est un classement entre communes, et quand l&apos;air n&apos;est pas mesuré près de chez vous, la note est dite provisoire.{" "}
            <Link href="/methode/indice" className="text-teal-300 hover:text-teal-200">
              Méthode complète, seuils et limites
            </Link>
          </p>
          <ul className="mt-5 space-y-3">
            {DOMAIN_KEYS.map((k) => (
              <li key={k} className="flex gap-3 rounded-2xl bg-white/[0.03] p-4 ring-1 ring-white/5">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-teal-300" />
                <div>
                  <p className="font-medium">{DOMAINS[k].label}</p>
                  <p className="mt-1 text-sm text-white/60">{DOMAINS[k].how}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-5 text-sm text-white/45">
            Industrie, sols pollués, radon et rivières restent affichés sur chaque fiche, hors de la note : ce sont des sources de danger, pas
            des mesures d&apos;exposition. L&apos;indice est un résumé, pas un diagnostic sanitaire.
          </p>
        </section>
      </div>
    </main>
  );
}
