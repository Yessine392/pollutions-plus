// Profil en coupe, repris de « The planet in profile » (mapped.earth) : une ligne lumineuse tracée sur
// la carte, et sous elle le relief des valeurs mesurées le long de cette ligne. Pour un champ continu
// (l'air), on échantillonne le champ ; pour des mesures ponctuelles (robinet, rivières, usines), on
// garde celles qui tombent dans un couloir de part et d'autre de la ligne, posées à leur distance.

export type LngLat = [number, number];

export const R_TERRE = 6371;

export function distKm(a: LngLat, b: LngLat) {
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLon = ((b[0] - a[0]) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a[1] * Math.PI) / 180) * Math.cos((b[1] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R_TERRE * Math.asin(Math.sqrt(x));
}

/** Points régulièrement espacés de A à B (interpolation linéaire : à l'échelle de la France, l'écart
 *  avec l'orthodromie est négligeable devant la maille des données). */
export function echantillons(a: LngLat, b: LngLat, n = 140): LngLat[] {
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  });
}

/**
 * Position d'un point par rapport au segment AB, dans un repère local en km (équirectangulaire,
 * centré sur le milieu du segment) : t de 0 à 1 le long de AB, d = écart perpendiculaire en km.
 */
export function projeter(a: LngLat, b: LngLat, p: LngLat): { t: number; d: number } {
  const lat0 = (((a[1] + b[1]) / 2) * Math.PI) / 180;
  const kx = (Math.PI / 180) * R_TERRE * Math.cos(lat0);
  const ky = (Math.PI / 180) * R_TERRE;
  const ax = a[0] * kx, ay = a[1] * ky;
  const bx = b[0] * kx - ax, by = b[1] * ky - ay;
  const px = p[0] * kx - ax, py = p[1] * ky - ay;
  const L2 = bx * bx + by * by || 1;
  const t = (px * bx + py * by) / L2;
  const d = Math.abs(px * by - py * bx) / Math.sqrt(L2);
  return { t, d };
}

export type PointCoupe = { t: number; v: number; nom: string; d: number };

/** Mesures ponctuelles dans le couloir (largeur `couloirKm` de chaque côté), triées le long de la ligne. */
export function dansLeCouloir<T>(a: LngLat, b: LngLat, items: T[], acc: (x: T) => { lon: number; lat: number; v: number; nom: string } | null, couloirKm = 8): PointCoupe[] {
  const out: PointCoupe[] = [];
  for (const it of items) {
    const x = acc(it);
    if (!x || !Number.isFinite(x.v)) continue;
    const { t, d } = projeter(a, b, [x.lon, x.lat]);
    if (t < 0 || t > 1 || d > couloirKm) continue;
    out.push({ t, v: x.v, nom: x.nom, d });
  }
  return out.sort((p, q) => p.t - q.t);
}

export type Profil = {
  /** longueur de la coupe en km */
  km: number;
  /** champ continu échantillonné (null là où il n'y a pas de donnée) */
  courbe?: (number | null)[];
  /** mesures ponctuelles posées le long de la ligne */
  points?: PointCoupe[];
  /** seuil à tracer (limite, valeur guide) */
  seuil?: { v: number; label: string };
  unite: string;
  titre: string;
  /** forme des points : disques (concentrations) ou aiguilles (masses rejetées) */
  forme?: "disques" | "aiguilles";
  format: (v: number) => string;
  /** demi-largeur du couloir des mesures ponctuelles, en km */
  couloirKm?: number;
};
