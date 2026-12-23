"use client";

import { useEffect, useMemo, useState } from "react";
import type { IndusData } from "@/components/PollutionMap";
import { moitie } from "@/lib/moitie";
import { INDUS, type IndusKey } from "@/lib/pollutants";

// Huit petites cartes dans l'Atlantique, sous le titre, une par polluant : chacune a sa propre géographie, et l'œil la compare
// d'un coup. Un clic affiche le polluant sur la grande carte. Cercles : surface proportionnelle aux rejets,
// rapportée au plus gros site du même polluant.

const L = 96;
const H = 92;
const [O, E, S, N] = [-5.3, 9.7, 41.2, 51.2];
const my = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const x = (lon: number) => 2 + ((lon - O) / (E - O)) * (L - 4);
const y = (lat: number) => 2 + ((my(N) - my(lat)) / (my(N) - my(S))) * (H - 4);

type Polygones = { type: string; coordinates: number[][][] | number[][][][] };

export default function VignettesIndustrie({ data, actif, onChoix }: { data: IndusData; actif: IndusKey; onChoix: (k: IndusKey) => void }) {
  const [contour, setContour] = useState("");
  useEffect(() => {
    let vivant = true;
    fetch("/data/geo/regions.geojson")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { features: { geometry: Polygones }[] } | null) => {
        if (!vivant || !d) return;
        const traits: string[] = [];
        for (const { geometry: g } of d.features)
          for (const poly of (g.type === "Polygon" ? [g.coordinates] : g.coordinates) as number[][][][]) {
            const a = poly[0];
            if (a.length < 24 || a[0][0] < -6 || a[0][0] > 11 || a[0][1] < 40) continue;
            const pas = Math.max(1, Math.floor(a.length / 70));
            traits.push("M" + a.filter((_, i) => i % pas === 0).map(([lo, la]) => `${x(lo).toFixed(1)} ${y(la).toFixed(1)}`).join("L") + "Z");
          }
        setContour(traits.join(""));
      })
      .catch(() => {});
    return () => {
      vivant = false;
    };
  }, []);
  const cartes = useMemo(() => {
    const c = data.columns;
    const [iLon, iLat] = [c.indexOf("lon"), c.indexOf("lat")];
    return (Object.keys(INDUS) as IndusKey[]).map((k) => {
      const i = c.indexOf(k);
      const sites = data.rows
        .map((r) => ({ lon: r[iLon] as number, lat: r[iLat] as number, v: (r[i] as number) || 0 }))
        .filter((s) => s.v > 0 && s.lon > O && s.lon < E + 0.3)
        .sort((a, b) => b.v - a.v);
      const max = sites[0]?.v || 1;
      const m = moitie(data.rows.map((r) => (r[i] as number) || 0));
      return { k, n: m.n, moitie: m.parts.length, cercles: sites.slice(0, 60).map((s) => ({ x: x(s.lon), y: y(s.lat), r: Math.max(0.7, 9 * Math.sqrt(s.v / max)) })) };
    });
  }, [data]);
  return (
    <div className="pp-vignettes absolute left-[calc(var(--pp-gauche)-8px)] top-[calc(var(--pp-cartouche-haut)+280px)] z-[2] w-[236px]">
      <p className="pp-eyebrow px-2 !text-[10px]">Combien de sites pour la moitié des rejets ?</p>
      <ul className="mt-1 grid grid-cols-2 gap-x-1">
        {cartes.map((c) => (
          <li key={c.k}>
            <button
              type="button"
              onClick={() => onChoix(c.k)}
              aria-pressed={c.k === actif}
              title={`${INDUS[c.k].label} : ${c.moitie} sites sur ${c.n.toLocaleString("fr-FR")} rejettent la moitié du total`}
              className="pp-vignette w-full rounded-xl px-1 pb-1 pt-1 text-left"
            >
              <span className="block truncate px-1 text-[11px] text-white/70">{INDUS[c.k].short}</span>
              <svg viewBox={`0 0 ${L} ${H}`} className="mx-auto block h-[80px]" aria-hidden="true">
                <path d={contour} className="pp-vignette-terre" />
                {c.cercles.map((p, i) => (
                  <circle key={i} cx={p.x} cy={p.y} r={p.r} className="pp-vignette-site" />
                ))}
              </svg>
              <span className="block truncate px-1 text-[11px] text-white/70">
                <strong className="pp-display text-[16px] font-normal text-white">{c.moitie}</strong> sur {c.n.toLocaleString("fr-FR")}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
