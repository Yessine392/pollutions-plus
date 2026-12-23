// Section de la fiche commune ajoutée avec l'outre-mer : le sol et l'agriculture (radon,
// pesticides achetés, anciens sites industriels, zone vulnérable aux nitrates, chlordécone aux Antilles).
import type { CommuneExtra } from "@/lib/commune-extra";

const nf = (v: number, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
const kg = (v: number) => (v >= 1000 ? `${nf(v / 1000, v >= 100000 ? 0 : 1)} t` : `${nf(v)} kg`);

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "alert" | "warn" }) {
  const ring = tone === "alert" ? "bg-rose-500/10 ring-rose-400/25" : tone === "warn" ? "bg-amber-400/10 ring-amber-300/20" : "bg-white/5 ring-white/10";
  const txt = tone === "alert" ? "text-rose-300" : tone === "warn" ? "text-amber-200" : "text-white";
  return (
    <div className={`rounded-2xl p-4 ring-1 ${ring}`}>
      <p className="pp-tile-label text-white/45">{label}</p>
      <p className={`pp-tile-num mt-1 text-[1.9rem] leading-tight ${txt}`}>{value}</p>
      {sub && <p className="mt-1 text-xs leading-relaxed text-white/55">{sub}</p>}
    </div>
  );
}

const RADON = { 1: "Faible", 2: "Faible, avec failles ou mines", 3: "Significatif" } as const;

/** Barres annuelles (maximum de chlordécone par an), échelle racine pour garder lisibles les petites valeurs. */
function Bars({ annees, vals, lim }: { annees: string[]; vals: (number | null)[]; lim: number }) {
  const top = Math.max(lim * 2, ...vals.map((v) => v ?? 0));
  const W = 16;
  const H = 40;
  const y = (v: number) => H - (Math.sqrt(v) / Math.sqrt(top)) * (H - 2);
  return (
    <svg viewBox={`0 0 ${annees.length * W} ${H + 12}`} className="h-[52px]" style={{ width: annees.length * W }} aria-hidden="true">
      {vals.map((v, i) =>
        v == null ? (
          <rect key={i} x={i * W + 3} y={H - 1} width={W - 6} height={1} fill="color-mix(in srgb, var(--color-white) 20%, transparent)" />
        ) : (
          <rect key={i} x={i * W + 3} y={Math.min(y(v), H - 1.5)} width={W - 6} height={Math.max(1.5, H - y(v))} rx={1.5} fill={v > lim ? "#f97316" : v > 0 ? "#38bdf8" : "#64748b"} />
        ),
      )}
      <line x1={0} x2={annees.length * W} y1={y(lim)} y2={y(lim)} stroke="color-mix(in srgb, var(--color-white) 50%, transparent)" strokeDasharray="2 2" />
      {annees.map((a, i) => (
        <text key={a} x={i * W + W / 2} y={H + 10} fontSize={7.5} textAnchor="middle" fill="color-mix(in srgb, var(--color-white) 45%, transparent)">
          {a.slice(2)}
        </text>
      ))}
    </svg>
  );
}

export function SolSection({ x, nom }: { x: CommuneExtra; nom: string }) {
  const p = x.pesticides;
  const c = x.casias;
  const ch = x.chlordecone;
  if (x.radon == null && !p && !c && !ch && x.zv == null) return null;
  return (
    <section className="mb-10">
      <h2 id="sol" className="mb-1 scroll-mt-6 text-xl font-semibold">Le sol, l&apos;agriculture et la géologie</h2>
      <p className="mb-4 text-sm text-white/55">Ce que le sous-sol, les champs et l&apos;histoire industrielle laissent autour de {nom}.</p>

      {ch && (
        <div className="mb-4 rounded-2xl bg-orange-500/[0.07] p-4 ring-1 ring-orange-300/20">
          <p className="pp-tile-label text-orange-200/80">Chlordécone</p>
          <p className="mt-1 text-sm leading-relaxed text-white/75">
            L&apos;insecticide des bananeraies, interdit en 1993, contamine encore les sols, les rivières et les nappes des Antilles.
            {ch.robinet
              ? ` Au robinet de ${nom}, ${nf(ch.robinet.n)} analyses depuis ${ch.debut.slice(0, 4)} : ${
                  ch.robinet.over ? `${nf(ch.robinet.over)} au-dessus de la limite de 0,1 µg/L (maximum ${nf(ch.robinet.max, 2)} µg/L).` : ch.robinet.nq ? `quantifiée ${nf(ch.robinet.nq)} fois, jamais au-dessus de la limite de 0,1 µg/L.` : "jamais quantifiée."
                }`
              : ""}
          </p>
          {ch.proches.length > 0 && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {ch.proches.map((s) => (
                <li key={s.nom} className="rounded-xl bg-black/20 px-3 py-2">
                  <p className="truncate text-sm text-white/85">{s.nom}</p>
                  <p className="text-xs text-white/50">
                    {s.milieu === "nap" ? "eau souterraine" : "rivière"} · {nf(s.d, 1)} km ·{" "}
                    {s.nq ? (
                      <span className={s.max > ch.limite ? "text-orange-300" : "text-sky-300"}>maximum {nf(s.max, 2)} µg/L</span>
                    ) : (
                      "jamais quantifiée"
                    )}
                  </p>
                  <Bars annees={ch.annees} vals={s.annuel} lim={ch.limite} />
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-white/40">Maximum par année · pointillés : 0,1 µg/L. Hub&apos;Eau (offices de l&apos;eau, BRGM, ARS).</p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {x.radon != null && (
          <Tile
            label="Radon"
            value={`Catégorie ${x.radon}`}
            sub={`${RADON[x.radon]}.${x.radon === 3 ? " Mesurer le radon dans son logement est recommandé, surtout au rez-de-chaussée et en sous-sol." : " Aérer chaque jour reste la meilleure protection."}`}
            tone={x.radon === 3 ? "alert" : x.radon === 2 ? "warn" : undefined}
          />
        )}
        {p ? (
          <Tile
            label={`Pesticides achetés (${p.annee})`}
            value={`${nf(p.kgKm2)} kg/km²`}
            sub={`${kg(p.kg)} de substances actives achetées dans le code postal ${p.cp.replace(/\+/g, ", ")}${p.communes > 1 ? ` (${p.communes} communes)` : ""}${p.cmr ? `, dont ${kg(p.cmr)} cancérogènes, mutagènes ou reprotoxiques` : ""}${p.gly ? ` et ${kg(p.gly)} de glyphosate` : ""}. Le lieu d'achat n'est pas forcément le lieu d'épandage.`}
          />
        ) : (
          x.radon != null &&
          !x.drom && <Tile label="Pesticides achetés" value="–" sub="Pas d'achat déclaré dans ce code postal (ou secret statistique)." />
        )}
        {c && (
          <Tile
            label="Anciens sites industriels"
            value={nf(c.n)}
            sub={`garages, usines, dépôts, pressings recensés dans la commune (${nf(c.parKm2, 1)} par km²)${c.actifs ? `, dont ${nf(c.actifs)} encore en activité` : ""}. Un site recensé n'est pas forcément pollué.`}
          />
        )}
        {x.zv != null && (
          <Tile
            label="Nitrates agricoles"
            value={x.zv ? "Zone vulnérable" : "Hors zone"}
            sub={
              x.zv
                ? `Le centre de la commune est classé en zone vulnérable aux nitrates (bassin ${x.zv.bassin}) : les agriculteurs y suivent un programme d'action obligatoire.`
                : "Le centre de la commune n'est pas en zone vulnérable aux nitrates d'origine agricole."
            }
            tone={x.zv ? "warn" : undefined}
          />
        )}
      </div>
      <p className="mt-2 text-xs text-white/40">
        IRSN (radon), Banque nationale des ventes de produits phytosanitaires (pesticides), Géorisques (CASIAS), Sandre (zones vulnérables).
      </p>
    </section>
  );
}
