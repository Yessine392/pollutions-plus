// La matière que portent les communes vues de près, quand le rendu calculé d'avance s'efface : la tôle rouillée des anciens
// sites industriels et la feuille du carton percé. Les volumes posés dessus : cinqVues.ts.
import type { AddLayerObject, ExpressionSpecification, FilterSpecification, Map as MLMap } from "maplibre-gl";
import { CARTON } from "./cinqTeintes.ts";
import { plusTard } from "./plusTard.ts";
import { encrePapier } from "./pollutants.ts";
import { groupeCommune } from "./tableCommunes.ts";
import type { CasiasData } from "./territoire.ts";
import { ZOOM_PRES } from "./volumes.ts";

export type Matiere = "rouille" | "carton";

/** Anciens sites au km² → part de la tôle rouillée (mêmes valeurs que scripts/rendus/rouille.py) */
const SITES = [0.02, 0.1, 0.3, 1, 3, 10, 30];
const COUVERTURE = [0, 0.04, 0.13, 0.34, 0.64, 0.92, 1];
export function rouille(densite: number): number {
  if (!(densite > SITES[0])) return 0;
  const k = SITES.findIndex((s) => densite < s);
  if (k < 0) return 1;
  const t = Math.log(densite / SITES[k - 1]) / Math.log(SITES[k] / SITES[k - 1]);
  return COUVERTURE[k - 1] + (COUVERTURE[k] - COUVERTURE[k - 1]) * t;
}
/** Part rouillée de chaque motif de la planche `tole.webp` */
export const MOTIFS = [0, 0.04, 0.09, 0.16, 0.26, 0.38, 0.52, 0.68, 0.84, 1];
/** Motif le plus proche ; une commune qui a des anciens sites a toujours au moins une piqûre de rouille. */
export function motif(densite: number): number {
  const c = rouille(densite);
  let k = 0;
  while (k < MOTIFS.length - 1 && c > (MOTIFS[k] + MOTIFS[k + 1]) / 2) k++;
  return densite > 0 ? Math.max(1, k) : 0;
}
const COTE = 384;
const SOURCES = [
  { suffixe: "-fr", source: "communes-fr", min: ZOOM_PRES[0], max: 9, cle: "id" as const },
  { suffixe: "", source: "communes", min: 9, max: 24, cle: "code_insee" as const },
];
const zoom = (...p: number[]) => ["interpolate", ["linear"], ["zoom"], ...p] as unknown as ExpressionSpecification;
const posees = new WeakMap<MLMap, Record<Matiere, string[]> & { planche?: Promise<void> }>();
const ajouter = (map: MLMap, couche: AddLayerObject, before: string) => map.style.addLayer(couche, before, { validate: false });

/** Découpe la planche en motifs que MapLibre répète dans les communes. */
async function charger(map: MLMap) {
  const img = new Image();
  img.src = `/data/rendus/tole${encrePapier() ? "" : "-sombre"}.webp`;
  await img.decode();
  const c = document.createElement("canvas");
  [c.width, c.height] = [COTE * MOTIFS.length, COTE];
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(img, 0, 0);
  MOTIFS.forEach((_, k) => {
    if (!map.hasImage(`tole${k}`)) map.addImage(`tole${k}`, x.getImageData(k * COTE, 0, COTE, COTE), { pixelRatio: 1.5 });
  });
}

/** Montre la matière demandée (ou aucune) ; ses couches ne sont créées qu'au premier besoin, à l'approche. */
export function syncMatieres(map: MLMap, actif: Matiere | null, casias: CasiasData | undefined, before: string) {
  plusTard(map, "matieres", ZOOM_PRES[0] - 0.6, () => montrer(map, actif, casias, before));
}

function montrer(map: MLMap, actif: Matiere | null, casias: CasiasData | undefined, before: string) {
  let p = posees.get(map);
  if (!p) posees.set(map, (p = { rouille: [], carton: [] }));
  if (!map.getLayer(before)) return;
  // le carton n'a de trous qu'en métropole
  const ici = (s: (typeof SOURCES)[number]) => (s.cle === "id" ? ["any", ["<", ["id"], 97000], [">=", ["id"], 98000]] : ["!=", ["slice", ["to-string", ["get", "code_insee"]], 0, 2], "97"]) as unknown as FilterSpecification;
  const commun = (s: (typeof SOURCES)[number]) => ({ source: s.source, "source-layer": "commune", minzoom: s.min, maxzoom: s.max, layout: { visibility: "none" as const } });
  if (actif === "rouille" && casias && !p.rouille.length) {
    p.planche ??= charger(map).catch(() => {
      delete p.planche; // réseau coupé : nouvel essai au prochain passage
    });
    const groupes: string[][] = MOTIFS.map(() => []);
    for (const [c, [n, , km2]] of Object.entries(casias.v)) groupes[motif(km2 > 0 ? n / km2 : 0)].push(c);
    const trait = encrePapier() ? ["rgba(30,36,42,0.55)", "rgba(255,255,255,0.55)"] : ["rgba(4,7,14,0.75)", "rgba(190,210,240,0.22)"];
    for (const s of SOURCES) {
      const lettre = groupeCommune(groupes, s.cle);
      const image = ["match", lettre, ...MOTIFS.flatMap((_, k) => [String(k), `tole${k}`]), "tole0"] as unknown as ExpressionSpecification;
      const id = `tole${s.suffixe}`;
      // de tout près, la tôle laisse deviner les rues
      ajouter(map, { id, type: "fill", ...commun(s), paint: { "fill-pattern": image, "fill-opacity": zoom(ZOOM_PRES[0], 0, 8, 1, 11.5, 1, 14, 0.6), "fill-antialias": false } }, before);
      // plaques soudées : un joint creux et son arête éclairée
      ajouter(map, { id: `${id}-joint`, type: "line", ...commun(s), paint: { "line-color": trait[0], "line-width": zoom(8, 0.5, 11, 1.6, 14, 3), "line-opacity": zoom(ZOOM_PRES[0], 0, 8.2, 1) } }, before);
      ajouter(map, { id: `${id}-arete`, type: "line", ...commun(s), paint: { "line-color": trait[1], "line-width": zoom(8, 0.4, 11, 1, 14, 1.6), "line-translate": [0.8, 0.9], "line-opacity": zoom(8.2, 0, 9, 1) } }, before);
      p.rouille.push(id, `${id}-joint`, `${id}-arete`);
    }
  }
  if (actif === "carton" && !p.carton.length) {
    const teinte = CARTON[encrePapier() ? "papier" : "sombre"];
    for (const s of SOURCES) {
      const id = `carton${s.suffixe}`;
      ajouter(map, { id, type: "fill", ...commun(s), filter: ici(s), paint: { "fill-color": teinte, "fill-opacity": zoom(ZOOM_PRES[0], 0, 8, 1, 10.5, 0.94, 13, 0.6) } }, before);
      ajouter(map, { id: `${id}-pli`, type: "line", ...commun(s), filter: ici(s), paint: { "line-color": encrePapier() ? "rgba(140,118,84,0.38)" : "rgba(140,160,205,0.26)", "line-width": zoom(8, 0.4, 12, 1.1), "line-opacity": zoom(8, 0, 9, 1) } }, before);
      p.carton.push(id, `${id}-pli`);
    }
  }
  for (const k of ["rouille", "carton"] as const) for (const id of p[k]) map.setLayoutProperty(id, "visibility", k === actif ? "visible" : "none");
}
