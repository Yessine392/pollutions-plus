// Section de la fiche commune : l'artificialisation des sols. Combien de champs, prairies et forêts
// la commune a consommés chaque année depuis 2011 (Cerema), pour quoi faire, à quel rythme depuis la
// loi Climat et résilience, et quelle part de son sol est aujourd'hui artificialisée ou imperméable (OCS GE).
import type { CommuneArtif } from "@/lib/commune-artif";
import { ARTIF_RAMP, FOOT_HA } from "@/lib/territoire";
import { encre } from "@/lib/theme";

const nf = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
const ha = (v: number) => `${nf(v, v < 1 ? 2 : v < 10 ? 1 : 0)} ha`;

const PARTS = [
  { k: "hab", label: "Logement", color: "#e9906a" },
  { k: "act", label: "Activité économique", color: "#d6b46a" },
  { k: "infra", label: "Routes et rail", color: "#94a3b8" },
  { k: "autre", label: "Mixte ou inconnue", color: "#64748b" },
] as const;

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "warn" | "good" }) {
  const ring = tone === "warn" ? "bg-amber-400/10 ring-amber-300/20" : tone === "good" ? "bg-emerald-400/10 ring-emerald-300/20" : "bg-white/5 ring-white/10";
  const txt = tone === "warn" ? "text-amber-200" : tone === "good" ? "text-emerald-200" : "text-white";
  return (
    <div className={`rounded-2xl p-4 ring-1 ${ring}`}>
      <p className="pp-tile-label text-white/45">{label}</p>
      <p className={`pp-tile-num mt-1 text-[1.9rem] leading-tight ${txt}`}>{value}</p>
      {sub && <p className="mt-1 text-xs leading-relaxed text-white/55">{sub}</p>}
    </div>
  );
}

/** Barres annuelles : la période de référence de la loi (2011-2021) et, depuis 2021, le plafond
 * moyen qui correspondrait à une division par deux (pointillés). */
function Years({ a }: { a: CommuneArtif }) {
  const v = a.annuel!;
  const top = Math.max(...v, a.rythme ? a.rythme.ref : 0, 0.01);
  const W = 30;
  const H = 96;
  const y = (x: number) => H - (x / top) * (H - 14);
  const i21 = a.annees.indexOf(2021);
  const cap = a.rythme ? a.rythme.ref / 2 : null;
  return (
    <svg viewBox={`0 0 ${v.length * W} ${H + 16}`} className="w-full" role="img" aria-label="Hectares consommés chaque année">
      {i21 > 0 && <rect x={i21 * W} y={0} width={(v.length - i21) * W} height={H} fill="color-mix(in srgb, var(--color-white) 3.5%, transparent)" rx={6} />}
      {v.map((x, i) => (
        <g key={i}>
          <title>{`${a.annees[i]} : ${ha(x)}`}</title>
          <rect
            x={i * W + 6}
            y={Math.min(y(x), H - 1.5)}
            width={W - 12}
            height={Math.max(1.5, H - y(x))}
            rx={3}
            fill={i >= i21 && i21 > 0 ? (cap != null && x > cap ? ARTIF_RAMP[4] : ARTIF_RAMP[2]) : ARTIF_RAMP[3]}
            opacity={x > 0 ? 0.9 : 0.35}
          />
          <text x={i * W + W / 2} y={H + 12} fontSize={9} textAnchor="middle" fill="color-mix(in srgb, var(--color-white) 45%, transparent)">
            {String(a.annees[i]).slice(2)}
          </text>
        </g>
      ))}
      {cap != null && i21 > 0 && (
        <>
          <line x1={i21 * W} x2={v.length * W} y1={y(cap)} y2={y(cap)} stroke="color-mix(in srgb, var(--color-white) 60%, transparent)" strokeDasharray="3 3" />
          <text x={v.length * W - 4} y={y(cap) - 4} fontSize={8.5} textAnchor="end" fill="color-mix(in srgb, var(--color-white) 72%, transparent)">
            moitié du rythme 2011-2021
          </text>
        </>
      )}
    </svg>
  );
}

export function ArtifSection({ a, nom, mapUrl }: { a: CommuneArtif | null; nom: string; mapUrl: string }) {
  if (!a || (a.ha == null && !a.ocs)) return null;
  const total = a.parts ? a.parts.hab + a.parts.act + a.parts.infra + a.parts.autre : 0;
  const r = a.rythme;
  const ratio = r && r.ref > 0 ? r.depuis / r.ref : null;
  const [d0, d1] = a.periode;
  const cmp = (x: number | null, ref: number | null, what: string) =>
    x == null || ref == null || ref <= 0 ? "" : ` ${x > ref * 1.5 ? `Bien plus que la moyenne ${what}` : x > ref * 1.1 ? `Plus que la moyenne ${what}` : x < ref * 0.67 ? `Bien moins que la moyenne ${what}` : x < ref * 0.9 ? `Moins que la moyenne ${what}` : `Proche de la moyenne ${what}`} (${nf(ref, ref < 1 ? 2 : 1)} %).`;
  return (
    <section className="mb-10" aria-labelledby="artif">
      <h2 id="artif" className="mb-1 text-xl font-semibold">
        Béton et terres naturelles
      </h2>
      <p className="mb-4 text-sm text-white/55">
        Les champs, prairies et forêts que {nom} a transformés en logements, zones d&apos;activité ou routes, et la part de son sol déjà artificialisée.
      </p>

      {a.ha != null && a.annuel && (
        <div className="mb-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div>
              <p className="pp-tile-label text-white/45">
                Consommés du 1er janvier {d0} au 1er janvier {d1}
              </p>
              <p className="mt-1 text-3xl font-semibold tabular-nums" style={{ color: encre(ARTIF_RAMP[4]) }}>
                {ha(a.ha)}
              </p>
              <p className="mt-1 text-xs text-white/55">
                {a.ha >= 1 ? `soit ${nf(a.ha / FOOT_HA)} terrain${a.ha / FOOT_HA >= 2 ? "s" : ""} de football` : `soit ${nf(a.ha * 1e4)} m²`}
                {a.pct != null && `, ${nf(a.pct, a.pct < 1 ? 2 : 1)} % de la surface de la commune.`}
                {cmp(a.pct, a.dep?.pct ?? null, "du département")}
              </p>
            </div>
            {ratio != null && r && (
              <div className="sm:text-right">
                <p className="pp-tile-label text-white/45">Rythme depuis 2021</p>
                <p className={`mt-1 text-lg font-semibold tabular-nums ${ratio <= 0.5 ? "text-emerald-300" : ratio < 1 ? "text-amber-200" : "text-rose-300"}`}>
                  {r.ref === 0 && r.depuis === 0 ? "aucune" : `${ratio <= 1 ? "−" : "+"}${nf(Math.abs(1 - ratio) * 100)} %`}
                </p>
                <p className="text-xs text-white/50">
                  {ha(r.depuis)} par an contre {ha(r.ref)} en 2011-2021
                </p>
              </div>
            )}
          </div>
          <div className="mt-3">
            <Years a={a} />
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-white/40">
            Hectares consommés chaque année. La loi Climat et résilience impose de diviser par deux, entre 2021 et 2031, la consommation de 2011-2021 (objectif fixé par
            région puis décliné localement), avant le zéro artificialisation nette en 2050. En orange : années au-dessus de ce rythme.
          </p>
          {total > 0 && a.parts && (
            <div className="mt-4">
              <div className="flex h-3 overflow-hidden rounded-full ring-1 ring-white/10" role="img" aria-label="Destination des sols consommés">
                {PARTS.map((p) => {
                  const w = (a.parts![p.k] / total) * 100;
                  return w > 0 ? <div key={p.k} style={{ width: `${w}%`, background: p.color }} title={`${p.label} : ${nf(w)} %`} /> : null;
                })}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/60">
                {PARTS.map((p) =>
                  a.parts![p.k] > 0 ? (
                    <li key={p.k} className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
                      {p.label} <span className="tabular-nums text-white/80">{nf((a.parts![p.k] / total) * 100)} %</span>
                    </li>
                  ) : null,
                )}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {a.ocs && (
          <Tile
            label={`Sol artificialisé${a.ocs.m2 ? ` (${a.ocs.m2})` : ""}`}
            value={`${nf(a.ocs.p2, 1)} %`}
            sub={`de la commune : bâti, routes, parkings, jardins tassés (OCS GE, IGN).${a.ocs.flux != null && a.ocs.m1 ? ` ${a.ocs.flux >= 0 ? "+" : "−"}${ha(Math.abs(a.ocs.flux))} net depuis ${a.ocs.m1}.` : ""}${cmp(a.ocs.p2, a.france.ocs, "française")}`}
            tone={a.france.ocs != null && a.ocs.p2 > a.france.ocs * 2 ? "warn" : undefined}
          />
        )}
        {a.imp && (
          <Tile
            label={`Sol imperméabilisé${a.imp.m2 ? ` (${a.imp.m2})` : ""}`}
            value={`${nf(a.imp.p2, 1)} %`}
            sub={`recouvert de bâtiments, bitume ou béton : la pluie ruisselle au lieu de s'infiltrer.${a.imp.flux != null && a.imp.m1 ? ` ${a.imp.flux >= 0 ? "+" : "−"}${ha(Math.abs(a.imp.flux))} depuis ${a.imp.m1}.` : ""}`}
          />
        )}
        {a.m2ParHab != null ? (
          <Tile
            label="Par habitant gagné"
            value={`${nf(a.m2ParHab)} m²`}
            sub={`consommés pour chaque nouvel habitant entre 2011 et 2022 (+${nf(a.popVar ?? 0)} habitants). Plus c'est bas, plus la commune se densifie au lieu de s'étaler.`}
            tone={a.m2ParHab > 1000 ? "warn" : a.m2ParHab < 200 ? "good" : undefined}
          />
        ) : (
          a.popVar != null &&
          a.popVar <= 0 &&
          (a.ha ?? 0) > 0 && (
            <Tile
              label="Population"
              value={`${a.popVar < 0 ? "−" : ""}${nf(Math.abs(a.popVar))} hab.`}
              sub="entre 2011 et 2022 : la commune a consommé des terres sans gagner d'habitants."
              tone="warn"
            />
          )
        )}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <a href={mapUrl} className="text-teal-300 hover:text-teal-200">
          Voir sur la carte →
        </a>
        <a href="https://mondiagartif.beta.gouv.fr/" target="_blank" rel="noreferrer" className="text-teal-300 hover:text-teal-200">
          Diagnostic complet (Mon Diagnostic Artificialisation) ↗
        </a>
        <a href="https://artificialisation.developpement-durable.gouv.fr/cartographie-artificialisation" target="_blank" rel="noreferrer" className="text-teal-300 hover:text-teal-200">
          Portail de l&apos;artificialisation ↗
        </a>
      </p>
      <p className="mt-2 text-xs text-white/40">
        Cerema, fichiers fonciers (consommation d&apos;espaces naturels, agricoles et forestiers) ; IGN, OCS GE agrégée par Mon Diagnostic Artificialisation. Mis à jour le{" "}
        {a.updated.split("-").reverse().join("/")}.
      </p>
    </section>
  );
}
