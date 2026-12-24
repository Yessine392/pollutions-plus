import { SiteNav } from "@/components/usages/SiteNav";
import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/Seo";
import { territoiresIndex } from "@/lib/server-data";

const title = "Pollution par région et par département en France · Pollutions+";
const description =
  "Le bilan des pollutions de chaque région et de chaque département de France, outre-mer compris : eau du robinet (PFAS, nitrates, pesticides), rivières, nappes, rejets industriels et sols pollués, puis la fiche de chaque commune.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/territoires" },
  openGraph: { title, description, url: "/territoires" },
  twitter: { title, description },
};

export default async function Page() {
  const regions = await territoiresIndex();
  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-10 text-white sm:px-10">
      <div className="mx-auto max-w-3xl">
        <SiteNav current="/territoires" />
        <header className="mb-8">
          <Breadcrumbs
            items={[
              { nom: "Accueil", href: "/" },
              { nom: "Territoires", href: "/territoires" },
            ]}
          />
          <h1 className="mt-4 pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">La pollution, territoire par territoire</h1>
          <p className="mt-3 max-w-2xl text-white/65">
            Choisissez une région ou un département : son bilan, puis la liste de ses communes, chacune avec sa fiche. Le chiffre entre
            parenthèses compte les communes où l&apos;eau du robinet a dépassé la limite PFAS en 12 mois.
          </p>
          <Link
            href="/?vue=eau&p=pfas&echelle=dep"
            className="mt-5 inline-flex rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-teal-200"
          >
            Comparer sur la carte →
          </Link>
        </header>
        <div className="grid gap-4 sm:grid-cols-2">
          {regions.map((r) => (
            <section key={r.code} aria-labelledby={`reg-${r.code}`} className="rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
              <h2 id={`reg-${r.code}`} className="text-lg font-semibold">
                <Link href={`/territoire/reg/${r.code}`} className="hover:text-teal-200">
                  {r.nom}
                </Link>
                {r.pfasOver > 0 && <span className="ml-2 text-sm font-normal tabular-nums text-rose-300">({r.pfasOver})</span>}
              </h2>
              <ul className="mt-3 space-y-1 text-sm">
                {r.deps.map((d) => (
                  <li key={d.code} className="flex items-baseline gap-2">
                    <span className="w-7 tabular-nums text-white/60">{d.code}</span>
                    <Link href={`/territoire/dep/${d.code}`} className="flex-1 text-white/80 hover:text-white hover:underline">
                      {d.nom}
                    </Link>
                    {d.pfasOver > 0 && <span className="tabular-nums text-rose-300">({d.pfasOver})</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <p className="mt-8 text-xs text-white/60">
          Contrôle sanitaire des ARS (Hub&apos;Eau), registre des émissions polluantes (IREP), sites pollués (Géorisques). Données
          publiques, sans filtre.
        </p>
      </div>
    </main>
  );
}
