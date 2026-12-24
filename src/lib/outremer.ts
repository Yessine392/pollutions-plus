// Territoires d'outre-mer : quatre emprises pour l'air (modèle CAMS mondial, satellite) et ce que les sources
// publiques n'y couvrent pas. Les deux îles des Antilles partagent la même emprise.
import type { AirGrid } from "./grid.ts";

type Emprise = [number, number, number, number]; // ouest, sud, est, nord
export type ZoneAir = "antilles" | "guyane" | "reunion" | "mayotte";

/** Pas du modèle mondial CAMS (0,4°, environ 45 km) : une grille plus fine n'apprendrait rien de plus. */
export const PAS_CAMS = 0.4;
/** Mêmes emprises que ZONES dans scripts/build_no2.py */
export const ZONES_AIR: Record<ZoneAir, Emprise> = {
  antilles: [-62.4, 13.6, -60, 17.2],
  guyane: [-55.2, 1.6, -50.8, 6.4],
  reunion: [54.4, -22.4, 56.8, -20],
  mayotte: [44, -14, 46.4, -11.6],
};
const PAR_DEP: Record<string, ZoneAir> = { "971": "antilles", "972": "antilles", "973": "guyane", "974": "reunion", "976": "mayotte" };

/** Zone d'air d'un département d'outre-mer (« 974 »), null en métropole. */
export const zoneAirDe = (dep: string | null | undefined): ZoneAir | null => (dep && PAR_DEP[dep]) || null;

export function grilleZone(z: ZoneAir): { lats: number[]; lons: number[] } {
  const [o, s, e, n] = ZONES_AIR[z];
  const suite = (a: number, b: number) => Array.from({ length: Math.round((b - a) / PAS_CAMS) + 1 }, (_, i) => +(a + i * PAS_CAMS).toFixed(2));
  return { lats: suite(s, n), lons: suite(o, e) };
}

/** Cale une grille locale sur les heures de la grille nationale (la frise est commune) ; null si elles ne se recouvrent pas. */
export function calerHeures(local: AirGrid, times: string[]): AirGrid | null {
  const idx = times.map((t) => local.times.indexOf(t));
  if (!idx.some((i) => i >= 0)) return null;
  // une heure absente reprend la plus proche connue : les deux réponses n'ont pas forcément le même âge en cache
  const connus = idx.flatMap((i, t) => (i >= 0 ? [t] : []));
  const src = idx.map((i, t) => (i >= 0 ? i : idx[connus.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a))]));
  const cale = <T>(serie: T[]) => src.map((i) => serie[i]);
  return {
    ...local,
    times,
    values: Object.fromEntries(Object.entries(local.values).map(([k, v]) => [k, cale(v)])),
    wind: local.wind && { ...local.wind, u: cale(local.wind.u), v: cale(local.wind.v) },
  };
}

/** Emprises des départements (mêmes que scripts/check_data.py), pour compter ce qui y est mesuré. */
const BOITES: Record<string, Emprise> = {
  "971": [-61.9, 15.8, -60.8, 16.6],
  "972": [-61.3, 14.3, -60.7, 15],
  "973": [-54.7, 2, -51.5, 6],
  "974": [55.1, -21.5, 55.9, -20.8],
  "976": [44.9, -13.1, 45.4, -12.5],
};
type Tableau = { columns: string[]; rows: (string | number | null)[][]; periodes?: Record<string, [string, string]> };
const dedans = (b: Emprise, lon: number, lat: number) => lon >= b[0] && lat >= b[1] && lon <= b[2] && lat <= b[3];
/** Une station au moins a-t-elle analysé ce paramètre sur le territoire ? */
export function stationsIci(d: Tableau | null, dep: string | null, cle: string): boolean {
  const b = dep && BOITES[dep];
  if (!d || !b) return true;
  const [x, y, n] = ["lon", "lat", `${cle}_n`].map((c) => d.columns.indexOf(c));
  return d.rows.some((r) => !!r[n] && dedans(b, +r[x]!, +r[y]!));
}

const mois = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
/** « derniers mois publiés (décembre 2022 à décembre 2024) » là où la publication est en retard, sinon null. */
export function periodeEnRetard(p: [string, string] | undefined): string | null {
  return p ? `derniers mois publiés (${mois(p[0])} à ${mois(p[1])})` : null;
}
/** Période d'une station : `periodes` est rangé par territoire d'outre-mer (« 972 ») ou agence de l'eau (« 02 », début du code). */
export function periodeStation(d: { periodes?: Record<string, [string, string]> } | null, code: string, lon: number, lat: number): string | null {
  const dep = Object.keys(BOITES).find((k) => dedans(BOITES[k], lon, lat));
  return periodeEnRetard(d?.periodes?.[dep ?? code.slice(0, 2)]);
}

type Boite = { code: string; bbox: Emprise };
/** Territoire au centre de la carte : celui qui contient le point, sinon le plus proche à 1,2° près. */
export function territoireEn<T extends Boite>(lon: number, lat: number, list: T[]): T | null {
  let mieux: T | null = null;
  let d = 1.2;
  for (const t of list) {
    const [o, s, e, n] = t.bbox;
    const ecart = Math.max(o - lon, lon - e, s - lat, lat - n, 0);
    if (ecart === 0) return t;
    if (t.code !== "fx" && ecart <= d) [mieux, d] = [t, ecart];
  }
  return mieux;
}

export type VueCarte = { mode: string; terrKey: string; airKey: string; pollen: boolean; sat: boolean; /** plus forte colonne de NO₂ du satellite sur le territoire (µmol/m²) */ satMax: number | null; airLocal: boolean; atmo: boolean; nh3: boolean; azote: boolean; /** lieux où l'on mesure les pesticides dans l'air, si la carte les montre */ moulins?: { insee: string | null }[] | null; /** feux et fumée */ feux: boolean; rubans: boolean; stations: boolean; retard: string | null };

/** Ce qu'il faut savoir de la vue en cours sur ce territoire ; null quand elle s'y lit comme en métropole. */
export function noteOutremer(dep: string, v: VueCarte): string | null {
  if (!PAR_DEP[dep]) return null;
  if (v.mode === "air") {
    if (v.atmo) return null;
    if (v.azote) return "Rien à montrer ici : le modèle européen des dépôts d'azote s'arrête à la métropole.";
    if (v.nh3) return "Rien à montrer ici : l'inventaire européen de l'ammoniac s'arrête à la métropole.";
    if (v.moulins) return v.moulins.some((l) => l.insee?.startsWith(dep)) ? null : "Aucun lieu suivi assez longtemps ici : les pesticides dans l'air n'y sont pas mesurés, ou trop peu de mois.";
    if (v.feux) return "Rien à montrer ici : le modèle européen de fumée et cette carte des feux ne couvrent que la métropole.";
    if (v.sat)
      return v.satMax == null
        ? "La moyenne satellite de ce territoire n'est pas encore calculée."
        : `Au plus ${v.satMax} µmol/m² dans ce secteur en moyenne sur un mois${v.satMax < 22 ? " : c'est peu, la carte y reste dans sa teinte la plus claire" : ""}.`;
    if (v.pollen) return "Pas de prévision de pollens ici : le modèle européen s'arrête à l'Europe.";
    return !v.airLocal ? null : "Modèle mondial Copernicus, mailles de 45 km : une tendance à l'échelle de l'île ou du littoral. Les points sont les stations de mesure.";
  }
  if (v.mode === "rivieres" && !v.stations) return "Aucune analyse publiée ici pour cette mesure. Essayez une autre mesure dans le panneau.";
  if (v.mode === "rivieres" && (v.rubans || v.retard)) {
    const trace = v.rubans ? "Le tracé des cours d'eau ne couvre que la métropole : ici, chaque point est une station de mesure. " : "";
    return (trace + (v.retard ? `Rien de plus récent n'est publié : ${v.retard}.` : "")).trim();
  }
  if (v.mode === "territoire") {
    if (v.terrKey === "nitrates") return "Aucune zone à montrer ici : la délimitation publiée par le Sandre que nous utilisons ne couvre que la métropole.";
    if (v.terrKey === "navires") return "Aucune donnée ici : l'inventaire européen des navires s'arrête aux mers d'Europe.";
    if (v.terrKey === "ges" && dep === "976") return "Pas de bouquet ici : Mayotte ne figure pas dans les fichiers publiés de l'inventaire 2021.";
    if (v.terrKey.startsWith("metaux")) return "Aucun prélèvement ici : les mesures publiées de ce réseau ne couvrent que la métropole.";
    if (v.terrKey.startsWith("evolution")) return "Aucun sequin ici : cette comparaison sur vingt ans ne couvre que la métropole.";
    if (v.terrKey === "littoral") return "Aucun point ici : les fichiers de l'Ifremer que nous utilisons ne contiennent pas de mesure outre-mer sur les trois dernières années.";
    if (v.terrKey === "plages") return "Aucune plage ici : le fichier européen que nous utilisons ne contient pas de relevé outre-mer.";
    if (v.terrKey === "medicaments") {
      if (dep === "971" || dep === "973") return "Aucun point ici : ces huit médicaments n'y ont pas été assez cherchés dans les rivières depuis 2023, ou les analyses ne sont pas publiées.";
      if (dep === "974" || dep === "976") return "Ici, les analyses sont trop peu sensibles ou incomplètes pour se comparer à la métropole : ouvrez la fiche d'un point pour le détail.";
    }
    if (v.terrKey === "mines") return "Aucune mine à montrer ici : cette carte ne couvre que la métropole, y compris pour la Guyane et ses mines d'or.";
    if (v.terrKey === "algues") return "Aucune feuille ici : ces relevés d'ulves échouées ne couvrent que la Bretagne.";
    if (v.terrKey === "chlordecone" && dep !== "971" && dep !== "972") return "Aucun point ici : la chlordécone est suivie sur cette carte en Guadeloupe et en Martinique, où elle a été épandue.";
  }
  return null;
}
