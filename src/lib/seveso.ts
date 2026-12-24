// Établissements Seveso (Géorisques) et accidents industriels liés (base ARIA du BARPI).
// Fichiers : public/data/seveso.json et public/data/accidents.json (scripts/build_seveso.py).

import { encre } from "./theme.ts";
import { grandAccident } from "./grandsAccidents.ts";

export type Table = { updated?: string | null; columns: string[]; rows: (string | number | null)[][]; [k: string]: unknown };

export const SEVESO_HAUT = "#ff3b47";
export const SEVESO_BAS = "#fbbf24";
/** Gravité 0 → 4+ (indice le plus haut de l'échelle européenne : humain, environnement, économie) */
export const ACC_RAMP = ["#fde68a", "#fb923c", "#f43f5e", "#c026d3", "#7e22ce"];
/**
 * Fiche officielle d'un accident. `fiche` est le chemin publié par ARIA quand l'adresse ordinaire ne convient pas :
 * accident/1/ n'ouvre pas Feyzin mais un autre accident, dont le numéro commence pareil.
 */
export const ficheAria = (aria: unknown, fiche?: unknown) => `https://www.aria.developpement-durable.gouv.fr/${fiche || `accident/${aria}/`}`;

export const GRAVITE = ["sans conséquence notable", "conséquences limitées", "conséquences sérieuses", "conséquences graves", "conséquences très graves"];

const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
const col = (t: Table, n: string) => t.columns.indexOf(n);
const dateFr = (d: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "");

export function sevesoGeoJSON(d: Table): GeoJSON.FeatureCollection {
  const i = Object.fromEntries(d.columns.map((c, k) => [c, k]));
  return {
    type: "FeatureCollection",
    features: d.rows.map((r) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [r[i.lon] as number, r[i.lat] as number] },
      properties: {
        nom: r[i.nom],
        commune: r[i.commune],
        seuil: r[i.seuil],
        haut: r[i.seuil] === "haut",
        etat: r[i.etat],
        ied: r[i.ied],
        accidents: r[i.accidents] ?? 0,
        dernier: r[i.dernier] ?? "",
        aiot: r[i.aiot],
        precis: r[i.precis] ?? 1,
      },
    })),
  };
}

/** Accidents : ceux d'un même lieu s'ouvrent en tournesol autour du site (angle d'or), les plus récents au centre. */
export function accidentsGeoJSON(d: Table, now = Date.now()): GeoJSON.FeatureCollection {
  const i = Object.fromEntries(d.columns.map((c, k) => [c, k]));
  const parLieu = new Map<string, number>();
  const features: GeoJSON.Feature[] = [];
  for (const r of d.rows) {
    const lon = r[i.lon] as number;
    const lat = r[i.lat] as number;
    const key = `${lon},${lat}`;
    const k = parLieu.get(key) ?? 0;
    parLieu.set(key, k + 1);
    const a = k * 2.39996;
    const rad = 0.0011 * Math.sqrt(k + 1);
    const date = String(r[i.date] ?? "");
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lon + (rad * Math.cos(a)) / Math.cos((lat * Math.PI) / 180), lat + rad * Math.sin(a)] },
      properties: {
        aria: r[i.aria],
        lon,
        lat,
        date,
        age: date ? (now - Date.parse(date)) / 3.156e10 : 50,
        commune: r[i.commune],
        cite: r[i.cite],
        gravite: Math.min(4, Number(r[i.gravite]) || 0),
        humain: r[i.humain],
        environnement: r[i.environnement],
        titre: r[i.titre],
        activite: r[i.activite],
        evenements: r[i.evenements],
        surSite: r[i.aiot] ? 1 : 0,
        fiche: r[i.fiche] ?? "",
        grand: grandAccident(r[i.aria])?.nom ?? "",
      },
    });
  }
  return { type: "FeatureCollection", features };
}

export function sevesoHTML(p: Record<string, string | number | boolean>): string {
  const haut = p.haut === true || p.haut === "true";
  const n = Number(p.accidents) || 0;
  return (
    `<div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:${encre(haut ? SEVESO_HAUT : SEVESO_BAS)};font-weight:600">Seveso seuil ${esc(p.seuil)}</div>` +
    `<strong>${esc(p.nom) || "Établissement"}</strong><br/><span style="opacity:.7">${esc(p.commune)}</span>` +
    (p.etat && !/exploitation/i.test(String(p.etat)) ? `<br/><span style="opacity:.72;font-size:11px">${esc(p.etat)}</span>` : "") +
    `<div style="margin-top:6px;font-size:11.5px;opacity:.85">${
      n ? `<strong>${n}</strong> accident${n > 1 ? "s" : ""} rattaché${n > 1 ? "s" : ""} dans ARIA, le dernier le ${esc(dateFr(String(p.dernier)))}` : "Aucun accident rattaché dans ARIA"
    }</div>` +
    `<div style="margin-top:4px;font-size:10.5px;opacity:.72">${haut ? "Plan de prévention des risques et information des riverains obligatoires" : "Risque d'accident majeur, seuil de quantités plus bas"} · Cliquer : vue satellite</div>`
  );
}

export function accidentHTML(p: Record<string, string | number>): string {
  const g = Math.min(4, Number(p.gravite) || 0);
  const lien = ["même commune et même activité qu'un site Seveso", "le résumé cite le statut Seveso", "accident majeur, hors des sites Seveso actuels"][Number(p.cite)] ?? "";
  const grand = grandAccident(p.aria);
  return (
    `<div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:${encre(ACC_RAMP[g])};font-weight:600">Accident · ${esc(dateFr(String(p.date)))}</div>` +
    `<strong>${grand ? `${esc(grand.nom)} : ` : ""}${esc(p.titre)}</strong><br/><span style="opacity:.7">${esc(p.commune)}${p.activite ? ` · ${esc(p.activite)}` : ""}</span>` +
    (p.evenements ? `<br/><span style="opacity:.72;font-size:11px">${esc(p.evenements)}</span>` : "") +
    (grand ? `<div style="margin-top:6px;font-size:12px"><strong>${esc(grand.bilan)}</strong></div>` : "") +
    `<div style="margin-top:6px;font-size:11.5px;opacity:.85">Gravité : ${esc(GRAVITE[g])}${Number(p.humain) ? ` · humain ${esc(p.humain)}/6` : ""}${Number(p.environnement) ? ` · environnement ${esc(p.environnement)}/6` : ""}</div>` +
    `<div style="margin-top:4px;font-size:10.5px;opacity:.72">ARIA n° ${esc(p.aria)} · lien : ${lien}${Number(p.surSite) || grand?.position ? "" : " · position approchée (commune)"} · Cliquer : fiche du BARPI</div>`
  );
}

/** Résumé pour le panneau : décomptes et période. */
export function resumeAccidents(d: Table) {
  const iDate = col(d, "date");
  const iG = col(d, "gravite");
  const iC = col(d, "cite");
  let premier = "9999";
  let graves = 0;
  let cites = 0;
  let majeurs = 0;
  for (const r of d.rows) {
    const y = String(r[iDate] ?? "").slice(0, 4);
    if (y && y < premier) premier = y;
    if ((Number(r[iG]) || 0) >= 3) graves++;
    if (Number(r[iC]) === 1) cites++;
    if (Number(r[iC]) === 2) majeurs++;
  }
  return { n: d.rows.length, premier: premier === "9999" ? "" : premier, graves, cites, majeurs };
}
