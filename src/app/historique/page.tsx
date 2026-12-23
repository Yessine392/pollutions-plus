import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SiteNav } from "@/components/usages/SiteNav";
import { Explorateur } from "@/components/historique/Explorateur";
import { HIST_BASE, histIndex, histStations, histZone } from "@/lib/historique";

const title = "Historique jour par jour : la pollution de l'air archivée sur un an et plus · Pollutions+";
const description =
  "Chaque jour, Pollutions+ garde les mesures que les sources ouvertes ne conservent pas : moyennes journalières des stations d'air, air modélisé partout en France, copies mensuelles des données de l'eau et des sols.";
export const metadata: Metadata = { title, description, alternates: { canonical: "/historique" }, openGraph: { title, description, url: "/historique" } };

const jour = (s: string) =>
  s.length === 7
    ? new Date(`${s}-15T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
    : new Date(`${s.slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const RAW_TREE = "https://github.com/yessine392/pollutions-plus/tree/historique";

async function Contenu() {
  const [idx, st, fr] = await Promise.all([histIndex(), histStations(), histZone("FR")]);
  if (!idx || !idx.jeux.length) {
    return (
      <p className="rounded-2xl bg-white/5 p-5 text-white/60 ring-1 ring-white/10">
        La première collecte est en cours : l&apos;archive se remplit d&apos;un an de mesures passées, puis d&apos;un jour de plus chaque matin.
        Revenez dans quelques heures.
      </p>
    );
  }
  const snap = idx.jeux.find((j) => j.id === "instantanes");
  return (
    <>
      <section className="mb-12" aria-label="Ce qui est archivé">
        <div className="grid gap-3 md:grid-cols-3">
          {idx.jeux.map((j) => (
            <article key={j.id} className="flex flex-col rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
              <p className="text-sm font-medium">{j.titre}</p>
              <p className="mt-1 text-xs text-white/50">{j.detail}</p>
              <p className="pp-num mt-3 text-3xl font-semibold tracking-tight">
                {j.n.toLocaleString("fr-FR")}
                <span className="ml-1.5 text-sm font-normal text-white/45">{j.unite}</span>
              </p>
              <p className="text-xs text-white/45">
                du {jour(j.debut)} au {jour(j.fin)}
              </p>
              <p className="mt-auto pt-3 text-[11px] text-white/35">{j.source}</p>
            </article>
          ))}
        </div>
        <p className="mt-3 text-xs text-white/40">Dernière mise à jour de l&apos;archive : {new Date(idx.maj).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" })}.</p>
      </section>

      <section id="explorer" className="mb-14 scroll-mt-6" aria-labelledby="t-explorer">
        <h2 id="t-explorer" className="mb-1 text-2xl font-semibold">
          L&apos;air, jour après jour
        </h2>
        <p className="mb-5 max-w-2xl text-sm text-white/55">
          Un trait par jour : la moyenne des mesures horaires des stations officielles, colorée selon le repère journalier de l&apos;OMS. La ligne
          continue lisse sur 30 jours. Une journée n&apos;est comptée que si au moins 18 heures ont été mesurées.
        </p>
        <Explorateur france={fr} stations={st?.stations ?? []} />
      </section>

      {snap?.mois && (
        <section className="mb-14" aria-labelledby="t-copies">
          <h2 id="t-copies" className="mb-1 text-2xl font-semibold">
            Les données de la carte, mois par mois
          </h2>
          <p className="mb-5 max-w-2xl text-sm text-white/55">
            Une copie de chaque fichier publié par le site, prise chaque mois : l&apos;état de l&apos;eau du robinet, des rivières, des sites
            industriels ou des sols pollués tel qu&apos;il était connu à ce moment-là, même si la source le modifie ou le retire ensuite. Fichiers
            JSON compressés (gzip), aux licences de leurs sources.
          </p>
          <div className="space-y-3">
            {Object.entries(snap.mois)
              .reverse()
              .map(([m, files]) => (
                <details key={m} className="rounded-2xl bg-white/[0.035] px-4 py-3 ring-1 ring-white/10">
                  <summary className="cursor-pointer text-sm font-medium capitalize">
                    {jour(m)} <span className="font-normal normal-case text-white/45">· {files.length} fichiers</span>
                  </summary>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {files.map((f) => (
                      <li key={f}>
                        <a href={`${HIST_BASE}instantanes/${m}/${f}.json.gz`} className="pp-chip inline-block rounded-full px-3 py-1 text-xs" download>
                          {f}
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
          </div>
        </section>
      )}
    </>
  );
}

export default function Page() {
  return (
    <main id="contenu" className="pp-page min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-6xl pb-16">
        <SiteNav current="/historique" />
        <header className="mb-10 max-w-3xl">
          <p className="pp-eyebrow text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Archive</p>
          <h1 className="pp-display mt-2 text-4xl tracking-tight sm:text-6xl">La mémoire des mesures</h1>
          <p className="mt-4 text-white/60">
            Beaucoup de sources ouvertes ne montrent que le présent : les mesures « temps réel » des stations d&apos;air sont remplacées, les
            prévisions s&apos;effacent, les fiches des sites changent. Pollutions+ garde chaque matin une copie de ce qui a été publié, pour
            pouvoir regarder une année entière, puis plusieurs. Rien n&apos;est estimé : ce sont les moyennes des mesures elles-mêmes.
          </p>
          <p className="mt-3 text-sm text-white/45">
            Pour les tendances sur vingt ans, voir{" "}
            <Link href="/tendances" className="text-teal-300 hover:text-teal-200">
              les tendances
            </Link>
            . Toute l&apos;archive est libre et téléchargeable sur{" "}
            <a href={RAW_TREE} className="text-teal-300 hover:text-teal-200">
              GitHub
            </a>{" "}
            ou par <code className="text-white/70">/api/historique</code>.
          </p>
        </header>
        <Suspense fallback={<p className="text-white/50">Chargement de l&apos;archive…</p>}>
          <Contenu />
        </Suspense>
      </div>
    </main>
  );
}
