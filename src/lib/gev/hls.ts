// Images Sentinel-2 / Landsat récentes (HLS de la NASA, 30 m) : jours clairs au-dessus d'un site.
// Repris de God's Eye View : src/layers/recentImagery/catalog.js (`parseCmrUmm`, requête CMR
// `granules.umm_json`) et src/layers/recentImagery/model.js (`gibsTemplate`, produits S30 et L30).
// Ici : une requête sur un point (pas une boîte), un seul jour gardé par date, tuiles GIBS pour MapLibre.
import type { Epoque } from "../imagerie";

const CMR = "https://cmr.earthdata.nasa.gov/search/granules.umm_json";

export const HLS = {
  S30: { nom: "Sentinel-2", collection: "C2021957295-LPCLOUD", layer: "HLS_S30_Nadir_BRDF_Adjusted_Reflectance" },
  L30: { nom: "Landsat 8/9", collection: "C2021957657-LPCLOUD", layer: "HLS_L30_Nadir_BRDF_Adjusted_Reflectance" },
} as const;
export type HlsProduit = keyof typeof HLS;

export type Granule = { jour: string; nuages: number | null; produit: HlsProduit };

const finiteOrNull = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

type Umm = {
  items?: {
    umm?: {
      TemporalExtent?: { RangeDateTime?: { BeginningDateTime?: string } };
      AdditionalAttributes?: { Name?: string; Values?: string[] }[];
    };
  }[];
};

/** Lit une réponse CMR : chaque champ peut manquer. */
export function parseCmrUmm(json: Umm, produit: HlsProduit): Granule[] {
  const out: Granule[] = [];
  for (const item of Array.isArray(json?.items) ? json.items : []) {
    const debut = item?.umm?.TemporalExtent?.RangeDateTime?.BeginningDateTime;
    if (typeof debut !== "string" || !Number.isFinite(Date.parse(debut))) continue;
    const cloud = Array.isArray(item.umm?.AdditionalAttributes)
      ? item.umm!.AdditionalAttributes!.find((a) => a?.Name === "CLOUD_COVERAGE")?.Values?.[0]
      : null;
    out.push({ jour: debut.slice(0, 10), nuages: finiteOrNull(cloud), produit });
  }
  return out;
}

/** Un jour par date, le moins nuageux, et seulement les jours assez clairs. */
export function joursClairs(granules: Granule[], maxNuages = 30): Granule[] {
  const parJour = new Map<string, Granule>();
  for (const g of granules) {
    if (g.nuages == null || g.nuages > maxNuages) continue;
    const prev = parJour.get(g.jour);
    if (!prev || (g.nuages ?? 100) < (prev.nuages ?? 100)) parJour.set(g.jour, g);
  }
  return [...parJour.values()].sort((a, b) => b.jour.localeCompare(a.jour));
}

/** Gabarit GIBS (y avant x dans le chemin). */
export function gibsTemplate(produit: HlsProduit, jour: string) {
  return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${HLS[produit].layer}/default/${jour}/GoogleMapsCompatible_Level12/{z}/{y}/{x}.png`;
}

export function cmrUrl(produit: HlsProduit, lat: number, lon: number, jours = 120, fin = new Date()) {
  const debut = new Date(fin.getTime() - jours * 864e5);
  const q = new URLSearchParams({
    collection_concept_id: HLS[produit].collection,
    point: `${lon.toFixed(5)},${lat.toFixed(5)}`,
    temporal: `${debut.toISOString()},${fin.toISOString()}`,
    page_size: "100",
    sort_key: "-start_date",
  });
  return `${CMR}?${q}`;
}

export function hlsEpoque(g: Granule): Epoque {
  const d = new Date(`${g.jour}T12:00:00Z`);
  const debutAnnee = Date.UTC(d.getUTCFullYear(), 0, 1);
  return {
    id: `hls-${g.produit}-${g.jour}`,
    label: d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "2-digit" }),
    t: d.getUTCFullYear() + (d.getTime() - debutAnnee) / (366 * 864e5),
    kind: "hls",
    tiles: gibsTemplate(g.produit, g.jour),
    maxzoom: 12,
    resolution: "30 m",
    attribution:
      'Images HLS (NASA, <a href="https://gibs.earthdata.nasa.gov" target="_blank" rel="noopener">GIBS</a>), données Copernicus Sentinel-2 et Landsat',
    quand: `${HLS[g.produit].nom} du ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}${g.nuages != null ? ` · ${Math.round(g.nuages)} % de nuages sur la scène` : ""}`,
  };
}

/** Jours clairs des 120 derniers jours, Sentinel-2 et Landsat réunis (au plus `max`, les plus récents). */
export async function imagesRecentes(lat: number, lon: number, max = 8, signal?: AbortSignal): Promise<Epoque[]> {
  const lots = await Promise.all(
    (Object.keys(HLS) as HlsProduit[]).map(async (p) => {
      try {
        const r = await fetch(cmrUrl(p, lat, lon), { signal, headers: { "Client-Id": "pollutions-plus" } });
        return r.ok ? parseCmrUmm(await r.json(), p) : [];
      } catch (e) {
        if ((e as Error)?.name === "AbortError") throw e;
        return [];
      }
    }),
  );
  return joursClairs(lots.flat()).slice(0, max).map(hlsEpoque);
}
