import type { Metadata } from "next";
import { GRAVITE, SEVESO_BAS, SEVESO_HAUT, ficheAria } from "@/lib/seveso";
import { grandAccident } from "@/lib/grandsAccidents";
import { PLAST_CATS, PLAST_COLOR, PLAST_COURT, PLAST_FEU, PLAST_LABEL, type PlastCat } from "@/lib/plastique";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { INDUS, RIVER, WATER, type WaterKey, fmt, fmtMass } from "@/lib/pollutants";
import { precisionEau } from "@/lib/rejets";
import { communeContext, communeSummary, featuredCommunes } from "@/lib/server-data";
import { Breadcrumbs, JsonLd, SITE } from "@/components/Seo";
import { codeActuel } from "@/lib/communes";
import { depOf, indiceCommune } from "@/lib/indice";
import { frise } from "@/lib/usages";
import { Frise } from "@/components/usages/Frise";
import { Verdict, QueFaire } from "@/components/commune/Verdict";
import { queFaire } from "@/lib/que-faire";
import { Rose } from "@/components/viz/Rose";
import { ShareBar } from "@/components/usages/ShareBar";
import { SourcesDonnees } from "@/components/site/SourcesDonnees";
import { PAGE_COMMUNE_SOURCES } from "@/lib/sources";
import { SiteNav } from "@/components/usages/SiteNav";
import { SolSection } from "@/components/commune/SolSection";
import { communeExtra } from "@/lib/commune-extra";
import { ArtifSection } from "@/components/commune/ArtifSection";
import { SiseSection } from "@/components/commune/SiseSection";
import { AtmoIndice } from "@/components/AtmoIndice";
import { communeArtif } from "@/lib/commune-artif";
import { CommuneTendancesSection } from "@/components/tendances/CommuneTendances";
import { CommuneAlertes } from "@/components/lieux/CommuneAlertes";
import { CommuneCarte } from "@/components/commune/CommuneCarte";
import { accidentsParAnnee, carteDix, placesCommune } from "@/lib/commune-portrait";
import { phraseAccidents, phraseCent } from "@/lib/portrait";
import { CarteDixKm, LegendeDix } from "@/components/commune/dessins/DixKm";
import { CentCommunes } from "@/components/commune/dessins/CentCommunes";
import { Billes, LegendeBilles } from "@/components/commune/dessins/Billes";
import { Eprouvette } from "@/components/commune/dessins/Eprouvette";
import { HistoriqueCommune } from "@/components/historique/HistoriqueCommune";
import { encre } from "@/lib/theme";

/** Titre de section avec, à droite, le passage vers la même donnée sur la carte. */
function TitreCarte({ children, href, id }: { children: React.ReactNode; href: string; id?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="scroll-mt-6 text-xl font-semibold">
        {children}
      </h2>
      <Link href={href} className="text-sm text-teal-300 hover:text-teal-200">
        Voir sur la carte <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}

export async function generateStaticParams() {
  return (await featuredCommunes()).map((insee) => ({ insee }));
}

export async function generateMetadata({ params }: PageProps<"/commune/[insee]">): Promise<Metadata> {
  const { insee } = await params;
  const s = await communeSummary(insee);
  if (!s) return { title: "Commune introuvable · Pollutions+" };
  const pfas = s.eau.pfas;
  const over = pfas && pfas.max > WATER.pfas.limit;
  const title = `Pollution à ${s.nom} : eau du robinet, PFAS, industrie, sols · Pollutions+`;
  const description = `${s.nom} : ${over ? `PFAS au-dessus de la limite dans l'eau du robinet (${fmt(pfas!.max, 3)} µg/L), ` : ""}${s.industrieN} sites industriels déclarant des rejets à moins de 10 km, ${s.solsN} sols pollués à moins de 3 km. Données publiques, sans filtre.`;
  return {
    title,
    description,
    alternates: {
      canonical: `/commune/${insee}`,
      types: { "application/rss+xml": [{ url: `/rss/${insee}`, title: `Alertes pollution à ${s.nom}` }] },
    },
    openGraph: { type: "article", title, description, url: `/commune/${insee}` },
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

async function Content({ params }: { params: PageProps<"/commune/[insee]">["params"] }) {
  const { insee } = await params;
  // commune fusionnée ou arrondissement : la fiche est celle de la commune actuelle
  const actuel = await codeActuel(insee);
  if (actuel) permanentRedirect(`/commune/${actuel}`);
  const [s, ctx] = await Promise.all([communeSummary(insee), communeContext(insee)]);
  if (!s) notFound();
  const crumbs = [
    { nom: "Accueil", href: "/" },
    ...(ctx.reg ? [{ nom: ctx.reg.nom, href: `/territoire/reg/${ctx.reg.code}` }] : []),
    ...(ctx.dep ? [{ nom: ctx.dep.nom, href: `/territoire/dep/${ctx.dep.code}` }] : []),
    { nom: s.nom, href: `/commune/${s.code}` },
  ];
  const dep = depOf(s.code);
  const [x, serieNo3, serieGly, extra, artif, dix, places, billes] = await Promise.all([
    indiceCommune(insee),
    frise(dep, "no3"),
    frise(dep, "gly"),
    communeExtra(insee, { lon: s.lon, lat: s.lat }),
    communeArtif(insee),
    carteDix(insee, s.lon, s.lat),
    placesCommune(insee),
    accidentsParAnnee(s.lon, s.lat),
  ]);
  const qf = queFaire({ nom: s.nom, s, extra, dep: ctx.dep, reg: ctx.reg });
  const mapUrl = (vue: string, p: string) =>
    `/?vue=${vue}&p=${p}&lat=${s.lat.toFixed(5)}&lon=${s.lon.toFixed(5)}&lieu=${encodeURIComponent(s.nom)}&insee=${s.code}`;

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Place",
          name: s.nom,
          url: `${SITE}/commune/${s.code}`,
          identifier: { "@type": "PropertyValue", propertyID: "INSEE", value: s.code },
          geo: { "@type": "GeoCoordinates", latitude: s.lat, longitude: s.lon },
          ...(ctx.dep ? { containedInPlace: { "@type": "AdministrativeArea", name: ctx.dep.nom, url: `${SITE}/territoire/dep/${ctx.dep.code}` } } : {}),
        }}
      />
      <SiteNav />
      <header className="mb-8">
        <Breadcrumbs items={crumbs} />
        <h1 className="mt-4 pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">Pollution à {s.nom}</h1>
        <p className="mt-3 max-w-2xl text-white/60">
          Ce qu&apos;il faut retenir, ce que vous pouvez faire, puis le détail : eau du robinet, rivières, industriels et sols pollués
          autour de {s.nom}, d&apos;après les données publiques officielles. Code INSEE {s.code}.
        </p>
        <Link
          href={mapUrl("air", "nitrogen_dioxide")}
          className="mt-5 inline-flex rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-900 hover:bg-teal-200"
        >
          L&apos;air en direct sur la carte →
        </Link>
        <Link
          href={`/comparer?c=${s.code}`}
          className="ml-2 mt-5 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm text-white/85 ring-1 ring-white/10 hover:bg-white/15"
        >
          Comparer avec une autre commune
        </Link>
        <Link
          href={`/commune/${s.code}/imprimer`}
          className="ml-2 mt-3 inline-flex rounded-full bg-white/10 px-4 py-2 text-sm text-white/85 ring-1 ring-white/10 hover:bg-white/15"
        >
          Version à imprimer ou PDF
        </Link>
        <div className="max-w-md">
          <AtmoIndice insee={s.code} />
        </div>
      </header>

      <Verdict nom={s.nom} phrase={qf.phrase} ton={qf.ton} constats={qf.constats} x={x} />

      <QueFaire blocs={qf.blocs} contacts={qf.contacts} />

      <CommuneAlertes code={s.code} nom={s.nom} />

      <section className="mb-10">
        <ShareBar
          title={`Pollution à ${s.nom} · Pollutions+`}
          text={
            x
              ? `${s.nom} : indice Pollutions+ ${x.score}/100 (note ${x.grade}). Eau du robinet, rivières, industrie, sols : les données publiques, sans filtre.`
              : `${s.nom} : eau du robinet, rivières, industrie, sols. Les données publiques, sans filtre.`
          }
          path={`/commune/${s.code}`}
          csv={`/api/export/${s.code}?format=csv`}
          json={`/api/export/${s.code}?format=json`}
          embed={`/integrer?c=${s.code}`}
          imprimer={`/commune/${s.code}/imprimer`}
        />
      </section>

      <div className="mb-8 mt-14 border-t border-white/10 pt-8">
        <p className="pp-tile-label text-white/45">Le détail</p>
        <p className="mt-1 text-sm text-white/55">Toutes les mesures derrière le verdict, domaine par domaine, avec leur source.</p>
      </div>

      <section className="mb-10" aria-labelledby="dix-km" data-testid="commune-dix-km">
        <h2 id="dix-km" className="mb-1 scroll-mt-6 text-xl font-semibold">
          Dix kilomètres autour de {s.nom}
        </h2>
        <p className="mb-4 text-sm text-white/55">Ce que l&apos;État recense à vol d&apos;oiseau depuis le centre de la commune. Une présence n&apos;est pas une exposition.</p>
        <div className="grid items-center gap-6 sm:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          <CarteDixKm c={dix} insee={s.code} nom={s.nom} className="w-full" />
          <LegendeDix c={dix} />
        </div>
        <p className="mt-2 text-xs text-white/40">
          Hub&apos;Eau (eau du robinet), Géorisques (Seveso, IREP, sites pollués), HydroRIVERS (tracé simplifié des cours d&apos;eau).
        </p>
      </section>

      <section className="mb-10" aria-label={`${s.nom} sur la carte`}>
        <CommuneCarte insee={s.code} lat={s.lat} lon={s.lon} nom={s.nom} href={mapUrl("eau", "pfas")} />
      </section>

      {x && (
        <section className="mb-10">
          <h2 className="mb-1 text-xl font-semibold">L&apos;indice, paramètre par paramètre</h2>
          <p className="mb-4 text-sm text-white/55">
            Un pétale par polluant noté, dans l&apos;eau du robinet et dans l&apos;air : plus il est long, plus la mesure approche de son seuil.{" "}
            <Link href="/ma-commune#methode" className="text-teal-300 hover:text-teal-200">
              Comment l&apos;indice est calculé
            </Link>
          </p>
          <div className="max-w-sm">
            <Rose x={x} />
          </div>
        </section>
      )}

      <section className="mb-10">
        <TitreCarte id="eau" href={mapUrl("eau", "pfas")}>L&apos;eau du robinet</TitreCarte>
        <div className="grid gap-3 sm:grid-cols-3" data-testid="commune-eprouvettes">
          {(Object.keys(WATER) as WaterKey[]).map((k) => {
            const e = s.eau[k];
            const w = WATER[k];
            // sans valeur dans la commune, le contrôle de l'ARS sur le même réseau peut signaler un dépassement
            const ars = e ? 0 : (s.sise?.depasse[k] ?? 0);
            const over = ars > 0 || (!!e && e.max > w.limit);
            const valeur = ars ? "limite dépassée" : !e ? "–" : e.max > 0 ? `${fmt(e.max, 3)} ${w.unit}` : "non détecté";
            return (
              <div key={k} className={`flex items-center gap-3 rounded-2xl p-4 ring-1 ${over ? "bg-rose-500/10 ring-rose-400/25" : "bg-white/5 ring-white/10"}`}>
                <Eprouvette
                  id={k}
                  ratio={e ? e.max / w.limit : null}
                  dernier={e ? e.last / w.limit : null}
                  depasse={ars > 0}
                  className="w-[84px] shrink-0"
                  label={`${w.short} : ${e ? `${valeur} au plus sur 12 mois, limite ${fmt(w.limit, 3)} ${w.unit}` : ars ? "limite dépassée selon l'ARS, valeur non publiée pour la commune" : "pas de mesure dans la commune sur 12 mois"}`}
                />
                <div className="min-w-0">
                  <p className="pp-tile-label text-white/45">{w.short}</p>
                  <p className={`pp-tile-num mt-1 text-[1.45rem] leading-tight ${over ? "text-rose-300" : "text-white"}`}>{valeur}</p>
                  <p className="mt-1 text-xs leading-snug text-white/55">
                    {ars ? `selon l'ARS, dans ${ars > 1 ? `${ars} prélèvements` : "un prélèvement"} du réseau sur 12 mois ; pas de valeur publiée pour la commune` : !e ? "pas de mesure dans la commune sur 12 mois" : `pire de ${e.n > 1 ? `${e.n} analyses` : "la seule analyse"} sur 12 mois, limite ${fmt(w.limit, 3)} ${w.unit}`}
                  </p>
                  {e && e.n > 1 && e.last < e.max && <p className="mt-1 text-xs leading-snug text-white/55">Dernière : {e.last > 0 ? `${fmt(e.last, 3)} ${w.unit}` : "non détecté"}</p>}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-white/40">Contrôle sanitaire des ARS (Hub&apos;Eau). Limite PFAS : somme de 20 PFAS, 0,1 µg/L.</p>
        <SiseSection insee={s.code} />
        {places.length > 0 && (
          <div className="mt-6" data-testid="commune-cent">
            <h3 className="text-base font-medium text-white">Et ailleurs en France ?</h3>
            <p className="mb-4 mt-1 text-sm text-white/55">
              Cent communes rangées de la moins à la plus chargée, d&apos;après leur pire analyse des 12 derniers mois. Le trait marque {s.nom}.
            </p>
            <div className="space-y-5">
              {places.map((p) => (
                <div key={p.cle}>
                  <p className="mb-1 text-sm text-white/80">
                    <strong className="font-medium text-white">{WATER[p.cle].short}.</strong> {phraseCent(p.cent, p.ratio)}
                  </p>
                  <CentCommunes p={p} nom={s.nom} className="w-full" />
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-white/40">
              Hauteurs en racine carrée, plafonnées à deux fois la limite. Plus une commune est analysée souvent, plus sa pire valeur a de chances d&apos;être élevée.
            </p>
          </div>
        )}
      </section>

      {s.riviere && (
        <section className="mb-10">
          <TitreCarte id="riviere" href={mapUrl("rivieres", "no3")}>La rivière la plus proche</TitreCarte>
          <p className="mb-3 text-white/70">
            {s.riviere.nom} <span className="text-white/40">· {fmt(s.riviere.d, 1)} km</span>
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["no3", "gly", "ampa"] as const).map((k) => {
              const v = s.riviere![k];
              return (
                <Tile
                  key={k}
                  label={RIVER[k].short}
                  value={v == null ? "–" : v > 0 ? `${fmt(v, k === "no3" ? 0 : 2)} ${RIVER[k].unit}` : "non quantifié"}
                  sub={`pire valeur sur ${s.riviere!.periode ?? "24 mois"}`}
                  alert={(v ?? 0) > RIVER[k].ref}
                />
              );
            })}
          </div>
        </section>
      )}

      <CommuneTendancesSection
        insee={s.code}
        nom={s.nom}
        here={{ lon: s.lon, lat: s.lat }}
        deps={[...new Set([dep, ...ctx.voisines.map((v) => depOf(v.code))])]}
        depCode={dep}
      />

      <HistoriqueCommune lat={s.lat} lon={s.lon} nom={s.nom} />

      {(serieNo3 || serieGly) && (
        <section className="mb-10">
          <h2 className="mb-1 text-xl font-semibold">Les rivières du département, mois par mois</h2>
          <p className="mb-4 text-sm text-white/55">
            Toutes les analyses des stations de surveillance du département {dep}, comparées à la moyenne nationale.
          </p>
          {serieNo3 && (
            <div className="mb-6">
              <h3 className="mb-2 text-sm font-medium text-white/80">Nitrates (mg/L)</h3>
              <Frise s={serieNo3} unit="mg/L" repere={50} label="Nitrates" />
            </div>
          )}
          {serieGly && (
            <div>
              <h3 className="mb-2 text-sm font-medium text-white/80">Glyphosate (µg/L)</h3>
              <Frise s={serieGly} unit="µg/L" repere={0.1} label="Glyphosate" />
            </div>
          )}
          <p className="mt-2 text-xs text-white/40">Hub&apos;Eau, qualité des cours d&apos;eau. Les derniers mois comptent moins d&apos;analyses publiées.</p>
        </section>
      )}

      <section className="mb-10">
        <TitreCarte id="industrie" href={mapUrl("industrie", "co2")}>Les industriels à moins de 10 km</TitreCarte>
        {s.industrie.length === 0 ? (
          <p className="text-white/55">Aucun site déclarant des rejets.</p>
        ) : (
          <ul className="space-y-2">
            {s.industrie.map((x, i) => (
              <li key={`${x.nom}-${i}`} className="rounded-2xl bg-white/5 px-4 py-3 ring-1 ring-white/10">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{x.nom}</span>
                  <span className="text-xs text-white/45">{fmt(x.d, 1)} km</span>
                </div>
                <p className="text-xs text-white/45">{x.activite}</p>
                {(x.top.length > 0 || x.co2 > 0) && (
                  <p className="mt-1 text-xs text-orange-200/80">
                    {[
                      ...(x.co2 > 0 ? [`${INDUS.co2.short} ${fmtMass(x.co2)}`] : []),
                      ...x.top.slice(0, 3).map(([m, p, q]) => `${p.replace(/\s*\(.*$/, "")} ${fmtMass(q)}${precisionEau(m)}`),
                    ].join(" · ")}{" "}
                    par an
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        {s.industrieN > s.industrie.length && (
          <p className="mt-3 text-sm text-white/65">
            Les {s.industrie.length} plus proches, sur {s.industrieN}.
          </p>
        )}
        {s.datacenters > 0 && (
          <p className="mt-3 text-sm text-white/65">
            Et <strong className="text-violet-300">{s.datacenters}</strong> data center{s.datacenters > 1 ? "s" : ""} recensé
            {s.datacenters > 1 ? "s" : ""} dans OpenStreetMap à moins de 10 km.
          </p>
        )}
        <p className="mt-2 text-xs text-white/40">Registre des émissions polluantes (IREP, Géorisques), déclarations annuelles.</p>
      </section>

      {(s.seveso.length > 0 || s.accidentsN > 0) && (
        <section className="mb-10" data-testid="commune-seveso">
          <TitreCarte id="seveso" href={mapUrl("industrie", "co2")}>Les sites Seveso à moins de 10 km</TitreCarte>
          {s.seveso.length === 0 ? (
            <p className="text-white/55">Aucun établissement Seveso.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {s.seveso.map((x, i) => (
                <li key={`${x.nom}-${i}`} className="flex items-baseline gap-2 text-white/70">
                  <span
                    className="h-2.5 w-2.5 shrink-0 translate-y-[1px] rounded-full border border-orange-50/80"
                    style={{ background: x.seuil === "haut" ? "var(--pp-seveso-haut)" : "var(--pp-seveso-bas)" }}
                  />
                  <span>
                    <span className="text-white">{x.nom}</span> · {x.commune} · {fmt(x.d, 1)} km ·{" "}
                    <span style={{ color: encre(x.seuil === "haut" ? SEVESO_HAUT : SEVESO_BAS) }}>seuil {x.seuil}</span>
                    {x.accidents > 0 && (
                      <span className="text-white/50">
                        {" "}
                        · {x.accidents} accident{x.accidents > 1 ? "s" : ""} dans ARIA
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {s.sevesoN.haut + s.sevesoN.bas > s.seveso.length && (
            <p className="mt-3 text-sm text-white/65">
              {s.seveso.length} affichés sur {s.sevesoN.haut + s.sevesoN.bas} : {s.sevesoN.haut} au seuil haut, {s.sevesoN.bas} au seuil bas.
            </p>
          )}
          {s.accidents.length > 0 && (
            <>
              {billes.n > 1 && (
                <div className="mt-6" data-testid="commune-billes">
                  <h3 className="text-sm font-medium text-white/80">Un accident, une bille</h3>
                  <p className="mb-2 mt-0.5 text-xs text-white/55">{phraseAccidents(billes)}</p>
                  <Billes a={billes.annees} className="w-full" />
                  <div className="mt-2 text-xs">
                    <LegendeBilles a={billes.annees} />
                  </div>
                  <p className="mt-1.5 text-xs text-white/40">Avant 1992, la base ARIA ne recense que les accidents les plus marquants.</p>
                </div>
              )}
              <h3 className="mb-2 mt-5 text-sm font-medium text-white/80">
                {s.accidentsN} accident{s.accidentsN > 1 ? "s" : ""} industriel{s.accidentsN > 1 ? "s" : ""} à moins de 10 km, les plus marquants puis les plus récents
              </h3>
              <ul className="space-y-2">
                {s.accidents.map((a) => (
                  <li key={a.aria} className="rounded-2xl bg-white/5 px-4 py-2.5 ring-1 ring-white/10">
                    <a href={ficheAria(a.aria, a.fiche)} target="_blank" rel="noreferrer" className="block hover:text-white">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="text-sm text-white/85">{grandAccident(a.aria) ? `${grandAccident(a.aria)!.nom} : ` : ""}{a.titre}</span>
                        <span className="shrink-0 text-xs text-white/45">
                          {new Date(`${a.date}T12:00:00`).toLocaleDateString("fr-FR", { month: "short", year: "numeric" })}
                        </span>
                      </span>
                      <span className="text-xs text-white/65">
                        <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: `var(--pp-grav-${Math.min(4, a.gravite)})` }} />
                        {GRAVITE[Math.min(4, a.gravite)]}
                      </span>
                      <span className="text-xs text-white/40"> · {a.commune} · fiche ARIA n° {a.aria}</span>
                      {grandAccident(a.aria) && (
                        <span className="mt-1.5 block text-xs leading-relaxed text-white/65">
                          <strong className="font-medium text-white/85">{grandAccident(a.aria)!.bilan}.</strong> {grandAccident(a.aria)!.recit} {grandAccident(a.aria)!.suites}
                        </span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-2 text-xs text-white/40">
            Installations classées (Géorisques) ; accidents : base ARIA du BARPI, situés à la commune, réutilisation non commerciale.
          </p>
        </section>
      )}

      {(s.plastique.length > 0 || s.plastAccN > 0) && (
        <section className="mb-10" data-testid="commune-plastique">
          <TitreCarte href={mapUrl("industrie", "co2")}>Le plastique autour de la commune</TitreCarte>
          {s.plastique.length > 0 ? (
            <>
              <p className="mb-3 text-sm text-white/65">
                À moins de 5 km :{" "}
                {PLAST_CATS.filter((c) => s.plastiqueN[c])
                  .map((c) => `${s.plastiqueN[c]} site${s.plastiqueN[c] > 1 ? "s" : ""} de ${PLAST_COURT[c]}`)
                  .join(", ")}
                .
              </p>
              <ul className="space-y-1.5 text-sm">
                {s.plastique.map((x, i) => (
                  <li key={`${x.nom}-${i}`} className="flex items-baseline gap-2 text-white/70">
                    <span className="h-2.5 w-2.5 shrink-0 translate-y-[1px] rounded-full" style={{ background: PLAST_COLOR[x.cat as PlastCat] }} />
                    <span>
                      <span className="text-white">{x.nom}</span> · {x.commune} · {fmt(x.d, 1)} km ·{" "}
                      <span style={{ color: encre(PLAST_COLOR[x.cat as PlastCat]) }}>{PLAST_LABEL[x.cat as PlastCat]?.toLowerCase()}</span>
                      {x.q > 0 && <span className="text-white/50"> · {fmt(x.q, 0)} t/jour</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-white/55">Aucun site du plastique à moins de 5 km.</p>
          )}
          {s.plastAcc.length > 0 && (
            <>
              <h3 className="mb-2 mt-5 text-sm font-medium text-white/80">
                {s.plastAccN} accident{s.plastAccN > 1 ? "s" : ""} avec du plastique à moins de 10 km, les plus récents
              </h3>
              <ul className="space-y-2">
                {s.plastAcc.map((a) => (
                  <li key={a.aria} className="rounded-2xl bg-white/5 px-4 py-2.5 ring-1 ring-white/10">
                    <a href={ficheAria(a.aria, a.fiche)} target="_blank" rel="noreferrer" className="block hover:text-white">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="text-sm text-white/85">{a.titre}</span>
                        <span className="shrink-0 text-xs text-white/45">
                          {new Date(`${a.date}T12:00:00`).toLocaleDateString("fr-FR", { month: "short", year: "numeric" })}
                        </span>
                      </span>
                      {a.incendie > 0 && <span className="text-xs" style={{ color: encre(PLAST_FEU) }}>incendie</span>}
                      <span className="text-xs text-white/40"> · {a.commune} · fiche ARIA n° {a.aria}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-2 text-xs text-white/40">
            Installations classées ayant une rubrique du plastique (Géorisques) : une autorisation d&apos;activité, pas une mesure de
            rejet. Accidents : base ARIA du BARPI, réutilisation non commerciale.
          </p>
        </section>
      )}

      <section className="mb-10">
        <h2 id="sols" className="mb-4 scroll-mt-6 text-xl font-semibold">
          Les sols pollués à moins de 3 km du centre
        </h2>
        {s.sols.length === 0 ? (
          <p className="text-white/55">Aucun site recensé par l&apos;État à moins de 3 km du centre.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {s.sols.map((x, i) => (
              <li key={`${x.nom}-${i}`} className="text-white/70">
                <span className="text-white">{x.nom}</span> · {fmt(x.d, 1)} km · instruction {x.statut.toLowerCase()}
                {x.polluants.length > 0 && <span className="text-amber-200/80"> · {x.polluants.join(", ")}</span>}
              </li>
            ))}
          </ul>
        )}
        {s.solsN > s.sols.length && (
          <p className="mt-3 text-sm text-white/65">
            Les {s.sols.length} plus proches, sur {s.solsN}.
          </p>
        )}
        {s.solsLoin.length > 0 && (
          <p className="mt-3 text-sm text-white/65">
            Plus loin dans la commune : {s.solsLoin.slice(0, 5).map((x) => `${x.nom} (${fmt(x.d, 1)} km)`).join(", ")}
            {s.solsLoin.length > 5 && ` et ${s.solsLoin.length - 5} autre${s.solsLoin.length > 6 ? "s" : ""}`}.
          </p>
        )}
        <p className="mt-2 text-xs text-white/40">Sites pollués appelant une action des pouvoirs publics (ex-BASOL, Géorisques).</p>
      </section>

      <SolSection x={extra} nom={s.nom} />
      <ArtifSection a={artif} nom={s.nom} mapUrl={mapUrl("territoire", "artif")} />
      {(ctx.voisines.length > 0 || ctx.dep) && (
        <nav aria-labelledby="voisines" className="mb-10">
          <h2 id="voisines" className="mb-4 text-xl font-semibold">
            Autour de {s.nom}
          </h2>
          {ctx.voisines.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {ctx.voisines.map((v) => (
                <li key={v.code}>
                  <Link
                    href={`/commune/${v.code}`}
                    className="inline-flex rounded-full bg-white/5 px-3 py-1.5 text-sm text-white/80 ring-1 ring-white/10 hover:bg-white/10"
                  >
                    {v.nom} <span className="ml-1.5 text-white/60">{fmt(v.d, 0)} km</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {ctx.dep && (
            <p className="mt-4 text-sm">
              <Link href={`/territoire/dep/${ctx.dep.code}`} className="text-teal-300 hover:text-teal-200">
                Tout le département ({ctx.dep.nom}) et ses communes →
              </Link>
            </p>
          )}
        </nav>
      )}
      <SourcesDonnees ids={PAGE_COMMUNE_SOURCES} />
    </>
  );
}

export default function Page({ params }: PageProps<"/commune/[insee]">) {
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
