"use client";

import { useMemo } from "react";
import type { Place } from "./PollutionMap";
import { BAIGNADE_Q, BIV_COLORS, BIV_KEYS, TERR, type TerrLayers, type TerrKey, bivariate, classify, communeValues, fmtKg, isBiv, legend, terrKeys } from "@/lib/territoire";

const fmt = (v: number) => v.toLocaleString("fr-FR");

/** Panneau de la vue Territoire : choix de la couche, chiffre clé, légende, palmarès et sources. */
export default function TerritoirePanel({
  terrKey,
  setTerrKey,
  data,
  onPick,
}: {
  terrKey: TerrKey;
  setTerrKey: (k: TerrKey) => void;
  data: TerrLayers;
  onPick: (p: Place) => void;
}) {
  const t = TERR[terrKey];
  const ready = t.files.every((f) => data[f]);
  const biv = useMemo(() => (isBiv(terrKey) ? bivariate(terrKey, data) : null), [terrKey, data]);
  const classes = useMemo(() => {
    const v = communeValues(terrKey, data);
    return v ? classify(terrKey, v) : null;
  }, [terrKey, data]);

  // Chiffre clé et palmarès de la couche en cours
  const stat = useMemo(() => {
    if (terrKey === "pesticides" && data.pesticides) {
      const rows = data.pesticides.rows;
      // les groupes de grandes villes recouvrent des codes postaux : le total vient du fichier
      const [kg, cmr, gly] = data.pesticides.total ?? [2, 3, 4].map((i) => rows.reduce((s, r) => s + (r[i] as number), 0));
      return {
        big: fmtKg(kg),
        text: `de substances actives achetées en ${data.pesticides.annee}, dont ${fmtKg(cmr)} classées cancérogènes, mutagènes ou toxiques pour la reproduction et ${fmtKg(gly)} de glyphosate.`,
        topTitle: "Codes postaux les plus chargés (kg/km²)",
        top: [...rows]
          .filter((r) => r[5] >= 20)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map((r) => ({ key: r[0], label: `${r[0].replace(/\+/g, ", ")} (${r[6].length} commune${r[6].length > 1 ? "s" : ""})`, value: `${fmt(Math.round(r[1]))} kg/km²` })),
      };
    }
    if (terrKey === "casias" && data.casias) {
      const v = Object.values(data.casias.v);
      return {
        big: fmt(data.casias.total),
        text: `anciens sites industriels et activités de service recensés dans ${fmt(v.length)} communes.${data.sis ? ` Et ${fmt(data.sis.rows.length)} secteurs d'information sur les sols (points jaunes), où une étude de sol est obligatoire avant de construire.` : ""}`,
        topTitle: "Communes qui en comptent le plus",
        top: [] as { key: string; label: string; value: string }[],
      };
    }
    if (terrKey === "radon" && data.radon) {
      const v = Object.values(data.radon.v);
      const n3 = v.filter((x) => x === 3).length;
      return {
        big: fmt(n3),
        text: `communes à potentiel radon significatif (catégorie 3) sur ${fmt(v.length)}. Bretagne, Massif central, Vosges et Corse en tête.`,
        topTitle: "",
        top: [],
      };
    }
    if (terrKey === "baignade" && data.baignade) {
      const c = data.baignade.columns;
      const iQ = c.indexOf("qualite");
      const rows = data.baignade.rows;
      const bad = rows.filter((r) => r[iQ] === 1);
      const iN = c.indexOf("nom");
      const iCom = c.indexOf("commune");
      const iLon = c.indexOf("lon");
      const iLat = c.indexOf("lat");
      return {
        big: fmt(bad.length),
        text: `sites de baignade classés en qualité insuffisante, sur ${fmt(rows.length)} surveillés. ${fmt(rows.filter((r) => r[iQ] === 4).length)} sont excellents.`,
        topTitle: "Quelques sites insuffisants",
        top: bad.slice(0, 6).map((r) => ({
          key: `${r[iN]}${r[iLon]}`,
          label: `${String(r[iN]).toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase())}`,
          value: String(r[iCom]),
          place: { label: String(r[iCom]), lat: r[iLat] as number, lon: r[iLon] as number, citycode: String(r[c.indexOf("insee")]) },
        })),
      };
    }
    return null;
  }, [terrKey, data]);

  const leg = legend(terrKey, classes);
  const sources = t.files.map((f) => data[f]?.source).filter(Boolean) as string[];

  return (
    <div className="pp-stagger space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {terrKeys
          .filter((k) => !isBiv(k))
          .map((k) => (
            <button
              key={k}
              onClick={() => setTerrKey(k)}
              data-active={terrKey === k}
              aria-pressed={terrKey === k}
              className="pp-chip"
            >
              {TERR[k].short}
            </button>
          ))}
        <button onClick={() => !isBiv(terrKey) && setTerrKey("x-pest")} data-active={isBiv(terrKey)} aria-pressed={isBiv(terrKey)} className="pp-chip">
          Croiser
        </button>
      </div>
      {isBiv(terrKey) && (
        <div className="pp-seg flex gap-1 rounded-xl p-0.5" role="group" aria-label="Mesures croisées">
          {BIV_KEYS.map((k) => (
            <button key={k} onClick={() => setTerrKey(k)} data-active={terrKey === k} aria-pressed={terrKey === k} className="pp-seg-btn flex-1 rounded-lg px-1.5 py-1.5 text-[11px]">
              {TERR[k].short}
            </button>
          ))}
        </div>
      )}
      <p className="text-xs leading-relaxed text-white/65">{t.blurb}</p>
      {!ready && <p className="text-xs text-white/45">Chargement des données…</p>}
      {biv && <BivLegend biv={biv} />}
      {stat && (
        <div className="pp-kpi">
          <p className="pp-accent-text">{stat.big}</p>
          <p className="text-xs leading-relaxed text-white/70">{stat.text}</p>
        </div>
      )}
      {leg.length > 0 && (
        <ul className="space-y-1">
          {leg.map((l) => (
            <li key={l.label} className="flex items-center gap-2 text-[11px] text-white/65">
              <span className="h-2.5 w-5 shrink-0 rounded-sm ring-1 ring-white/10" style={{ background: l.color }} />
              {l.label}
            </li>
          ))}
          {terrKey === "casias" && data.sis && (
            <li className="flex items-center gap-2 text-[11px] text-white/65">
              <span className="ml-1.5 h-2.5 w-2.5 shrink-0 rounded-full border border-orange-900 bg-amber-200" />
              <span className="ml-1.5">secteur d&apos;information sur les sols</span>
            </li>
          )}
        </ul>
      )}
      {stat && stat.top.length > 0 && (
        <div>
          <p className="mb-1 pp-eyebrow">{stat.topTitle}</p>
          <ol className="space-y-0.5">
            {stat.top.map((r) => {
              const pl = (r as { place?: Place }).place;
              return (
                <li key={r.key}>
                  <button
                    disabled={!pl}
                    onClick={() => pl && onPick(pl)}
                    className="flex w-full items-baseline gap-2 pp-row rounded-lg px-2 py-1 text-left text-xs"
                  >
                    <span className="flex-1 truncate text-white/80">{r.label}</span>
                    <span className="pp-num text-white/55">{r.value}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {terrKey === "baignade" && (
        <p className="text-[11px] text-white/40">
          Points agrandis : qualité {BAIGNADE_Q[2].label.toLowerCase()} ou {BAIGNADE_Q[1].label.toLowerCase()}. Survolez un point pour le détail.
        </p>
      )}
      {sources.length > 0 && (
        <p className="text-[11px] leading-relaxed text-white/40">
          Sources : {sources.join(" · ")}.
        </p>
      )}
    </div>
  );
}

const fmtD = (v: number, d: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });

/** Légende carrée de la carte bivariée : 3 × 3 cases, avec le nombre de communes dans chaque case. */
function BivLegend({ biv }: { biv: NonNullable<ReturnType<typeof bivariate>> }) {
  const d = biv.key === "x-pfas" ? 2 : 0;
  const total = biv.counts.flat().reduce((a, b) => a + b, 0);
  const lim = (f: number) => fmtD(biv.yLimit * f, 3);
  const both = biv.counts[2][2] + biv.counts[1][2] + biv.counts[2][1];
  return (
    <div className="pp-card flex items-center gap-4 p-3">
      <div className="shrink-0">
        <div className="flex items-stretch gap-1.5">
          <span className="text-[9px] tracking-wide text-cyan-300/80 [writing-mode:vertical-rl] rotate-180">Robinet →</span>
          <div className="grid grid-cols-3 gap-[3px]">
            {[2, 1, 0].map((cy) =>
              [0, 1, 2].map((cx) => (
                <div
                  key={`${cx}${cy}`}
                  title={`${fmt(biv.counts[cy][cx])} communes`}
                  className="flex h-8 w-8 items-center justify-center rounded-[4px] pp-num text-[9px]"
                  style={{
                    background: BIV_COLORS[cy][cx],
                    color: cx + cy >= 3 || cy === 2 ? "rgba(10,14,22,.8)" : "rgba(255,255,255,.75)",
                    boxShadow: cx + cy === 4 ? `0 0 16px ${BIV_COLORS[2][2]}99` : undefined,
                  }}
                >
                  {biv.counts[cy][cx] ? fmt(biv.counts[cy][cx]) : ""}
                </div>
              )),
            )}
          </div>
        </div>
        <p className="mt-1 pl-4 text-[9px] tracking-wide text-pink-300/80">{biv.xLabel.split(" ")[0]} →</p>
      </div>
      <div className="space-y-1 text-[11px] leading-snug text-white/60">
        <p>
          <span className="text-pink-300/90">{biv.xLabel}</span> en tiers : moins de {fmtD(biv.xBreaks[0], d)}, puis jusqu&apos;à{" "}
          {fmtD(biv.xBreaks[1], d)}, puis au-delà ({biv.xUnit}).
        </p>
        <p>
          <span className="text-cyan-300/90">{biv.yLabel}</span>, pire résultat sur un an : moins de {lim(0.25)}, jusqu&apos;à {lim(1)}, puis au-dessus de la limite ({biv.yUnit}).
        </p>
        <p className="text-white/75">
          <span className="pp-num">{fmt(both)}</span> communes sur <span className="pp-num">{fmt(total)}</span> cumulent les deux (cases claires, en haut à droite).
        </p>
      </div>
    </div>
  );
}
