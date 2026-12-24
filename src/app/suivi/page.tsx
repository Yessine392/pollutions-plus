import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Connexion } from "@/components/suivi/Connexion";
import { AlertesSuivi } from "@/components/suivi/AlertesSuivi";
import { Rafraichir } from "@/components/suivi/Rafraichir";
import { TableauSuivi } from "@/components/suivi/TableauSuivi";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { etatPush } from "@/lib/push";
import { nomsCommunes } from "@/lib/server-data";
import { chiffres, estConnecte, suiviPret, type Suivi } from "@/lib/suivi";
import { PERIODES, lirePeriode } from "@/lib/suivi-core";
import { sortir } from "./actions";

// Tableau de bord privé : aucun lien n'y mène depuis le site, et rien ne s'affiche sans mot de passe.
export const metadata: Metadata = { title: "Suivi · Pollutions+", robots: { index: false, follow: false } };

async function Contenu({ searchParams }: { searchParams: PageProps<"/suivi">["searchParams"] }) {
  await connection();
  const jours = lirePeriode((await searchParams).jours);
  if (!(await estConnecte())) return <Connexion pret={suiviPret()} />;
  let s: Suivi;
  try {
    s = await chiffres(jours);
  } catch (e) {
    console.error("suivi", e);
    return <p className="pp-card mt-10 p-5 text-white/70">La base de données ne répond pas. Rechargez la page dans un instant.</p>;
  }
  // les visites restent lisibles même si l'état des alertes ne l'est pas
  const push = await etatPush().catch((e) => {
    console.error("suivi push", e);
    return null;
  });
  const codes = [...s.pages, ...s.entrees].flatMap((p) => /^\/(?:integrer\/)?commune\/([0-9AB]{5})$/.exec(p.cle)?.[1] ?? []);
  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <nav className="pp-seg flex flex-wrap gap-1 p-1" aria-label="Période">
          {PERIODES.map((p) => (
            <Link
              key={p.jours}
              href={`/suivi?jours=${p.jours}`}
              prefetch={false}
              scroll={false}
              aria-current={p.jours === jours ? "true" : undefined}
              data-active={p.jours === jours}
              className="pp-seg-btn rounded-xl px-2 py-1.5 text-[13px] sm:px-3 sm:text-sm"
            >
              {p.label}
            </Link>
          ))}
        </nav>
        <Rafraichir />
        <form action={sortir} className="ml-auto">
          <button className="text-sm text-white/60 underline-offset-4 hover:text-white hover:underline">Se déconnecter</button>
        </form>
      </div>
      <TableauSuivi s={s} jours={jours} communes={await nomsCommunes([...new Set(codes)].sort())} />
      {push && <AlertesSuivi e={push} />}
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/suivi">) {
  return (
    <main id="contenu" className="pp-page min-h-full px-5 py-6 text-white sm:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-center gap-4">
          <Link href="/" className="pp-display text-[1.4rem] leading-none">
            Pollutions<span className="text-teal-300">+</span>
          </Link>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>
        <h1 className="mt-8 text-4xl sm:text-5xl">Visites du site</h1>
        <Suspense fallback={<p className="mt-10 text-sm text-white/60">Chargement…</p>}>
          <Contenu searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
