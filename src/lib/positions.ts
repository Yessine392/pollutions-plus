// Ce que vaut la position d'un point : colonne « precis » écrite par scripts/positions.py.
import type { Map as MLMap } from "maplibre-gl";

export const POSITION_EXACTE = 1;

const MENTIONS: Record<number, string> = {
  0: "Position approximative : le centre de la commune.",
  2: "Position retrouvée d'après l'adresse déclarée.",
  3: "Position à vérifier : la source place ce point hors de la commune qu'elle déclare.",
  4: "Position approximative : la source donne le même point à plusieurs sites.",
  5: "Position incertaine : deux registres officiels la placent à plus d'un kilomètre d'écart.",
};

/** Phrase à montrer quand la position n'est pas sûre, null sinon. */
export const mentionPosition = (precis: unknown): string | null => (precis == null || precis === "" ? null : (MENTIONS[Number(precis)] ?? null));

/** La même, en ligne de bulle. */
export function positionHTML(precis: unknown): string {
  const m = mentionPosition(precis);
  return m ? `<div style="margin-top:4px;font-size:11px;opacity:.8">◌ ${m}</div>` : "";
}

const CERCLE = "cercle-pointille";

/** Cercle en pointillés de `n` pixels de côté : une image en blanc pur, que la carte colore (SDF). */
export function dessinerCercle(n = 64, tirets = 10) {
  const data = new Uint8Array(n * n * 4);
  const [milieu, rayon, demi] = [(n - 1) / 2, n * 0.38, n * 0.024];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const [dx, dy] = [x - milieu, y - milieu];
      const tour = ((Math.atan2(dy, dx) / (2 * Math.PI) + 1) * tirets) % 1;
      // distance au tiret le plus proche, en pixels : le long du trait et en travers
      const long = Math.max(0, Math.abs(tour - 0.5) - 0.28) * ((2 * Math.PI * rayon) / tirets);
      const d = Math.hypot(long, Math.max(0, Math.abs(Math.hypot(dx, dy) - rayon) - demi));
      // un champ de distance MapLibre vaut 0,75 au bord et perd 1/8 par pixel
      data.set([255, 255, 255, Math.max(0, Math.round(255 * (0.75 + (0.5 - d) / 8)))], (y * n + x) * 4);
    }
  return { width: n, height: n, data };
}

/**
 * Cerne de pointillés, de près, les points des couches `ids` dont la position n'est pas sûre. Le cercle suit
 * l'affichage de sa couche ; les données doivent porter la propriété « precis ».
 */
export function cernerApprox(map: MLMap, ids: string[], couleur: string) {
  if (!map.hasImage(CERCLE)) map.addImage(CERCLE, dessinerCercle(), { sdf: true, pixelRatio: 2 });
  for (const id of ids) {
    const source = map.getLayer(id)?.source;
    if (!source || map.getLayer(`${id}-approx`)) continue;
    map.addLayer({
      id: `${id}-approx`,
      type: "symbol",
      source,
      minzoom: 7,
      filter: ["!=", ["coalesce", ["get", "precis"], POSITION_EXACTE], POSITION_EXACTE],
      layout: {
        visibility: map.getLayoutProperty(id, "visibility") === "none" ? "none" : "visible",
        "icon-image": CERCLE,
        "icon-size": ["interpolate", ["linear"], ["zoom"], 7, 0.55, 12, 1.5],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
      paint: { "icon-color": couleur, "icon-opacity": ["interpolate", ["linear"], ["zoom"], 7, 0, 8, 0.85] },
    });
  }
  map.on("styledata", () => {
    for (const id of ids) {
      if (!map.getLayer(id) || !map.getLayer(`${id}-approx`)) continue;
      const v = map.getLayoutProperty(id, "visibility") === "none" ? "none" : "visible";
      if (map.getLayoutProperty(`${id}-approx`, "visibility") !== v) map.setLayoutProperty(`${id}-approx`, "visibility", v);
    }
  });
}
