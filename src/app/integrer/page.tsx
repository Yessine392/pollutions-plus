import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SiteNav } from "@/components/usages/SiteNav";
import { Generateur } from "@/components/diffusion/Generateur";

export const metadata: Metadata = {
  title: "Intégrer une carte ou la fiche d'une commune sur votre site · Pollutions+",
  description:
    "Médias, associations, collectivités : intégrez gratuitement dans vos articles et vos pages la fiche pollution d'une commune ou une carte de l'eau du robinet et des rejets industriels, toujours à jour.",
  alternates: { canonical: "/integrer" },
  openGraph: { title: "Intégrer Pollutions+ sur votre site", url: "/integrer" },
};

async function Gen({ searchParams }: { searchParams: PageProps<"/integrer">["searchParams"] }) {
  const sp = await searchParams;
  return <Generateur initialType={sp.type === "carte" ? "carte" : "fiche"} initialCode={typeof sp.c === "string" ? sp.c : undefined} />;
}

export default function Page({ searchParams }: PageProps<"/integrer">) {
  return (
    <main id="contenu" className="pp-page min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-10 text-white sm:px-10">
      <div className="mx-auto max-w-6xl">
        <SiteNav current="/integrer" />
        <p className="text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Médias, associations, collectivités</p>
        <h1 className="mt-1 pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">Intégrer Pollutions+</h1>
        <p className="mt-4 max-w-2xl text-white/65">
          Ajoutez à un article ou à votre site la fiche d&apos;une commune ou une carte interactive. C&apos;est gratuit, sans inscription, et
          les chiffres se mettent à jour d&apos;eux-mêmes chaque mois, à partir des données officielles. Les sources sont citées dans
          chaque intégration.
        </p>

        <div className="mt-10">
          <Suspense fallback={<Generateur />}>
            <Gen searchParams={searchParams} />
          </Suspense>
        </div>

        <section className="mt-14 grid gap-4 sm:grid-cols-3">
          <div className="rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
            <h2 className="font-semibold">Une image pour les réseaux</h2>
            <p className="mt-1 text-sm text-white/60">
              Chaque fiche commune et chaque département a son image de partage, générée avec les derniers chiffres. Ajoutez
              <code className="mx-1 font-mono text-teal-200">/opengraph-image</code>à l&apos;adresse d&apos;une fiche pour la télécharger.
            </p>
          </div>
          <div className="rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
            <h2 className="font-semibold">Les données brutes</h2>
            <p className="mt-1 text-sm text-white/60">
              Pour vos propres graphiques, l&apos;
              <Link href="/api" className="text-teal-300 hover:text-teal-200">
                API publique
              </Link>{" "}
              renvoie les mêmes chiffres en JSON, et chaque fiche s&apos;exporte en CSV.
            </p>
          </div>
          <div className="rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
            <h2 className="font-semibold">Citer les sources</h2>
            <p className="mt-1 text-sm text-white/60">
              Les intégrations affichent déjà leurs sources. Si vous reprenez un chiffre dans un texte, citez « Pollutions+ d&apos;après »
              la source.{" "}
              <Link href="/licences" className="text-teal-300 hover:text-teal-200">
                Les licences
              </Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
