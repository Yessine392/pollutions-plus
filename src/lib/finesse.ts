// Écran très fin (plus de 2 pixels par point) sur un téléphone qui ne suit pas : la carte se dessine alors à
// 2 pixels par point, soit jusqu'à 2,2 fois moins de pixels. Décidé sur mesure, pendant que la carte bouge :
// un téléphone rapide garde toute sa finesse.
import type { Map as MLMap } from "maplibre-gl";

const PLAFOND = 2;
const IMAGES = 24;
/** Sous 30 images par seconde, le glissement se voit saccader. */
const LENT_MS = 34;

/** Médiane trop longue ? Un à-coup isolé (tuile, calcul) ne compte pas. */
export function tropLent(ecarts: number[]): boolean {
  return ecarts.length >= IMAGES && [...ecarts].sort((a, b) => a - b)[ecarts.length >> 1] > LENT_MS;
}

export function adapterFinesse(map: MLMap) {
  if (map.getPixelRatio() <= PLAFOND) return;
  let avant = 0;
  let ecarts: number[] = [];
  const debut = () => (avant = 0);
  const image = () => {
    if (!map.isMoving()) return;
    const t = performance.now();
    // un long trou est une pause du doigt, pas une image lente
    if (avant && t - avant < 500) ecarts.push(t - avant);
    if (ecarts.length > 3 * IMAGES) ecarts = ecarts.slice(-2 * IMAGES);
    avant = t;
  };
  const fin = () => {
    if (!tropLent(ecarts)) return;
    map.off("movestart", debut);
    map.off("render", image);
    map.off("moveend", fin);
    map.setPixelRatio(PLAFOND);
  };
  map.on("movestart", debut);
  map.on("render", image);
  map.on("moveend", fin);
}
