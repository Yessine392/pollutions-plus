import Link from "next/link";
import { fmtMass } from "@/lib/pollutants";
import { communeTendances, type AirKey, type IndKey } from "@/lib/tendances";
import { TrendBadge } from "./TrendBadge";
import { Sparkline, TrendChart } from "./TrendChart";

const ROSE = "rgb(var(--pp-eau))";
const SKY = "rgb(var(--pp-rivieres))";
const INDIGO = "rgb(var(--pp-nappes))";
const TEAL = "rgb(var(--pp-air))";
const ORANGE = "rgb(var(--pp-industrie))";

const AIR_LABEL: Record<AirKey, { nom: string; oms: number }> = {
  no2: { nom: "Dioxyde d'azote (NO₂)", oms: 10 },
  pm10: { nom: "Particules PM10", oms: 15 },
  pm25: { nom: "Particules fines PM2.5", oms: 5 },
  o3: { nom: "Ozone (O₃)", oms: 0 },
};
const IND_LABEL: Record<IndKey, string> = {
  co2: "CO₂",
  nox: "oxydes d'azote",
  so2: "oxydes de soufre",
  pm10: "PM10",
  nh3: "ammoniac",
  cov: "COV",
  metaux: "métaux lourds",
};

function Bloc({ titre, sous, children, badge }: { titre: string; sous?: string; children: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <article className="rounded-3xl bg-white/[0.035] p-4 ring-1 ring-white/10 sm:p-5">
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-medium text-white">{titre}</h3>
          {sous && <p className="text-xs text-white/45">{sous}</p>}
        </div>
        {badge}
      </header>
      {children}
    </article>
  );
}

const km = (d: number) => `${d.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km`;

/** « Comment ça évolue » : les séries longues autour d'une commune. */
export async function CommuneTendancesSection({ insee, nom, here, deps, depCode }: { insee: string; nom: string; here: { lon: number; lat: number }; deps: string[]; depCode: string }) {
  const c = await communeTendances(insee, here, deps);
  if (!c) return null;
  const { partielle } = c;
  const no3 = c.eau.find((e) => e.key === "no3");
  const pest = c.eau.find((e) => e.key === "pest");
  const pfas = c.eau.find((e) => e.key === "pfas");
  const hasPest = pest && pest.max.some((v) => (v ?? 0) > 0);
  const hasPfas = pfas && pfas.max.some((v) => (v ?? 0) > 0);
  const any = no3 || hasPest || hasPfas || c.riviere.length || c.nappe || c.air || c.industrie.length;
  if (!any) return null;
  const depLine = (k: string, annees: number[], from: number[]) => {
    const z = c.depEau[k];
    if (!z) return [];
    // la série du département peut commencer plus tôt : on l'aligne sur les années affichées
    return [{ label: "moyenne du département", v: annees.map((y) => z[from.indexOf(y)] ?? null), color: "var(--color-white)", kind: "ref" as const }];
  };

  return (
    <section className="mb-10" aria-labelledby="evolution">
      <h2 id="evolution" className="mb-1 text-xl font-semibold">
        Comment ça évolue
      </h2>
      <p className="mb-5 max-w-2xl text-sm text-white/55">
        Les mesures année par année autour de {nom}, aussi loin que les données publiques remontent. La tendance n&apos;est annoncée que si elle
        est nette sur au moins cinq années mesurées (méthodes de Theil-Sen et de Mann-Kendall).{" "}
        <Link href="/tendances" className="text-teal-300 hover:text-teal-200">
          Les tendances en France →
        </Link>
      </p>
      <div className="space-y-4">
        {no3 && (
          <Bloc
            titre="Nitrates dans l'eau du robinet"
            sous={`moyenne de chaque année à ${nom}, en mg/L · ${no3.annees[0]}–${no3.annees[no3.annees.length - 1]}`}
            badge={<TrendBadge t={no3.t} unite="mg/L" />}
          >
            <TrendChart
              annees={no3.annees}
              unite="mg/L"
              label={`Nitrates dans l'eau du robinet à ${nom}, année par année`}
              partielle={partielle}
              repere={{ v: 50, label: "limite 50 mg/L" }}
              tendance={no3.t.sens === "court" ? null : no3.t}
              series={[
                { label: nom, v: no3.moy, color: ROSE },
                { label: "pire analyse de l'année", v: no3.max, color: ROSE, kind: "points" },
                ...depLine("robinet_no3", no3.annees, no3.annees),
              ]}
            />
          </Bloc>
        )}
        {(hasPest || hasPfas) && (
          <div className="grid gap-4">
            {hasPest && pest && (
              <Bloc titre="Pesticides dans l'eau du robinet" sous="pire analyse de chaque année (total des pesticides), en µg/L" badge={<TrendBadge t={pest.t} unite="µg/L" />}>
                <TrendChart
                  annees={pest.annees}
                  unite="µg/L"
                  dec={3}
                  height={200}
                  label={`Pesticides dans l'eau du robinet à ${nom}, année par année`}
                  partielle={partielle}
                  repere={{ v: 0.5, label: "limite 0,5 µg/L" }}
                  series={[{ label: "pire analyse", v: pest.max, color: ROSE }]}
                />
              </Bloc>
            )}
            {hasPfas && pfas && (
              <Bloc titre="PFAS dans l'eau du robinet" sous="pire analyse de chaque année (somme de 20 PFAS), en µg/L">
                <TrendChart
                  annees={pfas.annees}
                  unite="µg/L"
                  dec={3}
                  height={200}
                  label={`PFAS dans l'eau du robinet à ${nom}, année par année`}
                  partielle={partielle}
                  repere={{ v: 0.1, label: "limite 0,1 µg/L" }}
                  series={[{ label: "pire analyse", v: pfas.max, color: ROSE }]}
                />
                <p className="mt-2 text-[11px] text-white/40">Les PFAS ne sont recherchés dans l&apos;eau du robinet que depuis peu (obligatoires partout depuis janvier 2026) : trop tôt pour une tendance.</p>
              </Bloc>
            )}
          </div>
        )}
        {c.riviere.map((r) => (
          <Bloc
            key={r.key}
            titre={r.key === "no3" ? "Nitrates dans la rivière" : "Glyphosate dans la rivière"}
            sous={`${r.nom} · à ${km(r.d)} · ${r.key === "no3" ? "moyenne de chaque année, en mg/L" : "pire analyse de chaque année, en µg/L"}`}
            badge={<TrendBadge t={r.t} unite={r.key === "no3" ? "mg/L" : "µg/L"} />}
          >
            <TrendChart
              annees={r.annees}
              unite={r.key === "no3" ? "mg/L" : "µg/L"}
              dec={r.key === "no3" ? 1 : 3}
              label={`${r.key === "no3" ? "Nitrates" : "Glyphosate"} dans la rivière (${r.nom}), année par année`}
              partielle={partielle}
              repere={r.key === "no3" ? { v: 50, label: "50 mg/L" } : { v: 0.1, label: "repère eau potable 0,1 µg/L" }}
              tendance={r.t.sens === "court" ? null : r.t}
              series={
                r.key === "no3"
                  ? [
                      { label: "moyenne de la station", v: r.moy, color: SKY },
                      { label: "pire analyse de l'année", v: r.max, color: SKY, kind: "points" },
                      ...depLine("riv_no3", r.annees, r.annees).map((x) => ({ ...x, label: "médiane du département" })),
                    ]
                  : [{ label: "pire analyse de l'année", v: r.max, color: SKY }]
              }
            />
          </Bloc>
        ))}
        {c.nappe && (
          <Bloc
            titre="Nitrates dans la nappe souterraine"
            sous={`point d'eau de ${c.nappe.nom || "la commune voisine"} · à ${km(c.nappe.d)} · moyenne de chaque année, en mg/L`}
            badge={<TrendBadge t={c.nappe.t} unite="mg/L" />}
          >
            <TrendChart
              annees={c.nappe.annees}
              unite="mg/L"
              label={`Nitrates dans la nappe souterraine près de ${nom}, année par année`}
              partielle={partielle}
              repere={{ v: 50, label: "50 mg/L" }}
              tendance={c.nappe.t.sens === "court" ? null : c.nappe.t}
              series={[
                { label: "moyenne du point d'eau", v: c.nappe.moy, color: INDIGO },
                { label: "pire analyse de l'année", v: c.nappe.max, color: INDIGO, kind: "points" },
                ...depLine("nap_no3", c.nappe.annees, c.nappe.annees).map((x) => ({ ...x, label: "médiane du département" })),
              ]}
            />
          </Bloc>
        )}
        {c.air && c.air.series.length > 0 && (
          <Bloc titre="L'air mesuré par la station la plus proche" sous={`${c.air.nom} (${c.air.commune}) · à ${km(c.air.d)} · moyenne annuelle, en µg/m³`}>
            <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
              {c.air.series.map((s) => (
                <div key={s.key}>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-white/80">{AIR_LABEL[s.key].nom}</p>
                    <TrendBadge t={s.t} compact />
                  </div>
                  <TrendChart
                    annees={c.air!.annees}
                    unite="µg/m³"
                    height={170}
                    label={`${AIR_LABEL[s.key].nom}, station ${c.air!.nom}, année par année`}
                    partielle={partielle}
                    repere={AIR_LABEL[s.key].oms ? { v: AIR_LABEL[s.key].oms, label: `OMS ${AIR_LABEL[s.key].oms}` } : undefined}
                    series={[{ label: "moyenne annuelle", v: s.v, color: TEAL }]}
                  />
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-white/40">
              Mesures horaires des associations de surveillance (LCSQA, depuis 2021). Une année n&apos;est comptée que si les trois quarts de ses
              heures sont mesurés. Repères : valeurs guides annuelles de l&apos;OMS (2021).
            </p>
          </Bloc>
        )}
        {c.industrie.length > 0 && (
          <Bloc titre="Les rejets des industriels voisins, année par année" sous="déclarations au registre IREP, à moins de 10 km">
            <ul className="divide-y divide-white/5">
              {c.industrie.map((x) => {
                const last = [...x.v].reverse().find((v) => v != null) ?? null;
                return (
                  <li key={x.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-white">{x.nom}</p>
                      <p className="text-xs text-white/45">
                        {x.commune} · {km(x.d)} · {IND_LABEL[x.key]}
                        {last != null && <> · {fmtMass(last)} la dernière année</>}
                      </p>
                    </div>
                    <Sparkline v={x.v} annees={x.annees} color={ORANGE} />
                    <TrendBadge t={x.t} compact />
                  </li>
                );
              })}
            </ul>
          </Bloc>
        )}
      </div>
      <p className="mt-3 text-xs text-white/40">
        Sources : Hub&apos;Eau (contrôle sanitaire des ARS, agences de l&apos;eau, OFB, BRGM), LCSQA, registre IREP (Géorisques).{" "}
        <Link href={`/territoire/dep/${depCode}#tendances`} className="text-white/60 underline decoration-white/20 hover:text-white">
          Les tendances du département
        </Link>
        .
      </p>
    </section>
  );
}
