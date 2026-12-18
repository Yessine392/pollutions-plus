// Fondu des lignes de courant selon la hauteur de la caméra, repris de God's Eye View (licence MIT,
// © 2026 Bilawal Sidhu, voir README.md) : windHeightFade() de src/layers/wind/gpuRendering.js.
// Adaptation : sur une carte plane, la hauteur de la caméra devient le zoom (une ligne de courant
// s'efface quand on s'approche, comme dans GEV sous 15 km d'altitude).

/** Fondu linéaire entre `low` (0) et `high` (1), borné. GEV : 15 000 m → 60 000 m. */
export function heightFade(value: number, low: number, high: number): number {
  return Math.max(0, Math.min(1, (value - low) / (high - low)));
}

/** Équivalent pour le zoom de la carte : plein jusqu'à `full`, nul à partir de `none`. */
export function zoomFade(zoom: number, full: number, none: number): number {
  return heightFade(-zoom, -none, -full);
}
