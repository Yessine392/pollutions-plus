// Table de couleurs par bandes, reprise de God's Eye View (licence MIT, © 2026 Bilawal Sidhu, voir README.md) :
// scalePosition(), colorTable(), writeColor() et fieldOpacity() de src/layers/airQuality/field.js.
// Adaptations : TypeScript ; la table devient une texture de 1024 × 1 pixels lue par le nuanceur du champ ;
// opacité réglable (le champ de l'eau couvre aussi les zones saines, d'un voile léger).

/**
 * Où tombe une valeur sur une échelle de `limits` (limits.length + 1 bandes) : l'indice de la bande plus
 * la part parcourue dans cette bande. La bande ouverte du haut est prise aussi large que celle du dessous.
 */
export function scalePosition(limits: number[], value: number): number {
  if (!(value > 0)) return 0;
  let low = 0;
  for (let i = 0; i < limits.length; i++) {
    if (value <= limits[i]) return i + (value - low) / (limits[i] - low);
    low = limits[i];
  }
  const span = low - limits[limits.length - 2];
  return Math.min(limits.length + 1, limits.length + (value - low) / span);
}

/** Opacité du champ à la position p : GEV laisse l'air sain presque transparent (0,05 + 0,26 p, plafond 0,82). */
export type OpacityRule = { base: number; perBand: number; max: number };
export const GEV_OPACITY: OpacityRule = { base: 0.05, perBand: 0.26, max: 0.82 };
export const fieldOpacity = (p: number, o: OpacityRule = GEV_OPACITY) => Math.min(o.max, o.base + o.perBand * p);

/** Valeur haute de la table : la dernière limite plus la largeur de la bande du dessous. */
export const tableTop = (limits: number[]) => 2 * limits[limits.length - 1] - limits[limits.length - 2];

/**
 * Écrit la couleur d'une valeur (0–255) : la couleur propre de chaque bande est au milieu de la bande,
 * pour que le champ et un point de même valeur s'accordent, et se fond dans ses voisines entre deux milieux.
 */
function writeColor(rgba: Uint8Array, offset: number, rgb: [number, number, number][], limits: number[], value: number, o: OpacityRule) {
  const p = scalePosition(limits, value);
  const q = Math.min(rgb.length - 1, Math.max(0, p - 0.5));
  const i = Math.min(rgb.length - 2, Math.floor(q));
  const f = q - i;
  const low = rgb[i];
  const high = rgb[i + 1];
  rgba[offset] = Math.round(low[0] + (high[0] - low[0]) * f);
  rgba[offset + 1] = Math.round(low[1] + (high[1] - low[1]) * f);
  rgba[offset + 2] = Math.round(low[2] + (high[2] - low[2]) * f);
  rgba[offset + 3] = Math.round(255 * fieldOpacity(p, o));
}

/** La table : `size` + 1 pixels RGBA de 0 à tableTop(limits). */
export function colorTable(bands: [number, number, number][], limits: number[], o: OpacityRule = GEV_OPACITY, size = 1023): Uint8Array {
  const top = tableTop(limits);
  const rgba = new Uint8Array((size + 1) * 4);
  for (let i = 0; i <= size; i++) writeColor(rgba, i * 4, bands, limits, (i * top) / size, o);
  return rgba;
}
