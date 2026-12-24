"use client";

import { periodeStation } from "@/lib/outremer";
import { useEffect, useState } from "react";
import Volet, { Titre } from "./carte/Volet";
import type { Lecture } from "@/lib/releves";
import Autour, { type AutourProps } from "./carte/Autour";
import { type AirLieu, coinLieu } from "@/lib/airFin";
import { type AirGrid, sampleGridSmooth as sampleGrid } from "@/lib/grid";
import { AIR, airKeys, RIVER, type RiverKey, isMg, riverKeys, WATER, EAU, type EauKey, eauKeys, type WaterKey, fmt, fmtMass, normalizeCommune, waterColor, WATER_STEPS } from "@/lib/pollutants";
import { precisionEau } from "@/lib/rejets";
import type { EauData, IndusData, Place, Station } from "./PollutionMap";
import { FollowButton } from "./lieux/FollowButton";
import { AtmoIndice } from "./AtmoIndice";
import type { Site } from "@/lib/vueSite";
import { expositionGuide, libelleDureeGuide } from "@/lib/guideOms";
import { trancheHoraire } from "@/lib/mesures";

/** « 12 Rue X 69001 Lyon » → « Lyon » ; un nom de commune seul reste tel quel. */
const nomCommune = (label: string) => label.match(/\b\d{5}\s+(.+)$/)?.[1] ?? label.split(",")[0];

function distKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

type WaterStat = { last: number; lastDate: string; max: number; n: number; conclusion?: string };

const HUBEAU = "https://hubeau.eaufrance.fr/api/v1/qualite_eau_potable/resultats_dis";

async function fetchWater(commune: string): Promise<Record<EauKey, WaterStat | null>> {
  const since = new Date(Date.now() - 2 * 365 * 864e5).toISOString().slice(0, 10);
  const entries = await Promise.all(
    eauKeys.map(async (k) => {
      const q = new URLSearchParams({
        code_commune: commune,
        code_parametre: EAU[k].code,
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
  return Object.fromEntries(entries) as Record<EauKey, WaterStat | null>;
}

/** Contrôle sanitaire complet (SISE-Eaux, /api/sise) : conformité des prélèvements sur 12 mois. */
type Sise = { n: number; ncBact: number; ncPc: number; derniereNc: string | null; paramsNc: [string, number][]; tfa: { max: number; date: string; n: number } | null };

async function fetchSise(commune: string): Promise<Sise | null> {
  try {
    const r = await fetch(`/api/sise/${commune}`);
    return r.ok ? ((await r.json()) as Sise) : null;
  } catch {
    return null;
  }
}

/** « ESCHERICHIA COLI /100ML - MF » → « Escherichia coli » : libellés SISE en majuscules, sans la méthode. */
function libParam(s: string) {
  const t = s.split(/ \/| - |\(/)[0].trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

async function reverse(place: Place): Promise<{ label: string; citycode: string } | null> {
  // la position de l'appareil ne part qu'arrondie : trois décimales, une centaine de mètres
  const [lat, lon] = [place.lat, place.lon].map((v) => (place.appareil ? v.toFixed(3) : v));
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

// Courbe horaire (hier → J+3) avec la valeur guide OMS en pointillés et le repère « maintenant »
function Spark({ series, who, nowIdx }: { series: number[]; who: number; nowIdx: number }) {
  const W = 300;
  const H = 34;
  const max = Math.max(who * 1.25, ...series);
  const x = (i: number) => (i / Math.max(1, series.length - 1)) * W;
  const y = (v: number) => H - (v / max) * (H - 2);
  const line = series.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const id = `g${who}-${series.length}-${Math.round(series[0] ?? 0)}`;
  const wy = y(who);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-9 w-full overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2={H} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={WATER_STEPS[3].color} />
          <stop offset={Math.max(0, Math.min(1, wy / H))} stopColor={WATER_STEPS[2].color} />
          <stop offset="1" stopColor="#2dd4bf" />
        </linearGradient>
      </defs>
      <path d={`${line}L${W},${H}L0,${H}Z`} fill={`url(#${id})`} opacity="0.18" />
      <path d={line} fill="none" stroke={`url(#${id})`} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <line x1="0" x2={W} y1={wy} y2={wy} stroke="var(--color-white)" strokeOpacity="0.45" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      <line x1={x(nowIdx)} x2={x(nowIdx)} y1="0" y2={H} stroke="var(--color-white)" strokeOpacity="0.7" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Verdict({ label, level }: { label: string; level: 0 | 1 | 2 | null }) {
  const st =
    level == null
      ? "bg-white/5 text-white/40"
      : level === 2
        ? "bg-rose-500/15 text-rose-300 ring-rose-400/30"
        : level === 1
          ? "bg-amber-400/15 text-amber-200 ring-amber-300/30"
          : "bg-teal-400/15 text-teal-200 ring-teal-300/30";
  const word = level == null ? "…" : level === 2 ? "à surveiller" : level === 1 ? "moyen" : "plutôt bon";
  return (
    <span className={`rounded-full px-2.5 py-1 text-[11px] ring-1 ${st}`}>
      {label} · <strong className="font-medium">{word}</strong>
    </span>
  );
}

export default function PlaceCard({
  place,
  airGrid,
  nowIdx,
  onClose,
  stations,
  indus,
  riv,
  sols,
  dc,
  onSite,
  lecture,
  autour,
}: {
  autour?: AutourProps;
  /** ce que dit de cette commune la carte affichée */
  lecture?: (insee: string, lieu: { lon: number; lat: number }) => Lecture | null;
  onSite?: (s: Site) => void;
  sols: EauData | null;
  dc: EauData | null;
  riv: EauData | null;
  stations: Station[];
  indus: IndusData | null;
  place: Place;
  airGrid: AirGrid | null;
  nowIdx: number;
  onClose: () => void;
}) {
  const [label, setLabel] = useState(place.label);
  const [insee, setInsee] = useState<string | null>(place.citycode ? normalizeCommune(place.citycode) : null);
  const [water, setWater] = useState<Record<EauKey, WaterStat | null> | null>(null);
  const [sise, setSise] = useState<Sise | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let code = place.citycode;
        if (!code) {
          const r = await reverse(place);
          if (r && alive) setLabel(r.label);
          code = r?.citycode;
        }
        if (!code) throw new Error("commune inconnue");
        if (alive) setInsee(normalizeCommune(code));
        fetchSise(normalizeCommune(code)).then((x) => alive && setSise(x));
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

  // Les points du modèle autour du lieu (tous les 10 km), lus comme sur la carte ; en attendant, ou s'ils manquent,
  // la grille large
  const [airRecu, setAirRecu] = useState<(AirLieu & { cle: string }) | null>(null);
  const cleAir = coinLieu(place.lat, place.lon).join(",");
  useEffect(() => {
    let alive = true;
    const [lat, lon] = cleAir.split(",");
    fetch(`/api/air/lieu?lat=${lat}&lon=${lon}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && d?.times && setAirRecu({ ...d, cle: cleAir }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [cleAir]);
  const airLieu = airRecu?.cle === cleAir ? airRecu : null;

  const air = airKeys(false).map((k) => {
    if (!airGrid) return { k, now: null, peak: null, expo: null, series: [] as number[] };
    const large = (t: number) => sampleGrid(airGrid, k, t, place.lat, place.lon);
    const raw = airLieu?.values[k]
      ? airGrid.times.map((h, t) => sampleGrid(airLieu, k, airLieu.times.indexOf(h), place.lat, place.lon) ?? large(t))
      : airGrid.times.map((_, t) => large(t));
    const now = raw[nowIdx];
    let peak = 0;
    for (let t = nowIdx; t < Math.min(raw.length, nowIdx + 24); t++) peak = Math.max(peak, raw[t] ?? 0);
    // Le guide OMS porte sur une moyenne (24 h, ou 8 h glissantes pour l'ozone) : c'est elle qu'on compare,
    // pas le pic horaire.
    const expo = expositionGuide(raw, nowIdx, k);
    return { k, now, peak, expo, series: raw.map((v) => v ?? 0) };
  });
  const nearest = stations
    .map((s) => ({ s, d: distKm(place, s) }))
    .filter((x) => x.d < 20)
    .sort((a, b) => a.d - b.d)[0];

  const derniere = nearest && Object.values(nearest.s.values).map((m) => m[1]).sort().pop();

  const neighbours = (() => {
    if (!indus) return [];
    const c = indus.columns;
    const [iN, iC, iA, iLo, iLa, iCo2] = ["nom", "commune", "activite", "lon", "lat", "co2"].map((k) =>
      c.indexOf(k),
    );
    return indus.rows
      .map((r) => ({
        nom: r[iN] as string,
        commune: r[iC] as string,
        activite: r[iA] as string,
        co2: (r[iCo2] as number) || 0,
        top: (r[c.indexOf("top")] as [string, string, number][]) ?? [],
        ecartes: indus.ecartes?.[r[c.indexOf("id")] as string] ?? [],
        lat: r[iLa] as number,
        lon: r[iLo] as number,
        d: distKm(place, { lat: r[iLa] as number, lon: r[iLo] as number }),
      }))
      .filter((x) => x.d < 10)
      .sort((a, b) => a.d - b.d);
  })();

  const river = (() => {
    if (!riv) return null;
    let best: { r: (string | number | null)[]; d: number } | null = null;
    for (const r of riv.rows) {
      const d = distKm(place, { lat: r[3] as number, lon: r[2] as number });
      if (d < 15 && (!best || d < best.d)) best = { r, d };
    }
    if (!best) return null;
    const c = riv.columns;
    const vals = riverKeys("riv").map((k) => ({
      k,
      max: best.r[c.indexOf(`${k}_max`)] as number | null,
      n: (best.r[c.indexOf(`${k}_n`)] as number) || 0,
      nq: (best.r[c.indexOf(`${k}_nq`)] as number) || 0,
    }));
    return { nom: best.r[1] as string, d: best.d, vals, periode: periodeStation(riv, String(best.r[0]), best.r[2] as number, best.r[3] as number) };
  })();

  const polluted = (sols?.rows ?? [])
    .map((r) => ({
      nom: (r[1] as string) || "Site sans nom",
      statut: r[3] as string,
      pols: (r[6] as unknown as string[]) ?? [],
      lat: r[5] as number,
      lon: r[4] as number,
      d: distKm(place, { lat: r[5] as number, lon: r[4] as number }),
    }))
    .filter((x) => x.d < 2)
    .sort((a, b) => a.d - b.d)
    .filter((x, i, arr) => arr.findIndex((y) => y.nom === x.nom) === i);

  const dcNear = (dc?.rows ?? [])
    .map((r) => ({ nom: (r[0] as string) || "Data center", d: distKm(place, { lat: r[3] as number, lon: r[2] as number }) }))
    .filter((x) => x.d < 10)
    .sort((a, b) => a.d - b.d);

  const airAlerts = air.filter((a) => a.expo != null && a.expo > AIR[a.k].who).length;
  const waterAlerts = water
    ? (Object.keys(WATER) as WaterKey[]).filter((k) => (water[k]?.max ?? 0) > WATER[k].limit).length
    : 0;

  // Une phrase pour tout dire, à la manière des cartouches éditoriaux
  const resume = (() => {
    const parts: string[] = [];
    if (airGrid)
      parts.push(
        airAlerts > 0
          ? `${airAlerts} polluant${airAlerts > 1 ? "s" : ""} de l'air dépasse${airAlerts > 1 ? "nt" : ""} la valeur guide de l'OMS en moyenne sur les 24 prochaines heures, selon le modèle`
          : "selon le modèle, l'air reste sous les valeurs guides de l'OMS en moyenne sur les 24 prochaines heures",
      );
    if (state === "ok" && water)
      parts.push(
        waterAlerts > 0
          ? `l'eau du robinet a dépassé ${waterAlerts > 1 ? `${waterAlerts} limites` : "une limite"} de qualité en deux ans`
          : "l'eau du robinet est restée sous les limites de qualité en deux ans",
      );
    if (!parts.length) return null;
    const t = parts.join(", et ");
    return `Ici, ${t}.`;
  })();

  const lu = insee && lecture ? lecture(insee, place) : null;
  // la carte affichée ouvre la fiche : les autres sections se décalent d'un numéro
  const proche = !!autour?.actif;
  const num = (n: number) => String(n + (lu ? 1 : 0) + (proche ? 1 : 0)).padStart(2, "0");

  return (
    <Volet
      surtitre="Mon environnement"
      titre={label}
      onClose={onClose}
      entete={
        <>
          {insee && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <a
                href={`/commune/${insee}`}
                className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-900 hover:bg-[rgb(var(--accent))]"
              >
                Fiche complète <span aria-hidden="true">→</span>
              </a>
              <a href={`/comparer?c=${insee}`} className="inline-flex rounded-full bg-white/10 px-3 py-1 text-xs text-white/85 ring-1 ring-white/10 hover:bg-white/15">
                Comparer
              </a>
              <FollowButton code={insee} nom={nomCommune(label)} size="sm" />
            </div>
          )}
          {/* la vue satellite écrit le lieu dans l'adresse de la page : pas pour la position de l'appareil */}
          {onSite && !place.appareil && (
            <button
              type="button"
              onClick={() => onSite({ nom: label, lat: place.lat, lon: place.lon, kind: "lieu" })}
              className="mt-2 inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs text-white/85 ring-1 ring-white/10 hover:bg-white/15"
            >
              <span aria-hidden="true">◎</span> Vue satellite et avant / après
            </button>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Verdict
              label="Air"
              level={!airGrid ? null : airAlerts >= 2 ? 2 : airAlerts === 1 || air.some((a) => (a.expo ?? 0) > AIR[a.k].who * 0.5) ? 1 : 0}
            />
            <Verdict
              label="Eau"
              level={
                state === "loading"
                  ? null
                  : !water
                    ? null
                    : waterAlerts > 0
                      ? 2
                      : (Object.keys(WATER) as WaterKey[]).some((k) => (water[k]?.max ?? 0) > WATER[k].limit * 0.5)
                        ? 1
                        : 0
              }
            />
            {indus && (
              <Verdict
                label="Industrie"
                level={neighbours.length >= 5 || neighbours.some((x) => x.d < 3) ? 2 : neighbours.length > 0 ? 1 : 0}
              />
            )}
          </div>
          {/* les environs passent avant la phrase de résumé : elle les repousserait hors de l'écran du téléphone */}
          {resume && !proche && <p className="mt-3 font-[family-name:var(--font-serif)] text-[15px] italic leading-snug text-white/80">{resume}</p>}
        </>
      }
    >
        {autour && <Autour n="01" stations={stations} {...autour} />}
        {lu && (
          <section data-testid="lecture-carte">
            <Titre n={proche ? "02" : "01"} sur={lu.sur}>{lu.titre}</Titre>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="pp-display pp-accent-text text-[1.7rem] leading-none">{lu.valeur}</span>
              <span className="text-sm text-white/75">{lu.unite}</span>
            </p>
            <ul className="mt-2 space-y-1 text-xs leading-relaxed text-white/65">
              {lu.lignes.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <Titre n={num(1)} sur="Air">L&apos;air que vous respirez</Titre>
          <ul className="space-y-3">
            {air.map(({ k, now, peak, expo, series }) => {
              const ratio = (expo ?? 0) / AIR[k].who;
              return (
                <li key={k}>
                  <div className="mb-1 flex items-baseline justify-between text-sm">
                    <span className="text-white/90">{AIR[k].short}</span>
                    <span className="tabular-nums text-white/70">
                      {fmt(now, 0)} µg/m³{" "}
                      <span className="text-white/40" title={`${libelleDureeGuide(k)} : ${fmt(expo, 0)} µg/m³, repère OMS ${AIR[k].who}`}>
                        · {libelleDureeGuide(k)} {fmt(expo, 0)}
                        <span className={ratio > 1 ? "text-rose-300" : ""}>{ratio > 1 ? " ▲" : ""}</span> · pic {fmt(peak, 0)}
                      </span>
                    </span>
                  </div>
                  {series.length > 1 ? (
                    <Spark series={series} who={AIR[k].who} nowIdx={nowIdx} />
                  ) : (
                    <Bar ratio={ratio} color={ratio > 1 ? WATER_STEPS[3].color : ratio > 0.5 ? WATER_STEPS[2].color : "#2dd4bf"} />
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[11px] text-white/40">Courbe horaire d&apos;hier à J+3, trait vertical : maintenant, pointillés : valeur guide OMS. Ce repère porte sur une moyenne de 24 h (8 h pour l&apos;ozone) : un pic d&apos;une heure au-dessus ne suffit pas à le dépasser, c&apos;est la moyenne des 24 prochaines heures qui compte. {airLieu ? "Modèle CAMS Europe, un point tous les 10 km environ, comme sur la carte." : airGrid?.source.includes("mondial") ? "Modèle mondial CAMS, points espacés de 45 km." : "Modèle CAMS Europe, valeur approchée entre des points espacés de 50 à 80 km."}</p>
          {nearest && (
            <div className="mt-3 pp-card p-3 text-xs">
              <p className="text-white/80">
                Station la plus proche : <strong className="text-white">{nearest.s.nom}</strong>{" "}
                <span className="text-white/40">à {fmt(nearest.d, 1)} km</span>
              </p>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {airKeys(false).map((k) => {
                  // La valeur horaire ne se compare pas à un guide défini sur 24 h (ou 8 h) : seule la moyenne, dessous, le fait.
                  const m = nearest.s.values[k];
                  return (
                    <div key={k} className="rounded-xl bg-black/20 px-2 py-1.5 text-center">
                      <p className="text-[10px] text-white/45">{AIR[k].short}</p>
                      <p className="tabular-nums text-white/90">{m ? fmt(m[0], 0) : "–"}</p>
                      {m?.[2] != null && (
                        <p className={`text-[10px] tabular-nums ${m[2] > AIR[k].who ? "text-rose-300" : "text-white/45"}`}>
                          {k === "ozone" ? "8 h" : "24 h"} : {fmt(m[2], 0)}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[10px] text-white/40">Mesures officielles, non encore validées (µg/m³){derniere ? `, ${trancheHoraire(derniere)}` : ""}. En petit, la moyenne des 24 dernières heures (la plus forte sur 8 h pour l&apos;ozone) : c&apos;est elle qui se compare à la valeur guide de l&apos;OMS, en rouge au-delà.</p>
            </div>
          )}
          {insee && <AtmoIndice insee={insee} compact />}
        </section>

        <section>
          <Titre n={num(2)} sur="Eau du robinet">L&apos;eau que vous buvez</Titre>
          {state === "loading" && <p className="text-sm text-white/50">Lecture du contrôle sanitaire…</p>}
          {state === "error" && <p className="text-sm text-white/50">Données indisponibles pour ce lieu.</p>}
          {state === "ok" && water && (
            <ul className="space-y-4">
              {eauKeys.map((k) => {
                const s = water[k];
                const w = EAU[k];
                // TFA : peu de communes l'analysent encore, on ne montre la ligne que s'il y a une mesure
                if (!s && w.repere) return null;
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
                      Dernière analyse le {new Date(s.lastDate).toLocaleDateString("fr-FR")} : {s.last > 0 ? `${fmt(s.last, 3)} ${w.unit}` : "non détecté"} · {s.n} analyse{s.n > 1 ? "s" : ""}
                      {w.repere && <> · trait fin : repère néerlandais de {fmt(w.limit, 1)} {w.unit}, pas de limite légale</>}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {sise && sise.n > 0 && (
            <div className="mt-4 rounded-xl bg-white/5 px-3 py-2.5 text-xs leading-relaxed text-white/75">
              <p>
                {sise.ncBact + sise.ncPc === 0 ? (
                  <>
                    <span className="pp-num text-emerald-300">100 %</span> des {sise.n.toLocaleString("fr-FR")} prélèvements des 12 derniers mois jugés
                    conformes aux limites de qualité par l&apos;ARS.
                  </>
                ) : (
                  <>
                    <span className="pp-num text-amber-200">{sise.n.toLocaleString("fr-FR")}</span> prélèvements jugés par l&apos;ARS sur 12 mois,
                    certains hors des limites de qualité.
                  </>
                )}
              </p>
              {sise.ncBact + sise.ncPc > 0 && (
                <p className="mt-1 text-white/55">
                  {sise.ncBact > 0 && <>{sise.ncBact} non conforme{sise.ncBact > 1 ? "s" : ""} en bactéries</>}
                  {sise.ncBact > 0 && sise.ncPc > 0 && ", "}
                  {sise.ncPc > 0 && <>{sise.ncPc} en chimie</>}
                  {sise.derniereNc && <>, le dernier le {new Date(sise.derniereNc).toLocaleDateString("fr-FR")}</>}
                  {sise.paramsNc.length > 0 && <>. En cause : {sise.paramsNc.map(([l]) => libParam(l)).join(", ")}</>}.
                </p>
              )}
            </div>
          )}
          <p className="mt-3 text-[11px] text-white/40">
            Trait fin : limite de qualité. Contrôle sanitaire des ARS sur 2 ans (Hub&apos;Eau, ministère de la Santé) ; conformité sur 12 mois (SISE-Eaux).
          </p>
        </section>

        {river && (
          <section>
            <Titre n={num(3)} sur="Rivière">La rivière la plus proche</Titre>
            <p className="mb-2 text-sm text-white/80">
              {river.nom} <span className="text-white/40">· {fmt(river.d, 1)} km</span>
            </p>
            <div className="grid grid-cols-3 gap-2">
              {river.vals.map(({ k, max, n, nq }) => {
                const over = (max ?? 0) > RIVER[k].ref;
                return (
                  <div key={k} className="rounded-xl bg-white/5 px-2 py-2 text-center">
                    <p className="text-[10px] text-white/45">{RIVER[k].short}</p>
                    <p className={`text-sm tabular-nums ${over ? "text-rose-300" : "text-white/90"}`}>
                      {!n ? "–" : max && max > 0 ? fmt(max, isMg(k) ? 0 : 2) : "n.q."}
                    </p>
                    <p className="text-[10px] text-white/35">{n ? `${nq}/${n} détections` : "non suivi"}</p>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-white/40">Pire valeur sur {river.periode ?? "24 mois"} (nitrates en mg/L, autres en µg/L). n.q. : non quantifié.</p>
          </section>
        )}

        {/* la liste des environs dit déjà les sites, un par un */}
        {indus && !proche && (
          <section>
            <Titre n={num(4)} sur="Industrie">Les industriels autour</Titre>
            {neighbours.length === 0 ? (
              <p className="text-sm text-white/50">Aucun site déclarant des rejets dans un rayon de 10 km.</p>
            ) : (
              <>
                <p className="mb-2 text-sm text-white/70">
                  <strong className="mr-1.5 align-[-0.12em] font-[family-name:var(--font-serif)] text-[2rem] font-semibold leading-none text-orange-300">
                    {neighbours.length}
                  </strong>
                  site{neighbours.length > 1 ? "s" : ""} déclarant des rejets à moins de 10 km.
                </p>
                <ul className="space-y-2">
                  {neighbours.slice(0, 4).map((x, i) => (
                    <li key={`${x.nom}-${i}`} className="rounded-xl bg-white/5 px-3 py-2">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        {onSite ? (
                          <button
                            type="button"
                            title="Vue satellite du site"
                            onClick={() => onSite({ nom: x.nom, lat: x.lat, lon: x.lon, kind: "industrie", details: [x.commune, x.activite].filter(Boolean) })}
                            className="truncate text-left text-white/90 underline decoration-white/25 underline-offset-2 hover:decoration-white"
                          >
                            {x.nom}
                          </button>
                        ) : (
                          <span className="truncate text-white/90">{x.nom}</span>
                        )}
                        <span className="shrink-0 text-[11px] tabular-nums text-white/45">{fmt(x.d, 1)} km</span>
                      </div>
                      <p className="truncate text-[11px] text-white/45">{x.activite || x.commune}</p>
                      {x.top.length > 0 && (
                        <p className="mt-0.5 text-[11px] text-orange-200/80">
                          {x.top
                            .slice(0, 2)
                            .map(([m, pol, q]) => `${pol.replace(/\s*\(.*$/, "")} ${fmtMass(q)}${precisionEau(m)}`)
                            .join(" · ")}
                          {x.co2 > 0 && ` · CO₂ ${fmtMass(x.co2)}`}
                        </p>
                      )}
                      {x.ecartes.map(([pol, q, ref]) => (
                        <p key={pol} className="mt-0.5 text-[11px] leading-snug text-white/55">
                          Déclaration écartée, sans doute une erreur d&apos;unité : {pol === "co2" ? "CO₂" : pol} {fmtMass(q)}
                          {ref ? `, contre ${fmtMass(ref)} les autres années` : ""}.
                        </p>
                      ))}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-3 text-[11px] text-white/40">Rejets annuels déclarés (registre IREP, Géorisques).</p>
            {dc && dcNear.length > 0 && (
              <p className="mt-4 text-sm text-white/70">
                <strong className="text-violet-300">{dcNear.length}</strong> data center{dcNear.length > 1 ? "s" : ""} à moins de 10 km
                <span className="block text-[11px] text-white/45">
                  {dcNear
                    .slice(0, 3)
                    .map((x) => `${x.nom} (${fmt(x.d, 1)} km)`)
                    .join(" · ")}
                </span>
              </p>
            )}
            {sols && (
              <div className="mt-4">
                <p className="mb-2 text-sm text-white/70">
                  {polluted.length === 0 ? (
                    "Aucun site ou sol pollué recensé à moins de 2 km."
                  ) : (
                    <>
                      <strong className="text-amber-300">{polluted.length}</strong> site{polluted.length > 1 ? "s" : ""} ou sol
                      {polluted.length > 1 ? "s" : ""} pollué{polluted.length > 1 ? "s" : ""} à moins de 2 km
                      {polluted.some((x) => x.statut === "Clôturée") && `, dont ${polluted.filter((x) => x.statut === "Clôturée").length} à l'instruction clôturée`}
                    </>
                  )}
                </p>
                <ul className="space-y-1">
                  {polluted.slice(0, 3).map((x, i) => (
                    <li key={`${x.nom}-${i}`} className="text-[11px] text-white/55">
                      {onSite ? (
                        <button
                          type="button"
                          title="Vue satellite du site"
                          onClick={() => onSite({ nom: x.nom, lat: x.lat, lon: x.lon, kind: "sol", details: [`instruction ${x.statut.toLowerCase()}`] })}
                          className="text-left text-white/80 underline decoration-white/25 underline-offset-2 hover:decoration-white"
                        >
                          {x.nom}
                        </button>
                      ) : (
                        <span className="text-white/80">{x.nom}</span>
                      )}{" "}
                      · {fmt(x.d, 1)} km · {x.statut.toLowerCase()}
                      {x.pols.length > 0 && ` · ${x.pols.slice(0, 3).join(", ")}`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
    </Volet>
  );
}
