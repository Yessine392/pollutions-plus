// Annotations posées sur la carte, à la manière de mapped.earth : les quelques valeurs extrêmes de la
// vue sont nommées directement à leur place, d'un trait fin et d'un libellé (nom en machine à écrire,
// valeur en serif). Le texte n'est jamais dans une légende à part : il est là où se trouve la donnée.

export type Annot = {
  lon: number;
  lat: number;
  /** nom du lieu (commune, station, site) */
  nom: string;
  /** valeur lisible, unité comprise */
  valeur: string;
  /** précision discrète sous la valeur (rang, contexte) */
  note?: string;
};

export type Candidat = { lon: number; lat: number; v: number; nom: string; valeur: string; note?: string };

function km(a: { lon: number; lat: number }, b: { lon: number; lat: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/**
 * Les `n` plus fortes valeurs, éloignées d'au moins `ecartKm` les unes des autres (sinon trois
 * usines d'un même port se disputeraient le même endroit), en France métropolitaine seulement :
 * les DROM sont dans leurs encarts, hors du cadre principal.
 */
export function extremes(cands: Candidat[], n = 4, ecartKm = 140): Annot[] {
  const metro = cands.filter((c) => c.v > 0 && c.lon > -5.5 && c.lon < 10 && c.lat > 41 && c.lat < 51.5);
  metro.sort((a, b) => b.v - a.v);
  const out: Candidat[] = [];
  for (const c of metro) {
    if (out.some((o) => km(o, c) < ecartKm)) continue;
    out.push(c);
    if (out.length >= n) break;
  }
  return out.map(({ lon, lat, nom, valeur, note }) => ({ lon, lat, nom, valeur, note }));
}

/** « RHONE A LYON » → « Rhône à Lyon » est hors de portée ; on se contente de raccourcir proprement. */
export function court(nom: string, max = 26) {
  const s = nom.replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}
