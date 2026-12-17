"use client";

import { useEffect, useState } from "react";
import { type AirGrid, sampleGrid } from "@/lib/grid";
import { AIR, type AirKey, WATER, type WaterKey, fmt, fmtMass, normalizeCommune, waterColor } from "@/lib/pollutants";
import type { IndusData, Place, Station } from "./PollutionMap";

function distKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

type WaterStat = { last: number; lastDate: string; max: number; n: number; conclusion?: string };

const HUBEAU = "https://hubeau.eaufrance.fr/api/v1/qualite_eau_potable/resultats_dis";

async function fetchWater(commune: string): Promise<Record<WaterKey, WaterStat | null>> {
  const since = new Date(Date.now() - 2 * 365 * 864e5).toISOString().slice(0, 10);
  const entries = await Promise.all(
    (Object.keys(WATER) as WaterKey[]).map(async (k) => {
      const q = new URLSearchParams({
        code_commune: commune,
        code_parametre: WATER[k].code,
        date_min_prelevement: since,
        size: "200",
        sort: "desc",
        fields: "resultat_numerique,date_prelevement,conclusion_conformite_prelevement",
      });
      const res = await fetch(`${HUBEAU}?${q}`);
      if (!res.ok) return [k, null] as const;
      const json = (await res.json()) as {
        data: { resultat_numerique: number | null; date_prelevement: string; conclusion_conformite_prelevement?: string }[];
      };
      const rows = json.data.filter((r) => r.resultat_numerique != null);
      if (!rows.length) return [k, null] as const;
      rows.sort((a, b) => b.date_prelevement.localeCompare(a.date_prelevement));
      return [
        k,
        {
          last: rows[0].resultat_numerique!,
          lastDate: rows[0].date_prelevement.slice(0, 10),
          max: Math.max(...rows.map((r) => r.resultat_numerique!)),
          n: rows.length,
          conclusion: rows[0].conclusion_conformite_prelevement,
        },
      ] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<WaterKey, WaterStat | null>;
}

async function reverse(lat: number, lon: number): Promise<{ label: string; citycode: string } | null> {
  try {
    const res = await fetch(`https://data.geopf.fr/geocodage/reverse?lat=${lat}&lon=${lon}&limit=1`);
    const j = await res.json();
    const p = j.features?.[0]?.properties;
    return p ? { label: p.city ?? p.label, citycode: p.citycode } : null;
  } catch {
    return null;
  }
}

function Bar({ ratio, color }: { ratio: number; color: string }) {
  const w = Math.min(100, Math.max(2, ratio * 50)); // la limite est au milieu de la barre
  return (
    <div className="relative h-1.5 w-full rounded-full bg-white/10">
      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${w}%`, background: color }} />
      <div className="absolute inset-y-[-3px] left-1/2 w-px bg-white/60" title="Limite" />
    </div>
  );
}

export default function PlaceCard({
  place,
  airGrid,
  nowIdx,
  onClose,
  stations,
  indus,
}: {
  stations: Station[];
  indus: IndusData | null;
  place: Place;
  airGrid: AirGrid | null;
  nowIdx: number;
  onClose: () => void;
}) {
  const [label, setLabel] = useState(place.label);
  const [water, setWater] = useState<Record<WaterKey, WaterStat | null> | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let code = place.citycode;
        if (!code) {
          const r = await reverse(place.lat, place.lon);
          if (r && alive) setLabel(r.label);
          code = r?.citycode;
        }
        if (!code) throw new Error("commune inconnue");
        const w = await fetchWater(normalizeCommune(code));
        if (alive) {
          setWater(w);
          setState("ok");
        }
      } catch {
        if (alive) setState("error");
      }
    })();
    return () => {
      alive = false;
    };
  }, [place]);

  const air = (Object.keys(AIR) as AirKey[]).map((k) => {
    if (!airGrid) return { k, now: null, peak: null };
    const now = sampleGrid(airGrid, k, nowIdx, place.lat, place.lon);
    let peak = 0;
    for (let t = nowIdx; t < Math.min(airGrid.times.length, nowIdx + 24); t++) {
      peak = Math.max(peak, sampleGrid(airGrid, k, t, place.lat, place.lon) ?? 0);
    }
    return { k, now, peak };
  });
  const nearest = stations
    .map((s) => ({ s, d: distKm(place, s) }))
    .filter((x) => x.d < 20)
    .sort((a, b) => a.d - b.d)[0];

  const neighbours = (() => {
    if (!indus) return [];
    const c = indus.columns;
    const [iN, iC, iA, iLo, iLa, iCo2, iNa, iNe] = ["nom", "commune", "activite", "lon", "lat", "co2", "nair", "neau"].map((k) =>
      c.indexOf(k),
    );
    return indus.rows
      .map((r) => ({
        nom: r[iN] as string,
        commune: r[iC] as string,
        activite: r[iA] as string,
        co2: (r[iCo2] as number) || 0,
        n: ((r[iNa] as number) || 0) + ((r[iNe] as number) || 0),
        top: (r[c.indexOf("top")] as [string, string, number][]) ?? [],
        d: distKm(place, { lat: r[iLa] as number, lon: r[iLo] as number }),
      }))
      .filter((x) => x.d < 10)
      .sort((a, b) => a.d - b.d);
  })();

  const airAlerts = air.filter((a) => a.peak != null && a.peak > AIR[a.k].who).length;
  const waterAlerts = water
    ? (Object.keys(WATER) as WaterKey[]).filter((k) => (water[k]?.max ?? 0) > WATER[k].limit).length
    : 0;

  return (
    <aside className="glass pointer-events-auto flex max-h-full w-full flex-col overflow-hidden rounded-3xl sm:w-[380px]">
      <header className="flex items-start justify-between gap-3 border-b border-white/10 p-5">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-white/50">Mon environnement</p>
          <h2 className="mt-1 text-xl font-semibold leading-tight">{label}</h2>
          {(airAlerts > 0 || waterAlerts > 0) && (
            <p className="mt-2 text-sm text-rose-300">
              {airAlerts > 0 && `${airAlerts} polluant${airAlerts > 1 ? "s" : ""} de l'air au-dessus des seuils OMS dans les 24 h`}
              {airAlerts > 0 && waterAlerts > 0 && " · "}
              {waterAlerts > 0 && `${waterAlerts} dépassement${waterAlerts > 1 ? "s" : ""} dans l'eau du robinet`}
            </p>
          )}
        </div>
        <button onClick={onClose} className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Fermer">
          ✕
        </button>
      </header>

      <div className="space-y-6 overflow-y-auto p-5">
        <section>
          <h3 className="mb-3 text-sm font-medium text-white/80">L&apos;air que vous respirez</h3>
          <ul className="space-y-3">
            {air.map(({ k, now, peak }) => {
              const ratio = (peak ?? 0) / AIR[k].who;
              return (
                <li key={k}>
                  <div className="mb-1 flex items-baseline justify-between text-sm">
                    <span className="text-white/90">{AIR[k].short}</span>
                    <span className="tabular-nums text-white/70">
                      {fmt(now, 0)} µg/m³ <span className="text-white/40">· pic 24 h {fmt(peak, 0)}</span>
                    </span>
                  </div>
                  <Bar ratio={ratio} color={ratio > 1 ? "#f43f5e" : ratio > 0.5 ? "#fbbf24" : "#2dd4bf"} />
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[11px] text-white/40">Trait blanc : valeur guide OMS. Modèle CAMS Europe, maille ~10 km.</p>
          {nearest && (
            <div className="mt-3 rounded-2xl bg-white/5 p-3 text-xs ring-1 ring-white/10">
              <p className="text-white/80">
                Station la plus proche : <strong className="text-white">{nearest.s.nom}</strong>{" "}
                <span className="text-white/40">à {fmt(nearest.d, 1)} km</span>
              </p>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {(Object.keys(AIR) as AirKey[]).map((k) => {
                  const m = nearest.s.values[k];
                  const over = m && m[0] > AIR[k].who;
                  return (
                    <div key={k} className="rounded-xl bg-black/20 px-2 py-1.5 text-center">
                      <p className="text-[10px] text-white/45">{AIR[k].short}</p>
                      <p className={`tabular-nums ${over ? "text-rose-300" : "text-white/90"}`}>{m ? fmt(m[0], 0) : "–"}</p>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[10px] text-white/40">Mesures horaires officielles, non encore validées (µg/m³).</p>
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-3 text-sm font-medium text-white/80">L&apos;eau que vous buvez</h3>
          {state === "loading" && <p className="text-sm text-white/50">Lecture du contrôle sanitaire…</p>}
          {state === "error" && <p className="text-sm text-white/50">Données indisponibles pour ce lieu.</p>}
          {state === "ok" && water && (
            <ul className="space-y-4">
              {(Object.keys(WATER) as WaterKey[]).map((k) => {
                const s = water[k];
                const w = WATER[k];
                if (!s)
                  return (
                    <li key={k} className="text-sm">
                      <span className="text-white/90">{w.short}</span>
                      <span className="ml-2 text-white/40">aucune analyse depuis 2 ans</span>
                    </li>
                  );
                const ratio = s.max / w.limit;
                return (
                  <li key={k}>
                    <div className="mb-1 flex items-baseline justify-between text-sm">
                      <span className="text-white/90">{w.short}</span>
                      <span className="tabular-nums text-white/70">
                        {s.max > 0 ? `${fmt(s.max, 3)} ${w.unit}` : "non détecté"}
                        <span className="text-white/40"> · pire valeur</span>
                      </span>
                    </div>
                    <Bar ratio={ratio} color={waterColor(ratio)} />
                    <p className="mt-1 text-[11px] text-white/40">
                      Dernière analyse le {new Date(s.lastDate).toLocaleDateString("fr-FR")} : {s.last > 0 ? `${fmt(s.last, 3)} ${w.unit}` : "non détecté"} · {s.n} analyses
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-[11px] text-white/40">
            Trait blanc : limite de qualité. Contrôle sanitaire des ARS sur 2 ans (Hub&apos;Eau, ministère de la Santé).
          </p>
        </section>

        {indus && (
          <section>
            <h3 className="mb-3 text-sm font-medium text-white/80">Les industriels autour</h3>
            {neighbours.length === 0 ? (
              <p className="text-sm text-white/50">Aucun site déclarant des rejets dans un rayon de 10 km.</p>
            ) : (
              <>
                <p className="mb-2 text-sm text-white/70">
                  <strong className="text-orange-300">{neighbours.length}</strong> site{neighbours.length > 1 ? "s" : ""} déclarant
                  des rejets à moins de 10 km.
                </p>
                <ul className="space-y-2">
                  {neighbours.slice(0, 4).map((x, i) => (
                    <li key={`${x.nom}-${i}`} className="rounded-xl bg-white/5 px-3 py-2">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="truncate text-white/90">{x.nom}</span>
                        <span className="shrink-0 text-[11px] tabular-nums text-white/45">{fmt(x.d, 1)} km</span>
                      </div>
                      <p className="truncate text-[11px] text-white/45">{x.activite || x.commune}</p>
                      {x.top.length > 0 && (
                        <p className="mt-0.5 text-[11px] text-orange-200/80">
                          {x.top
                            .slice(0, 2)
                            .map(([, pol, q]) => `${pol.replace(/\s*\(.*$/, "")} ${fmtMass(q)}`)
                            .join(" · ")}
                          {x.co2 > 0 && ` · CO₂ ${fmtMass(x.co2)}`}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-3 text-[11px] text-white/40">Rejets annuels déclarés (registre IREP, Géorisques).</p>
          </section>
        )}
      </div>
    </aside>
  );
}
