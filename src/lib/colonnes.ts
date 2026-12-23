// Survol des rendus en volume (colonnes de pesticides, piles de sols consommés).
//
// Les colonnes sont peintes dans une image : la carte ne les connaît pas. On garde leurs silhouettes dans des
// tableaux compacts, rangées par bandes de longitude ; trouver celle qui est sous le pointeur ne demande que
// quelques comparaisons, sans interroger la carte ni ses 35 000 communes.

/** Pas des bandes de longitude, en degrés : un peu plus large qu'une colonne */
const BANDE = 0.1;

export type Colonnes = {
  n: number;
  /** Indice de la colonne visible en ce point (la plus au sud passe devant), -1 s'il n'y en a pas */
  trouver: (lon: number, lat: number) => number;
  /** Contour fermé, prêt pour un polygone GeoJSON */
  contour: (i: number) => [number, number][];
};

/** `contours` : lon, lat, lon, lat… de chaque silhouette convexe, rangées du nord au sud. */
export function indexer(contours: number[][]): Colonnes {
  const n = contours.length;
  const boites = new Float64Array(n * 4);
  const bandes = new Map<number, number[]>();
  contours.forEach((c, i) => {
    let [o, s, e, h] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < c.length; k += 2) {
      o = Math.min(o, c[k]);
      e = Math.max(e, c[k]);
      s = Math.min(s, c[k + 1]);
      h = Math.max(h, c[k + 1]);
    }
    boites.set([o, s, e, h], i * 4);
    for (let b = Math.floor(o / BANDE); b <= Math.floor(e / BANDE); b++) {
      const l = bandes.get(b);
      if (l) l.push(i);
      else bandes.set(b, [i]);
    }
  });
  const dedans = (c: number[], x: number, y: number) => {
    let signe = 0;
    for (let k = 0; k < c.length; k += 2) {
      const m = (k + 2) % c.length;
      const v = (c[m] - c[k]) * (y - c[k + 1]) - (c[m + 1] - c[k + 1]) * (x - c[k]);
      if (v === 0) continue;
      if (signe && v > 0 !== signe > 0) return false;
      signe = v;
    }
    return true;
  };
  return {
    n,
    trouver(lon, lat) {
      const l = bandes.get(Math.floor(lon / BANDE));
      if (!l) return -1;
      for (let j = l.length - 1; j >= 0; j--) {
        const i = l[j];
        const b = i * 4;
        if (lon < boites[b] || lat < boites[b + 1] || lon > boites[b + 2] || lat > boites[b + 3]) continue;
        if (dedans(contours[i], lon, lat)) return i;
      }
      return -1;
    },
    contour(i) {
      const c = contours[i];
      const a: [number, number][] = [];
      for (let k = 0; k < c.length; k += 2) a.push([c[k], c[k + 1]]);
      a.push(a[0]);
      return a;
    },
  };
}

/** Contour en millièmes de degré, chaque sommet noté en écart au précédent → degrés. */
export function deplier(d: number[]): number[] {
  const out: number[] = [];
  let [x, y] = [0, 0];
  for (let k = 0; k < d.length; k += 2) {
    x += d[k];
    y += d[k + 1];
    out.push(x / 1000, y / 1000);
  }
  return out;
}
