// Plateaux vus de près : le radon et les zones nitrates gardent leur sol soulevé à tous les zooms. Le dessus reste
// exactement à sa place, avec ses limites et ses noms ; la falaise est une pile de copies du contour, décalées vers
// le bas de l'écran et dessinées du pied vers le bord : elles cachent juste ce que cacherait un vrai volume vu du sud.
// La falaise garde sa hauteur à l'écran pendant que le contour, lui, se précise.
import type { AddLayerObject, ExpressionSpecification, FilterSpecification, Map as MLMap } from "maplibre-gl";
import { RADON_SOCLE } from "./papier.ts";
import { plusTard } from "./plusTard.ts";
import { encrePapier } from "./pollutants.ts";
import { groupeCommune } from "./tableCommunes.ts";
import { ZOOM_PRES, rgb } from "./volumes.ts";

const PAS = 2;
/** Hauteurs à l'écran, en pixels : celles des rendus au passage de relais (radon.py, zones.py) */
const DEUX_PX = 12;
const TROIS_PX = 32;
const ZONES_PX = 26;
type Id = "radon" | "zones";

/** Teinte de la falaise à cette hauteur (0 : pied, 1 : bord) : ombre au pied, strates, lisière éclairée. */
function falaise(haut: string, h: number): string {
  const [a, b] = [rgb(encrePapier() ? "#3A141C" : "#05070F"), rgb(haut)];
  const t = 0.3 + 0.34 * h - (Math.floor(h * 5) % 2 ? 0.07 : 0);
  return `rgb(${a.map((v, i) => Math.round(255 * (v + (b[i] - v) * t))).join(",")})`;
}

const posees = new WeakMap<MLMap, Record<Id, string[]>>();
const fondu = ["interpolate", ["linear"], ["zoom"], ZOOM_PRES[0], 0, 8, 1] as unknown as ExpressionSpecification;
// la falaise pousse pendant que le rendu s'efface
const decalage = (px: number) => ["interpolate", ["linear"], ["zoom"], ZOOM_PRES[0], ["literal", [0, 0]], ZOOM_PRES[1], ["literal", [0, px]]] as unknown as ExpressionSpecification;

/** Ajoute une couche sans la faire contrôler : à chaque ajout, MapLibre recopierait le style entier. */
const ajouter = (map: MLMap, couche: AddLayerObject, before: string) => map.style.addLayer(couche, before, { validate: false });

/** Une falaise de `px` pixels, et l'ombre qu'elle porte à son pied. */
function dresser(map: MLMap, ids: string[], nom: string, source: string, px: number, couleur: string, before: string, filtre?: FilterSpecification) {
  const poser = (id: string, de: number, teinte: string) => {
    ajouter(
      map,
      {
        id,
        type: "fill",
        source,
        minzoom: ZOOM_PRES[0],
        layout: { visibility: "none" },
        ...(filtre ? { filter: filtre } : {}),
        paint: { "fill-color": teinte, "fill-translate": decalage(de), "fill-translate-anchor": "viewport", "fill-opacity": fondu },
      },
      before,
    );
    ids.push(id);
  };
  for (const k of [14, 11, 8, 5, 2]) poser(`plateau-${nom}-ombre${k}`, px + k, "rgba(20,12,16,0.09)");
  for (let h = px; h > 0; h -= PAS) poser(`plateau-${nom}-${h}`, h, falaise(couleur, 1 - h / px));
}

/** Montre le plateau demandé (ou aucun) ; les couches ne sont créées qu'au premier besoin, à l'approche. */
export function syncPlateaux(map: MLMap, actif: Id | null, radon: Record<string, 1 | 2 | 3> | undefined, before: string) {
  plusTard(map, "plateaux", ZOOM_PRES[0] - 0.4, () => montrer(map, actif, radon, before));
}

function montrer(map: MLMap, actif: Id | null, radon: Record<string, 1 | 2 | 3> | undefined, before: string) {
  let p = posees.get(map);
  if (!p) posees.set(map, (p = { radon: [], zones: [] }));
  if (!map.getLayer(before)) return;
  if (actif === "radon" && radon && !p.radon.length) {
    const teintes = RADON_SOCLE[encrePapier() ? "papier" : "sombre"];
    // de près, les communes en tuiles s'arrêtent net au bord de leur tuile : la falaise vient d'un contour à part
    map.addSource("plateaux-radon", { type: "geojson", data: "/data/carte/plateaux-radon.json", tolerance: 0.2 });
    const communes = [
      { suffixe: "-fr", source: "communes-fr", min: ZOOM_PRES[0], max: 9, cle: "id" as const },
      { suffixe: "", source: "communes", min: 9, max: 24, cle: "code_insee" as const },
    ];
    for (const [c, px] of [[2, DEUX_PX], [3, TROIS_PX]] as const) {
      dresser(map, p.radon, `radon${c}`, "plateaux-radon", px, teintes[c - 1], before, ["==", ["get", "c"], c]);
      const codes = Object.keys(radon).filter((k) => radon[k] === c);
      for (const s of communes) {
        const commun = { source: s.source, "source-layer": "commune", minzoom: s.min, maxzoom: s.max, layout: { visibility: "none" as const }, filter: ["==", groupeCommune([codes], s.cle), "0"] as unknown as FilterSpecification };
        ajouter(map, { id: `plateau-radon${c}-toit${s.suffixe}`, type: "fill", ...commun, paint: { "fill-color": teintes[c - 1], "fill-opacity": fondu } }, before);
        ajouter(
      map,
          {
            id: `plateau-radon${c}-limites${s.suffixe}`,
            type: "line",
            ...commun,
            paint: { "line-color": encrePapier() ? "rgba(255,250,240,0.5)" : "rgba(255,255,255,0.2)", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.3, 11, 0.9], "line-opacity": fondu },
          },
          before,
        );
        p.radon.push(`plateau-radon${c}-toit${s.suffixe}`, `plateau-radon${c}-limites${s.suffixe}`);
      }
    }
  }
  if (actif === "zones" && !p.zones.length && map.getSource("nitrates_zv")) {
    const ble = encrePapier() ? "#C9A24C" : "#A67F3A";
    dresser(map, p.zones, "zones", "nitrates_zv", ZONES_PX, ble, before);
    if (!map.hasImage("sillons")) map.addImage("sillons", sillons(), { pixelRatio: 2 });
    const commun = { type: "fill" as const, source: "nitrates_zv", minzoom: ZOOM_PRES[0], layout: { visibility: "none" as const } };
    ajouter(map, { id: "plateau-zones-toit", ...commun, paint: { "fill-color": ble, "fill-opacity": fondu } }, before);
    ajouter(map, { id: "plateau-zones-sillons", ...commun, paint: { "fill-pattern": "sillons", "fill-opacity": fondu } }, before);
    p.zones.push("plateau-zones-toit", "plateau-zones-sillons");
  }
  for (const k of ["radon", "zones"] as const) for (const id of p[k]) map.setLayoutProperty(id, "visibility", k === actif ? "visible" : "none");
}

/** Motif labouré, comme dans le rendu : des sillons, pas des parcelles. */
function sillons(): { width: number; height: number; data: Uint8ClampedArray } {
  const n = 32;
  const data = new Uint8ClampedArray(n * n * 4);
  const force = encrePapier() ? 36 : 30;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const s = Math.cos(((x + 2 * y) / n) * 4 * Math.PI);
      data.set([...(s > 0 ? [255, 236, 190] : [70, 40, 10]), Math.abs(s) * force], (y * n + x) * 4);
    }
  return { width: n, height: n, data };
}
