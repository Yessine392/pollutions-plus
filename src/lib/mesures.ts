// Lecture du flux « temps réel » des stations officielles (LCSQA, flux E2), sans dépendance au réseau.
// Trois pièges du fichier, vérifiés sur les données :
//  - l'heure est en temps universel en métropole et en heure locale outre-mer (note technique du LCSQA, 2018) :
//    lue telle quelle, une mesure de métropole était datée une heure trop tôt en hiver, deux en été ;
//  - une station muette garde sa dernière valeur dans le fichier, parfois vieille de plus d'un jour ;
//  - les données ne sont pas validées : de petites valeurs négatives (bruit de l'appareil près de zéro) y sont
//    normales, et une valeur impossible peut passer.

export const POLLUANTS_E2: Record<string, string> = {
  NO2: "nitrogen_dioxide",
  PM10: "pm10",
  "PM2.5": "pm2_5",
  "PM2,5": "pm2_5",
  O3: "ozone",
};

/** Dernière mesure : valeur horaire (µg/m³), début de l'heure mesurée (heure locale du lieu), puis la moyenne
 * comparable au guide de l'OMS : 24 h pour les particules et le NO₂, la plus forte sur 8 h pour l'ozone. */
export type Mesure = [valeur: number, debut: string, moyenne: number | null];
export type MesuresE2 = { updated: string; values: Record<string, Record<string, Mesure>> };

const H = 3600e3;
/** Au-delà, une station est considérée comme muette (les régions publient avec 1 à 4 h d'écart). */
export const AGE_MAX_H = 6;
/** Décalage horaire des outre-mer, d'après le début du code de la station (pas d'heure d'été). */
const DECALAGE: Record<string, number> = { FR37: -4, FR38: 4, FR39: -4, FR40: -3, FR43: 3 };

/** « 2026/12/23 23:00:00 » → instant du début de l'heure mesurée. */
export function instantE2(site: string, date: string): number {
  const t = Date.parse(`${date.slice(0, 10).replace(/\//g, "-")}T${date.slice(11, 16)}:00Z`);
  return t - (DECALAGE[site.slice(0, 4)] ?? 0) * H;
}

const PARIS = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const heureParis = (t: number) => PARIS.format(t).replace(" ", "T");
/** Heure locale du lieu, « AAAA-MM-JJTHH:MM » : celle de Paris en métropole. */
function heureLocale(site: string, t: number): string {
  const d = DECALAGE[site.slice(0, 4)];
  return d == null ? heureParis(t) : new Date(t + d * H).toISOString().slice(0, 16);
}

/** Moyenne à comparer au guide de l'OMS sur les 24 h finissant à la dernière mesure ; null si trop d'heures manquent. */
function moyenneGuide(serie: Map<number, number>, fin: number, polluant: string): number | null {
  const moyenne = (dernier: number, heures: number) => {
    let s = 0;
    let n = 0;
    for (let i = 0; i < heures; i++) {
      const v = serie.get(dernier - i * H);
      if (v != null) {
        s += v;
        n++;
      }
    }
    return n >= heures * 0.75 ? s / n : null;
  };
  if (polluant !== "ozone") return moyenne(fin, 24);
  let max: number | null = null;
  for (let i = 0; i <= 16; i++) {
    const m = moyenne(fin - i * H, 8);
    if (m != null && (max == null || m > max)) max = m;
  }
  return max;
}

const arrondi = (v: number) => Math.round(v * 10) / 10;

export function lireE2(textes: string[]): MesuresE2 {
  const series = new Map<string, Map<string, Map<number, number>>>();
  let dernier = 0;
  for (const texte of textes) {
    const lignes = texte.split("\n");
    const tete = (lignes[0] ?? "").replace(/^\uFEFF/, "").split(";").map((h) => h.replace(/"/g, "").trim());
    const [iDebut, iSite, iPol, iVal, iValid] = ["Date de début", "code site", "Polluant", "valeur", "validité"].map((h) => tete.indexOf(h));
    if (Math.min(iDebut, iSite, iPol, iVal, iValid) < 0) continue; // fichier absent ou page d'erreur
    for (let k = 1; k < lignes.length; k++) {
      const c = lignes[k].split(";");
      if (c.length < tete.length - 2) continue;
      const lu = (i: number) => (c[i] ?? "").replace(/"/g, "").trim();
      const pol = POLLUANTS_E2[lu(iPol)];
      if (!pol || !lu(iVal) || lu(iValid) === "-1") continue;
      const v = parseFloat(lu(iVal).replace(",", "."));
      const site = lu(iSite);
      const t = instantE2(site, lu(iDebut));
      if (!Number.isFinite(v) || v < -10 || !Number.isFinite(t)) continue;
      let s = series.get(site);
      if (!s) series.set(site, (s = new Map()));
      let p = s.get(pol);
      if (!p) s.set(pol, (p = new Map()));
      p.set(t, v);
      if (t > dernier) dernier = t;
    }
  }
  const values: MesuresE2["values"] = {};
  for (const [site, pols] of series) {
    // Les PM2,5 sont une partie des PM10 : nettement au-dessus, la mesure est fausse
    const [fines, pm10] = [pols.get("pm2_5"), pols.get("pm10")];
    if (fines && pm10)
      for (const [t, v] of fines) {
        const w = pm10.get(t);
        if (w != null && v > 1.3 * w + 10) fines.delete(t);
      }
    for (const [pol, serie] of pols) {
      if (!serie.size) continue;
      const fin = Math.max(...serie.keys());
      if (dernier - fin > AGE_MAX_H * H) continue;
      const m = moyenneGuide(serie, fin, pol);
      (values[site] ??= {})[pol] = [arrondi(Math.max(0, serie.get(fin)!)), heureLocale(site, fin), m == null ? null : arrondi(Math.max(0, m))];
    }
  }
  return { updated: dernier ? heureParis(dernier) : "", values };
}

/** « 2026-12-24T23:00 » → « de 23 h à 0 h » : une mesure horaire est la moyenne d'une heure entière. */
export function trancheHoraire(debut: string): string {
  const h = Number(debut.slice(11, 13));
  return `de ${h} h à ${(h + 1) % 24} h`;
}

/** Station d'outre-mer : ses heures sont celles du lieu, pas de Paris. */
export const heureDuLieu = (code: string) => code.slice(0, 4) in DECALAGE;
