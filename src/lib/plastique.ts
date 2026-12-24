// Plastique : sites industriels du plastique (Géorisques, rubriques ICPE) et accidents qui citent un
// plastique (base ARIA du BARPI). Fichier : public/data/plastique.json (scripts/build_plastique.py).

import type { Table } from "./seveso";
import { encre } from "./theme.ts";

export type PlastCat = "production" | "transformation" | "dechets" | "stockage";
export const PLAST_CATS: PlastCat[] = ["production", "transformation", "dechets", "stockage"];

export const PLAST_COLOR: Record<PlastCat, string> = {
  production: "#ec4899",
  transformation: "#22d3ee",
  dechets: "#a3e635",
  stockage: "#94a3b8",
};

export const PLAST_LABEL: Record<PlastCat, string> = {
  production: "Production de polymères",
  transformation: "Transformation (plastiques, caoutchouc)",
  dechets: "Tri et transit de déchets (papiers, plastiques, bois…)",
  stockage: "Stockage de polymères et de pneus",
};

/** Libellés des puces du panneau */
export const PLAST_PUCE: Record<PlastCat, string> = {
  production: "Production",
  transformation: "Transformation",
  dechets: "Tri de déchets",
  stockage: "Stockage",
};

export const PLAST_COURT: Record<PlastCat, string> = {
  production: "production",
  transformation: "transformation",
  dechets: "tri de déchets",
  stockage: "stockage",
};

export type AdemeChiffre = { valeur: string; texte: string; source: string; url: string };
export type PlastiqueData = Table & {
  total?: number;
  categories?: Partial<Record<PlastCat, number>>;
  methode?: string;
  accidents?: Table & { stats?: Record<string, number> };
};

/** Études de l'ADEME rappelées à côté de la carte (vérifiées le 2026-12-19 sur les pages citées) */
export const PLAST_ADEME: AdemeChiffre[] = [
  {
    valeur: "400 kg/ha",
    texte:
      "de gros microplastiques, environ 100 millions de particules par hectare, dans un champ amendé 20 ans au compost d'ordures ménagères (site Qualiagro, Yvelines). Les microplastiques s'accumulent dans les sols au fil des épandages, et on en trouve même sans compost.",
    source: "ADEME, projet PLASTISOL (décembre 2025)",
    url: "https://librairie.ademe.fr/economie-circulaire-et-dechets/8877-plastisol-devenir-des-microplastiques-dans-les-sols.html",
  },
  {
    valeur: "3 sols sur 4",
    texte: "contiennent des microplastiques : 76 % des 33 sols du réseau RMQS analysés, 15 particules par kg de sol sec en moyenne, surtout du polyéthylène.",
    source: "ADEME, projet MICROSOF",
    url: "https://librairie.ademe.fr/economie-circulaire-et-dechets/6572-projet-microsof-recherche-de-microplastiques-dans-33-sols-francais.html",
  },
  {
    valeur: "18,2 %",
    texte: "de plastique recyclé dans les plastiques mis en œuvre en France en 2022, contre 14,3 % en 2020. La collecte pour recyclage a progressé de 25 % de 2014 à 2023.",
    source: "ADEME, Bilan national du recyclage (novembre 2026)",
    url: "https://data.ademe.fr/datasets/5e7q-gg1ah2jzg6dz222bk9u",
  },
];

/** Couleur d'un incendie (orange vif) et des autres accidents (rose pâle) */
export const PLAST_FEU = "#fb923c";
export const PLAST_ACC = "#f9a8d4";

const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
const dateFr = (d: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "");

export function plastiqueGeoJSON(d: Table, cats: readonly PlastCat[] = PLAST_CATS): GeoJSON.FeatureCollection {
  const i = Object.fromEntries(d.columns.map((c, k) => [c, k]));
  const on = new Set(cats);
  return {
    type: "FeatureCollection",
    features: d.rows
      .filter((r) => on.has(r[i.cat] as PlastCat))
      .map((r) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [r[i.lon] as number, r[i.lat] as number] },
        properties: {
          nom: r[i.nom],
          commune: r[i.commune],
          cat: r[i.cat],
          cats: r[i.cats] ?? 0,
          q: r[i.q] ?? 0,
          regime: r[i.regime],
          seveso: r[i.seveso] ?? 0,
          ied: r[i.ied] ?? 0,
          precis: r[i.precis] ?? 1,
          accidents: r[i.accidents] ?? 0,
          // ordre d'affichage : production au-dessus, stockage dessous
          rang: 4 - PLAST_CATS.indexOf(r[i.cat] as PlastCat),
        },
      })),
  };
}

/** Accidents d'un même lieu en tournesol autour de lui, comme pour Seveso. */
export function plastAccidentsGeoJSON(d: Table, now = Date.now()): GeoJSON.FeatureCollection {
  const i = Object.fromEntries(d.columns.map((c, k) => [c, k]));
  const parLieu = new Map<string, number>();
  const features: GeoJSON.Feature[] = [];
  for (const r of d.rows) {
    const lon = r[i.lon] as number;
    const lat = r[i.lat] as number;
    const key = `${lon},${lat}`;
    const k = parLieu.get(key) ?? 0;
    parLieu.set(key, k + 1);
    const a = k * 2.39996 + 1.2;
    const rad = 0.0013 * Math.sqrt(k + 1);
    const date = String(r[i.date] ?? "");
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lon + (rad * Math.cos(a)) / Math.cos((lat * Math.PI) / 180), lat + rad * Math.sin(a)] },
      properties: {
        aria: r[i.aria],
        date,
        age: date ? (now - Date.parse(date)) / 3.156e10 : 50,
        commune: r[i.commune],
        incendie: Number(r[i.incendie]) ? 1 : 0,
        gravite: Math.min(4, Number(r[i.gravite]) || 0),
        environnement: r[i.environnement],
        titre: r[i.titre],
        activite: r[i.activite],
        evenements: r[i.evenements],
        surSite: r[i.aiot] ? 1 : 0,
        fiche: r[i.fiche] ?? "",
      },
    });
  }
  return { type: "FeatureCollection", features };
}

export function plastiqueHTML(p: Record<string, string | number | boolean>): string {
  const cat = String(p.cat) as PlastCat;
  const autres = PLAST_CATS.filter((c, k) => c !== cat && Number(p.cats) & (1 << k)).map((c) => PLAST_COURT[c]);
  const n = Number(p.accidents) || 0;
  const q = Number(p.q) || 0;
  return (
    `<div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:${encre(PLAST_COLOR[cat] ?? "#fff")};font-weight:600">Plastique · ${esc(PLAST_LABEL[cat] ?? cat)}</div>` +
    `<strong>${esc(p.nom) || "Établissement"}</strong><br/><span style="opacity:.7">${esc(p.commune)}</span>` +
    `<div style="margin-top:6px;font-size:11.5px;opacity:.85">${[
      q ? `capacité de transformation : <strong>${esc(q.toLocaleString("fr-FR"))} t/jour</strong>` : "",
      autres.length ? `aussi : ${esc(autres.join(", "))}` : "",
      p.regime ? `régime : ${esc(String(p.regime).toLowerCase())}` : "",
      Number(p.seveso) ? "site Seveso" : "",
      Number(p.ied) ? "grande installation (IED)" : "",
    ]
      .filter(Boolean)
      .join(" · ")}</div>` +
    (n ? `<div style="margin-top:4px;font-size:11.5px;color:${encre(PLAST_FEU)}">${n} accident${n > 1 ? "s" : ""} rattaché${n > 1 ? "s" : ""} dans ARIA</div>` : "") +
    `<div style="margin-top:4px;font-size:10.5px;opacity:.72">Activité autorisée (rubrique ICPE), pas une mesure de rejet · Cliquer : vue satellite</div>`
  );
}

export function plastAccidentHTML(p: Record<string, string | number>): string {
  const feu = Number(p.incendie) === 1;
  return (
    `<div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:${encre(feu ? PLAST_FEU : PLAST_ACC)};font-weight:600">${feu ? "Incendie" : "Accident"} avec du plastique · ${esc(dateFr(String(p.date)))}</div>` +
    `<strong>${esc(p.titre)}</strong><br/><span style="opacity:.7">${esc(p.commune)}${p.activite ? ` · ${esc(p.activite)}` : ""}</span>` +
    (p.evenements ? `<br/><span style="opacity:.72;font-size:11px">${esc(p.evenements)}</span>` : "") +
    (Number(p.environnement) ? `<div style="margin-top:6px;font-size:11.5px;opacity:.85">Conséquences pour l'environnement : ${esc(p.environnement)}/6</div>` : "") +
    `<div style="margin-top:4px;font-size:10.5px;opacity:.72">ARIA n° ${esc(p.aria)}${Number(p.surSite) ? "" : " · position approchée (commune)"} · Cliquer : fiche du BARPI</div>`
  );
}

/** Décomptes pour le panneau */
export function resumePlastAccidents(d: Table) {
  const i = Object.fromEntries(d.columns.map((c, k) => [c, k]));
  let premier = "9999";
  let feux = 0;
  let recents = 0;
  const depuis = String(new Date().getFullYear() - 5);
  for (const r of d.rows) {
    const y = String(r[i.date] ?? "").slice(0, 4);
    if (y && y < premier) premier = y;
    if (Number(r[i.incendie])) feux++;
    if (y >= depuis) recents++;
  }
  return { n: d.rows.length, premier: premier === "9999" ? "" : premier, feux, recents, depuis };
}
