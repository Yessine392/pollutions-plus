import { periodeEnRetard } from "@/lib/outremer";
import { SiteNav } from "@/components/usages/SiteNav";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { INDUS, type IndusKey, RIVER, riverKeys, WATER, type WaterKey, fmt, fmtMass } from "@/lib/pollutants";
import { SourcesDonnees } from "@/components/site/SourcesDonnees";
import { TERRITOIRE_SOURCES } from "@/lib/sources";
import { allTerritoires, communesOfDep, territoire } from "@/lib/server-data";
import { Breadcrumbs, JsonLd, SITE } from "@/components/Seo";
import { ZoneTendances } from "@/components/tendances/ZoneTendances";
import { seriesZone } from "@/lib/tendances";

type P = PageProps<"/territoire/[type]/[code]">;

export async function generateStaticParams() {
  return allTerritoires();
}

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { type, code } = await params;
  const s = await territoire(type, code);
  if (!s) return { title: "Territoire introuvable · Pollutions+" };
  const { t } = s;
  const title = `Pollution en ${t.nom} : eau du robinet, rivières, industrie, sols · Pollutions+`;
  const description = `${t.nom} : ${t.eau.pfas[1]} communes au-dessus de la limite PFAS sur ${t.eau.pfas[0]} testées, ${t.ind.n} sites industriels déclarant des rejets, ${t.sols} sols pollués recensés. Données publiques, sans filtre.`;
  return {
    title,
    description,
    alternates: { canonical: `/territoire/${type}/${code}` },
    openGraph: { type: "article", title, description, url: `/territoire/${type}/${code}` },
    twitter: { title, description },
  };
}

function Tile({ label, value, sub, alert }: { label: string; value: string; sub?: string; alert?: boolean }) {
  return (
    <div className={`rounded-2xl p-4 ring-1 ${alert ? "bg-rose-500/10 ring-rose-400/25" : "bg-white/5 ring-white/10"}`}>
      <p className="pp-tile-label text-white/45">{label}</p>
      <p className={`pp-tile-num mt-1 text-[1.9rem] leading-tight ${alert ? "text-rose-300" : "text-white"}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-white/55">{sub}</p>}
    </div>
  );
}

async function Content({ params }: { params: P["params"] }) {
  const { type, code } = await params;
  const [s, communes] = await Promise.all([territoire(type, code), type === "dep" ? communesOfDep(code) : Promise.resolve([])]);
  if (!s) notFound();
  const { t, deps, region, annee } = s;
  const crumbs = [
    { nom: "Accueil", href: "/" },
    { nom: "Territoires", href: "/territoires" },
    ...(region ? [{ nom: region.nom, href: `/territoire/reg/${region.code}` }] : []),
    { nom: t.nom, href: `/territoire/${type}/${code}` },
  ];
  const tz = await seriesZone(`${type === "dep" ? "d" : "r"}${code}`);
  const indKeys = (Object.keys(INDUS) as IndusKey[]).filter((k) => t.ind[k] > 0);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "AdministrativeArea",
          name: t.nom,
          url: `${SITE}/territoire/${type}/${code}`,
          ...(region ? { containedInPlace: { "@type": "AdministrativeArea", name: region.nom, url: `${SITE}/territoire/reg/${region.code}` } } : {}),
        }}
      />
      <SiteNav current="/territoires" />
      <header className="mb-8">
        <Breadcrumbs items={crumbs} />
        <p className="mt-4 text-[11px] uppercase tracking-[0.2em] text-teal-300/80">{type === "dep" ? `Département ${code}` : "Région"}</p>
        <h1 className="mt-1 pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">{t.nom}</h1>
        <p className="mt-3 max-w-2xl text-white/60">
          Le bilan des pollutions mesurées en {t.nom} : eau du robinet, rivières, rejets industriels et sols pollués, d&apos;après les données
          publiques officielles.
          {region && (
            <>
              {" "}
              Région :{" "}
              <Link href={`/territoire/reg/${region.code}`} className="text-white underline decoration-white/30 hover:decoration-white">
                {region.nom}
              </Link>
              .
            </>
          )}
        </p>
        <Link
          href={`/?vue=eau&p=pfas&echelle=${type}`}
          className="mt-5 inline-flex rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-teal-200"
        >
          Comparer sur la carte →
        </Link>
      </header>

      <section className="mb-10">
        <h2 className="mb-4 text-xl font-semibold">L&apos;eau du robinet</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(WATER) as WaterKey[]).map((k) => {
            const [n, over, max] = t.eau[k];
            return (
              <Tile
                key={k}
                label={WATER[k].short}
                value={n ? `${over} commune${over > 1 ? "s" : ""}` : "–"}
                sub={
                  n
                    ? `au-dessus de la limite sur ${n.toLocaleString("fr-FR")} testées · maximum ${fmt(max, 3)} ${WATER[k].unit}`
                    : "aucune analyse sur 12 mois"
                }
                alert={over > 0}
              />
            );
          })}
        </div>
        {t.topEau.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-sm">
            {t.topEau.map(([insee, nom, k, max, ratio]) => (
              <li key={`${insee}-${k}`} className="text-white/70">
                <Link href={`/commune/${insee}`} className="text-white underline decoration-white/25 hover:decoration-white">
                  {nom}
                </Link>{" "}
                · {WATER[k].short} {fmt(max, 3)} {WATER[k].unit} <span className="text-rose-300">· {fmt(ratio, 1)} × la limite</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-white/40">Contrôle sanitaire des ARS (Hub&apos;Eau), pire valeur de chaque commune sur 12 mois.</p>
      </section>

      <section className="mb-10">
        <h2 className="mb-4 text-xl font-semibold">Les rivières</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {riverKeys("riv").map((k) => {
            const [n, found, over] = t.riv[k] ?? [0, 0, 0];
            return (
              <Tile
                key={k}
                label={RIVER[k].short}
                value={n ? `${over} station${over > 1 ? "s" : ""}` : "–"}
                sub={
                  n
                    ? `au-dessus de ${fmt(RIVER[k].ref, 2)} ${RIVER[k].unit} sur ${n} suivies · détection dans ${found}`
                    : "aucune station suivie"
                }
                alert={n > 0 && over / n > 0.25}
              />
            );
          })}
        </div>
        <p className="mt-2 text-xs text-white/40">Stations de surveillance des cours d&apos;eau (Hub&apos;Eau), 24 derniers mois{t.riv_periode ? ` ; là où la publication s'est arrêtée ou presque, ${periodeEnRetard(t.riv_periode)}` : ""}.</p>
      </section>

      {riverKeys("nap").some((k) => t.riv[k]?.[0]) && (
      <section className="mb-10">
        <h2 className="mb-4 text-xl font-semibold">Les nappes phréatiques</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {riverKeys("nap").map((k) => {
            const [n, found, over] = t.riv[k] ?? [0, 0, 0];
            return (
              <Tile
                key={k}
                label={RIVER[k].short}
                value={n ? `${over} point${over > 1 ? "s" : ""}` : "–"}
                sub={
                  n
                    ? `au-dessus de ${fmt(RIVER[k].ref, 2)} ${RIVER[k].unit} sur ${n} suivis · détection dans ${found}`
                    : "aucun point suivi"
                }
                alert={n > 0 && over / n > 0.25}
              />
            );
          })}
        </div>
        <p className="mt-2 text-xs text-white/40">Forages, sources et captages suivis dans la banque ADES (Hub&apos;Eau), 24 derniers mois.</p>
      </section>
      )}

      <section className="mb-10">
        <h2 className="mb-4 text-xl font-semibold">Les rejets industriels{annee ? ` déclarés en ${annee}` : ""}</h2>
        {indKeys.length === 0 ? (
          <p className="text-white/55">Aucun rejet déclaré.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {indKeys.map((k) => (
              <Tile key={k} label={INDUS[k].short} value={fmtMass(t.ind[k])} />
            ))}
          </div>
        )}
        {t.topInd.length > 0 && (
          <ol className="mt-4 space-y-1.5 text-sm">
            {t.topInd.map(([nom, commune, co2], i) => (
              <li key={`${nom}-${i}`} className="flex items-baseline gap-3 text-white/70">
                <span className="w-4 tabular-nums text-white/35">{i + 1}</span>
                <span className="flex-1">
                  <span className="text-white">{nom}</span> · {commune}
                </span>
                <span className="tabular-nums text-orange-300">{fmtMass(co2)} de CO₂</span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-2 text-xs text-white/40">
          {t.ind.n} sites suivis par le registre des émissions polluantes (IREP, Géorisques).
        </p>
      </section>

      {tz && tz.series.length > 0 && (
      <section className="mb-10 scroll-mt-6" id="tendances" aria-labelledby="tendances-titre">
        <h2 id="tendances-titre" className="mb-1 text-xl font-semibold">
          Comment ça évolue
        </h2>
        <p className="mb-5 max-w-2xl text-sm text-white/55">
          Les mesures année par année en {t.nom}, comparées à la France entière.{" "}
          <Link href="/tendances" className="text-teal-300 hover:text-teal-200">
            Toutes les tendances →
          </Link>
        </p>
        <ZoneTendances zone={`${type === "dep" ? "d" : "r"}${code}`} nom={t.nom} />
      </section>
      )}

      <section className="mb-10">
        <h2 className="mb-4 text-xl font-semibold">Sols pollués et data centers</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Tile label="Sols pollués" value={t.sols.toLocaleString("fr-FR")} sub={`sites connus de l'État (ex-BASOL)${t.sols_clos ? `, dont ${t.sols_clos.toLocaleString("fr-FR")} à l'instruction clôturée` : ""}`} />
          <Tile label="Data centers" value={t.dc.toLocaleString("fr-FR")} sub="recensés dans OpenStreetMap" />
        </div>
      </section>

      {deps.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-4 text-xl font-semibold">Les départements</h2>
          <div className="flex flex-wrap gap-2">
            {deps.map((d) => (
              <Link
                key={d.code}
                href={`/territoire/dep/${d.code}`}
                className="rounded-full bg-white/5 px-3 py-1.5 text-sm text-white/80 ring-1 ring-white/10 hover:bg-white/10"
              >
                {d.nom}
              </Link>
            ))}
          </div>
        </section>
      )}
      {communes.length > 0 && (
        <section className="mb-10" aria-labelledby="communes">
          <h2 id="communes" className="mb-2 text-xl font-semibold">
            Les {communes.length.toLocaleString("fr-FR")} communes
          </h2>
          <p className="mb-4 text-sm text-white/60">
            La fiche de chaque commune : eau du robinet, rivière la plus proche, industriels et sols pollués autour.{" "}
            <span className="text-rose-300">●</span> une limite dépassée dans l&apos;eau du robinet sur 12 mois.{" "}
            <span className="text-white/60">○</span> aucune analyse publiée pour cette commune.
          </p>
          <details className="group rounded-2xl bg-white/5 ring-1 ring-white/10" open={communes.length <= 60}>
            <summary className="cursor-pointer list-none px-4 py-3 text-sm text-white/80 hover:text-white">
              <span className="group-open:hidden">Afficher toutes les communes ▾</span>
              <span className="hidden group-open:inline">Masquer la liste ▴</span>
            </summary>
            <ul className="columns-2 gap-6 px-4 pb-4 text-sm sm:columns-3">
              {communes.map((c) => (
                <li key={c.code} className="break-inside-avoid py-0.5">
                  <Link href={`/commune/${c.code}`} className="text-white/75 hover:text-white hover:underline">
                    {c.nom}
                  </Link>
                  {c.sans && (
                    <>
                      <span className="ml-1 text-white/60" aria-hidden="true">
                        ○
                      </span>
                      <span className="sr-only"> (aucune analyse publiée)</span>
                    </>
                  )}
                  {c.over && (
                    <>
                      <span className="ml-1 text-rose-300" aria-hidden="true">
                        ●
                      </span>
                      <span className="sr-only"> (limite dépassée)</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
      <SourcesDonnees ids={TERRITOIRE_SOURCES} />
    </>
  );
}

export default function Page({ params }: P) {
  return (
    <main id="contenu" className="pp-page min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-10 text-white sm:px-10">
      <div className="mx-auto max-w-3xl">
        <Suspense fallback={<p className="text-white/50">Chargement…</p>}>
          <Content params={params} />
        </Suspense>
      </div>
    </main>
  );
}
