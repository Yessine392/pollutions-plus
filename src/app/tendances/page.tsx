import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/usages/SiteNav";
import { TrendBadge } from "@/components/tendances/TrendBadge";
import { Sparkline } from "@/components/tendances/TrendChart";
import { ZoneTendances } from "@/components/tendances/ZoneTendances";
import { classementTendances, france, MILIEUX, seriesZone, type Classement as Rang } from "@/lib/tendances";

export const metadata: Metadata = {
  title: "Tendances : la pollution de l'eau, de l'air et des industriels baisse-t-elle en France ? · Pollutions+",
  description:
    "Nitrates et pesticides dans l'eau du robinet depuis 2016, nitrates dans les rivières et les nappes depuis 2000, air depuis 2021, rejets industriels depuis 2003 : ce qui monte et ce qui baisse, en France et département par département.",
  alternates: { canonical: "/tendances" },
};

const CLASSES: { key: string; titre: string }[] = [
  { key: "robinet_no3", titre: "Nitrates dans l'eau du robinet" },
  { key: "riv_no3", titre: "Nitrates dans les rivières" },
  { key: "nap_no3", titre: "Nitrates dans les nappes" },
  { key: "riv_gly_part", titre: "Glyphosate dans les rivières" },
  { key: "air_no2", titre: "Dioxyde d'azote dans l'air" },
  { key: "ind_co2", titre: "CO₂ des industriels" },
];

const mega = (v: number, unite: string) => unite === "t/an" && v >= 1e6;
const POLLUANTS: Record<string, string> = { co2: "CO₂", nox: "NOx", so2: "SO₂", cov: "COV", metaux: "métaux", pm10: "PM10", nh3: "ammoniac", pfas: "PFAS" };
const tonnes = (kg: number) => {
  const [v, u] = kg >= 1e9 ? [kg / 1e9, "millions de tonnes"] : [kg / 1e3, "tonnes"];
  return `${v.toLocaleString("fr-FR", { maximumFractionDigits: v < 10 ? 1 : 0 })} ${v < 2 ? u.replace("millions", "million") : u}`;
};
const pct = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, signDisplay: "always" });

function Col({ items, sens }: { items: Rang[]; sens: "hausse" | "baisse" }) {
  return (
    <div>
      <p className={`mb-2 text-xs font-medium uppercase tracking-[0.14em] ${sens === "hausse" ? "text-rose-300" : "text-teal-300"}`}>
        {sens === "hausse" ? "↗ En hausse" : "↘ En baisse"} · {items.length}
      </p>
      {items.length === 0 ? (
        <p className="text-sm text-white/40">Aucun département.</p>
      ) : (
        <ol className="space-y-1 text-sm">
          {items.slice(0, 8).map((x) => (
            <li key={x.zone} className="flex items-baseline justify-between gap-3">
              {x.fiche ? (
                <Link href={`/territoire/dep/${x.zone.slice(1)}#tendances`} className="truncate text-white/80 hover:text-white">
                  {x.nom} <span className="text-white/30">{x.zone.slice(1)}</span>
                </Link>
              ) : (
                <span className="truncate text-white/80">
                  {x.nom} <span className="text-white/30">{x.zone.slice(1)}</span>
                </span>
              )}
              {x.t.penteRel != null && (
                <span className={`pp-num shrink-0 text-xs ${sens === "hausse" ? "text-rose-300" : "text-teal-300"}`}>{pct.format(x.t.penteRel)} %/an</span>
              )}
            </li>
          ))}
        </ol>
      )}
      {items.length > 8 && <p className="mt-1 text-xs text-white/35">et {items.length - 8} autres</p>}
    </div>
  );
}

async function Classement({ k, titre }: { k: string; titre: string }) {
  const c = await classementTendances(k);
  if (!c || c.hausse.length + c.baisse.length + c.stable === 0) return null;
  return (
    <article className="rounded-3xl bg-white/[0.03] p-5 ring-1 ring-white/10">
      <h3 className="font-semibold">{titre}</h3>
      <p className="mb-4 text-xs text-white/45">
        {c.stable} département{c.stable > 1 ? "s" : ""} sans évolution nette{c.court ? `, ${c.court} sans assez d'années mesurées` : ""}
      </p>
      <div className="grid gap-5 sm:grid-cols-2">
        <Col items={c.hausse} sens="hausse" />
        <Col items={c.baisse} sens="baisse" />
      </div>
    </article>
  );
}

export default async function Page() {
  const [f, fr] = await Promise.all([france(), seriesZone("FR")]);
  const accent = Object.fromEntries(MILIEUX.map((m) => [m.key, m.accent]));
  const tuiles = (fr?.series ?? []).filter((s) => ["robinet_no3", "riv_no3", "nap_no3", "riv_gly_part", "air_no2", "air_pm25", "ind_co2", "ind_so2"].includes(s.key));

  return (
    <main id="contenu" className="pp-page min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-8 text-white sm:px-10">
      <div className="mx-auto max-w-6xl pb-16">
        <SiteNav current="/tendances" />
        <header className="mb-10 max-w-3xl">
          <p className="pp-eyebrow text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Tendances dans le temps</p>
          <h1 className="pp-display mt-2 text-4xl tracking-tight sm:text-6xl">Ce qui monte, ce qui baisse</h1>
          <p className="mt-4 text-white/60">
            Chaque courbe reprend toutes les mesures publiques disponibles, année par année : l&apos;eau du robinet depuis 2016, les rivières et
            les nappes depuis 2000, l&apos;air depuis 2021, les rejets déclarés par les industriels depuis 2003. Une tendance n&apos;est annoncée
            que si elle est nette.
          </p>
          <p className="mt-3 text-sm text-white/45">
            Pour l&apos;air jour par jour sur l&apos;année écoulée, archivé chaque matin :{" "}
            <Link href="/historique" className="text-teal-300 hover:text-teal-200">
              l&apos;historique
            </Link>
            .
          </p>
        </header>

        {!f || !fr ? (
          <p className="rounded-2xl bg-white/5 p-5 text-white/60 ring-1 ring-white/10">
            Les séries sont en cours de collecte. Elles apparaîtront ici après la prochaine mise à jour des données.
          </p>
        ) : (
          <>
            <section className="mb-12" aria-label="En un coup d'œil">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {tuiles.map((s) => {
                  const iLast = s.zone.reduce<number>((m, v, i) => (v != null && s.ind.annees[i] !== fr.partielle ? i : m), -1);
                  // dernière année encore mal remplie : les analyses de rivière arrivent avec des mois de retard
                  const manque = iLast > 0 && s.n[iLast - 1] ? 1 - (s.n[iLast] ?? 0) / s.n[iLast - 1] : 0;
                  const last = [...s.zone].map((v, i) => [v, s.ind.annees[i]] as const).reverse().find(([v, y]) => v != null && y !== fr.partielle);
                  return (
                    <div key={s.key} className="flex flex-col rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
                      <p className="pp-tile-label normal-case! tracking-[0.04em]! text-white/60">{s.ind.court}</p>
                      <p className="pp-tile-num mt-1.5 text-[2.3rem] leading-none">
                        {!last
                          ? "–"
                          : mega(last[0]!, s.ind.unite)
                            ? (last[0]! / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })
                            : last[0]!.toLocaleString("fr-FR", { maximumFractionDigits: s.ind.dec ?? 1 })}
                        <span className="ml-1.5 font-sans text-sm font-normal tracking-normal text-white/45">{last && mega(last[0]!, s.ind.unite) ? "millions de t/an" : s.ind.unite}</span>
                      </p>
                      <p className="text-xs text-white/40">{last ? `en ${last[1]}${manque > 0.1 ? `, avec ${Math.round(manque * 100)} % de ${s.ind.milieu === "industrie" ? "déclarants" : "mesures"} en moins qu'en ${last[1] - 1}` : ""}` : ""}</p>
                      <div className="mt-2">
                        <Sparkline v={s.zone} annees={s.ind.annees} partielle={fr.partielle} color={accent[s.ind.milieu]} wide />
                      </div>
                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                        <TrendBadge t={s.t} compact />
                        {(s.t.sens === "hausse" || s.t.sens === "baisse") && s.t.penteRel != null && (
                          <span className="pp-num text-xs text-white/50">
                            {pct.format(s.t.penteRel)} %/an depuis {s.t.debut}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="mb-14" aria-labelledby="france">
              <h2 id="france" className="mb-5 text-2xl font-semibold">
                En France, année par année
              </h2>
              <ZoneTendances zone="FR" nom="France" large />
            </section>

            <section className="mb-14" aria-labelledby="departements">
              <h2 id="departements" className="mb-1 text-2xl font-semibold">
                Département par département
              </h2>
              <p className="mb-5 max-w-2xl text-sm text-white/55">
                Les départements où la pollution augmente le plus vite, et ceux où elle recule. Le rythme est exprimé en pourcentage de la valeur
                habituelle du département, par an.
              </p>
              <div className="grid gap-4 lg:grid-cols-2">
                {CLASSES.map((c) => (
                  <Classement key={c.key} k={c.key} titre={c.titre} />
                ))}
              </div>
            </section>
          </>
        )}

        <section aria-labelledby="methode" className="max-w-3xl text-sm text-white/55">
          <h2 id="methode" className="mb-3 text-lg font-semibold text-white">
            Comment lire ces tendances
          </h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              Une tendance est calculée sur les années mesurées (au moins cinq) : la pente est celle de Theil-Sen, insensible à une année
              exceptionnelle, et le test de Mann-Kendall vérifie qu&apos;elle ne doit pas au hasard (moins de 5 % de chances). Si le test ne tranche
              pas, ou sous 1 % par an, on écrit « sans évolution nette » : cela ne prouve pas que la pollution est stable, surtout pour l&apos;air,
              mesuré ici depuis cinq ans seulement.
            </li>
            <li>L&apos;année en cours est montrée en pointillés et n&apos;entre pas dans le calcul : ses mesures ne sont pas toutes publiées.</li>
            <li>
              Rivières et nappes : pour comparer des années entre elles, on ne garde que les stations suivies au moins six années sur dix (toutes
              les stations si un département en compte moins de trois).
            </li>
            <li>
              Industrie : les établissements ne déclarent leurs rejets qu&apos;au-dessus de seuils. Une baisse peut venir d&apos;une fermeture ou
              d&apos;un passage sous le seuil. 2003, première année du registre, compte environ un quart de déclarants en moins.
            </li>
            <li>
              La variation totale compare la moyenne des trois premières années à celle des trois dernières.
            </li>
            <li>
              Sources : Hub&apos;Eau (contrôle sanitaire des ARS, agences de l&apos;eau, OFB, banque ADES du BRGM), LCSQA (mesures des AASQA),
              registre IREP (Géorisques), Licence Ouverte 2.0.{" "}
              <Link href="/donnees" className="text-teal-300 hover:text-teal-200">
                Toutes les données →
              </Link>
            </li>
          </ul>
          {f?.ecartees && f.ecartees.length > 0 && (
            <details className="mt-4 text-xs text-white/45">
              <summary className="cursor-pointer hover:text-white/70">
                {f.ecartees.length} déclarations industrielles écartées des courbes, manifestement erronées à la source
              </summary>
              <p className="mt-2">
              Très au-dessus des autres années du même site, ou au-delà de ce qu&apos;aucun site français ne rejette :{" "}
              {f.ecartees.map(([, nom, k, y, q]) => `${nom} en ${y} (${POLLUANTS[k] ?? k}, ${tonnes(q)} déclarées)`).join(" ; ")}.
              </p>
            </details>
          )}
          {f && <p className="mt-4 text-xs text-white/35">Mis à jour le {new Date(f.updated).toLocaleDateString("fr-FR")}.</p>}
        </section>
      </div>
    </main>
  );
}
