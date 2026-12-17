"use client";

import { useMemo } from "react";
import type { Place } from "./PollutionMap";
import { BAIGNADE_Q, TERR, type TerrLayers, type TerrKey, classify, communeValues, fmtKg, legend, terrKeys } from "@/lib/territoire";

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
  const classes = useMemo(() => {
    const v = communeValues(terrKey, data);
    return v ? classify(terrKey, v) : null;
  }, [terrKey, data]);

  // Chiffre clé et palmarès de la couche en cours
  const stat = useMemo(() => {
    if (terrKey === "pesticides" && data.pesticides) {
      const rows = data.pesticides.rows;
      const kg = rows.reduce((s, r) => s + r[2], 0);
      const cmr = rows.reduce((s, r) => s + r[3], 0);
      const gly = rows.reduce((s, r) => s + r[4], 0);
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
      const act = v.reduce((s, x) => s + x[1], 0);
      return {
        big: fmt(data.casias.total),
        text: `anciens sites industriels et activités de service recensés, dont ${fmt(act)} encore en activité, dans ${fmt(v.length)} communes.${data.sis ? ` Et ${fmt(data.sis.rows.length)} secteurs d'information sur les sols (points jaunes), où une étude de sol est obligatoire avant de construire.` : ""}`,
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
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {terrKeys.map((k) => (
          <button
            key={k}
            onClick={() => setTerrKey(k)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition ${
              terrKey === k ? "bg-white text-[#0b0f17] ring-white" : "bg-white/5 text-white/70 ring-white/10 hover:bg-white/10"
            }`}
          >
            {TERR[k].short}
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-white/65">{t.blurb}</p>
      {!ready && <p className="text-xs text-white/45">Chargement des données…</p>}
      {stat && (
        <div className="rounded-2xl bg-fuchsia-500/10 p-4 ring-1 ring-fuchsia-400/20">
          <p className="text-3xl font-semibold tabular-nums text-fuchsia-200">{stat.big}</p>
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
          <p className="mb-1 text-[11px] uppercase tracking-[0.15em] text-white/40">{stat.topTitle}</p>
          <ol className="space-y-0.5">
            {stat.top.map((r) => {
              const pl = (r as { place?: Place }).place;
              return (
                <li key={r.key}>
                  <button
                    disabled={!pl}
                    onClick={() => pl && onPick(pl)}
                    className="flex w-full items-baseline gap-2 rounded-lg px-2 py-1 text-left text-xs enabled:hover:bg-white/5"
                  >
                    <span className="flex-1 truncate text-white/80">{r.label}</span>
                    <span className="tabular-nums text-white/50">{r.value}</span>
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
