// « Autour de chez moi » : ce qui se trouve à proximité d'une adresse, d'une position ou d'un point de la carte.
// Les données sont rangées par cases d'un demi-degré (scripts/autour.mjs) : on ne charge que les cases voisines,
// et c'est le navigateur qui calcule les distances. L'adresse ou la position n'est jamais envoyée au site.
import { distKm } from "./coupe.ts";
import { RIVER, type RiverKey, fmt, fmtMass, isMg, riverKeys } from "./pollutants.ts";
import { nomMilieu } from "./rejets.ts";
import { PLAST_LABEL, type PlastCat } from "./plastique.ts";
import { mentionPosition } from "./positions.ts";
import { type Releve, cleBaignade, jour } from "./releves.ts";
import { STEU_ETATS, radioSol, steuEtat } from "./territoire.ts";
import type { Site } from "./vueSite.ts";

export type CatAutour = "industrie" | "sols" | "riviere" | "nappe" | "epuration" | "radio" | "baignade" | "air";
export const CATS_AUTOUR: CatAutour[] = ["industrie", "sols", "riviere", "nappe", "epuration", "radio", "baignade", "air"];

/** Couleurs lisibles sur le papier clair comme sur le fond de nuit, avec un liseré blanc sur la carte */
export const CAT: Record<CatAutour, { label: string; un: string; plusieurs: string; couleur: string }> = {
  industrie: { label: "Industrie", un: "site industriel", plusieurs: "sites industriels", couleur: "#ea6a1f" },
  sols: { label: "Sols pollués", un: "sol pollué", plusieurs: "sols pollués", couleur: "#a16a1c" },
  riviere: { label: "Rivières", un: "point de mesure en rivière", plusieurs: "points de mesure en rivière", couleur: "#0e97b5" },
  nappe: { label: "Nappes", un: "point de mesure en nappe", plusieurs: "points de mesure en nappe", couleur: "#3b63d8" },
  epuration: { label: "Épuration", un: "station d'épuration", plusieurs: "stations d'épuration", couleur: "#c2417c" },
  radio: { label: "Radioactivité", un: "balise de radioactivité", plusieurs: "balises de radioactivité", couleur: "#b8433a" },
  baignade: { label: "Baignade", un: "eau de baignade", plusieurs: "eaux de baignade", couleur: "#17a673" },
  air: { label: "Air", un: "station de mesure de l'air", plusieurs: "stations de mesure de l'air", couleur: "#8b5cd6" },
};

/** Rayons proposés, en km */
export const RAYONS = [0.5, 1, 2, 5, 10, 20];
export const RAYON_DEFAUT = 2;
const RAYON_MAX = RAYONS[RAYONS.length - 1];
export const rayonTexte = (km: number) => (km < 1 ? `${km * 1000} m` : `${km} km`);
export function rayonDepuisParam(p: string | null): number | null {
  const v = Number(p);
  return RAYONS.includes(v) ? v : null;
}

type Case = Partial<Record<CatAutour, unknown[][]>>;
/** Côté d'une case en degrés : le même que PAS dans scripts/autour.mjs */
const PAS = 0.5;

/** Cases à lire pour couvrir le plus grand rayon : changer de rayon ne charge donc plus rien. */
export function casesDe(lat: number, lon: number, km = RAYON_MAX): string[] {
  const dLat = km / 110.5;
  const dLon = km / (111.3 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  const r: string[] = [];
  for (let x = Math.floor((lon - dLon) / PAS); x <= Math.floor((lon + dLon) / PAS); x++)
    for (let y = Math.floor((lat - dLat) / PAS); y <= Math.floor((lat + dLat) / PAS); y++) r.push(`${x}_${y}`);
  return r;
}

const lues = new Map<string, Promise<Case>>();
/** Lit les cases voisines, une seule fois chacune ; une case sans rien (mer, étranger) n'existe pas. */
export async function lireAutour(lat: number, lon: number): Promise<Case[]> {
  return Promise.all(
    casesDe(lat, lon).map((c) => {
      let p = lues.get(c);
      if (!p) {
        p = fetch(`/data/carte/autour/${c}.json`).then((r) => {
          if (r.status === 404) return {};
          if (!r.ok) throw new Error(`case ${c} : ${r.status}`);
          return r.json() as Promise<Case>;
        });
        // un échec de réseau ne doit pas rester en mémoire
        p.catch(() => lues.delete(c));
        lues.set(c, p);
      }
      return p;
    }),
  );
}

export type PointAutour = {
  id: string;
  cat: CatAutour;
  nom: string;
  lon: number;
  lat: number;
  /** distance en km */
  d: number;
  /** « au nord-est » */
  cap: string;
  /** ce que c'est, en une ligne */
  resume: string;
  lignes: string[];
  /** ce qui mérite l'attention : seuil haut, repère dépassé, baignade insuffisante */
  alerte: string | null;
  site?: Site;
  /** fiche de relevés à ouvrir, et le polluant à montrer sur la carte (un point n'a pas toujours les trois) */
  releve?: Releve;
  polluant?: RiverKey;
  /** code de la station d'air, pour y joindre la mesure en direct */
  station?: string;
};

const CAPS = ["au nord", "au nord-est", "à l'est", "au sud-est", "au sud", "au sud-ouest", "à l'ouest", "au nord-ouest"];
export function cap(de: { lat: number; lon: number }, vers: { lat: number; lon: number }) {
  const x = (vers.lon - de.lon) * Math.cos((de.lat * Math.PI) / 180);
  const a = (Math.atan2(x, vers.lat - de.lat) * 180) / Math.PI;
  return CAPS[Math.round(((a + 360) % 360) / 45) % 8];
}
/** 0,34 km → « 340 m » ; en dessous de 50 m, la position publiée n'est pas plus précise. */
export const distanceTexte = (d: number) => (d < 0.05 ? "sur place" : d < 0.995 ? `${Math.round(d * 100) * 10} m` : `${fmt(d, d < 10 ? 1 : 0)} km`);

const maj = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const INFLUENCE: Record<string, string> = { traffic: "au bord du trafic", industrial: "près d'une industrie", background: "loin des sources directes" };
const QUALITE = ["Pas encore classée", "Qualité insuffisante", "Qualité suffisante", "Bonne qualité", "Excellente qualité"];

type Detail = Pick<PointAutour, "resume" | "lignes" | "alerte" | "site" | "releve" | "polluant" | "station">;

function eau(l: unknown[], milieu: "riv" | "nap"): Detail {
  const [, , , code, max, date] = l as [string, number, number, string, (number | null)[], string | null];
  const cles = riverKeys(milieu);
  const hauts: RiverKey[] = [];
  const lignes = cles.flatMap((k, i) => {
    const v = max[i];
    if (v == null) return [];
    const { short, unit, ref } = RIVER[k];
    if (v > ref) hauts.push(k);
    return [`${short} : ${v > 0 ? `${fmt(v, isMg(k) ? 0 : 2)} ${unit} au plus haut` : "cherché, jamais mesuré"} (repère ${fmt(ref, 1)} ${unit})`];
  });
  return {
    resume: hauts.length ? `${hauts.map((k) => RIVER[k].short).join(", ")} au-dessus du repère` : `Sous les repères (${cles.filter((_, i) => max[i] != null).map((k) => RIVER[k].short.toLowerCase()).join(", ")})`,
    lignes: [...lignes, ...(date ? [`Deux ans d'analyses, la dernière le ${jour(date)}.`] : [])],
    alerte: hauts.length ? "au-dessus du repère" : null,
    releve: { quoi: milieu === "riv" ? "riviere" : "nappe", cle: code },
    polluant: hauts[0] ?? cles.find((_, i) => max[i] != null),
  };
}

const position = (precis: unknown) => [mentionPosition(precis)].filter((m) => m !== null);

function decrire(cat: CatAutour, l: unknown[]): Detail {
  const [nom, lon, lat] = l as [string, number, number];
  if (cat === "riviere") return eau(l, "riv");
  if (cat === "nappe") return eau(l, "nap");
  if (cat === "industrie") {
    const [, , , commune, seveso, plastique, data, activite, rejets, accidents, precis, dechets] = l as [string, number, number, string | null, string | null, PlastCat | null, number, string | null, [string, string, number][] | null, number, number, ["d" | "i", string] | null];
    const quoi = [dechets && (dechets[0] === "d" ? "décharge" : "incinérateur"), seveso && `Seveso seuil ${seveso}`, rejets && "rejets déclarés", plastique && PLAST_LABEL[plastique].toLowerCase(), data && "centre de données"].filter(Boolean) as string[];
    return {
      resume: maj(quoi.join(", ") || "site industriel"),
      lignes: [
        ...(commune ? [data ? `Exploitant : ${commune}` : commune] : []),
        ...(activite ? [maj(activite)] : []),
        ...(rejets?.length ? [`Rejets déclarés sur un an : ${rejets.map(([m, p, q]) => `${p.replace(/\s*\(.*$/, "")} ${fmtMass(q)} (${nomMilieu(m)})`).join(", ")}.`] : []),
        ...(accidents ? [`${accidents} accident${accidents > 1 ? "s" : ""} ou incident${accidents > 1 ? "s" : ""} dans la base ARIA.`] : []),
        ...position(precis),
      ],
      alerte: seveso === "haut" ? "Seveso seuil haut" : null,
      ...(dechets ? { releve: { quoi: "dechets" as const, cle: dechets[1] } } : {}),
      site: { nom, lat, lon, kind: seveso ? "seveso" : rejets ? "industrie" : plastique ? "plastique" : "datacenter", details: [commune, quoi[0] && maj(quoi[0])].filter(Boolean) as string[] },
    };
  }
  if (cat === "sols") {
    const [, , , commune, statut, polluants, sis, precis] = l as [string, number, number, string | null, string | null, string[], number, number?];
    return {
      resume: polluants.length ? polluants.slice(0, 3).join(", ") : statut ? `Instruction ${statut.toLowerCase()}` : "Secteur d'information sur les sols",
      lignes: [
        ...(commune ? [commune] : []),
        ...(polluants.length > 3 ? [`Polluants cités : ${polluants.join(", ")}.`] : []),
        ...(statut ? [`Instruction de l'administration : ${statut.toLowerCase()}.`] : []),
        ...(sis ? ["Secteur d'information sur les sols : à signaler à l'acheteur ou au locataire du terrain."] : []),
        ...position(precis),
      ],
      alerte: null,
      site: { nom, lat, lon, kind: statut ? "sol" : "sis", details: statut ? [`instruction ${statut.toLowerCase()}`] : [] },
    };
  }
  if (cat === "epuration") {
    const [, , , commune, code, perf, perf_avant, charge, capacite, annee] = l as [string, number, number, string, string, 0 | 1 | null, 0 | 1 | null, number | null, number, number];
    const etat = steuEtat({ perf, perf_avant });
    return {
      resume: `Rejets en ${annee} : ${STEU_ETATS[etat].label}`,
      lignes: [
        commune,
        charge ? `Reçoit jusqu'à la pollution de ${fmt(charge)} habitants.` : `Taille : ${fmt(capacite)} équivalents-habitants.`,
        ...(etat === 1 || etat === 2 ? ["« Non conforme » peut aussi vouloir dire que le suivi était incomplet."] : []),
      ],
      alerte: etat === 1 || etat === 2 ? "non conforme" : null,
      releve: { quoi: "steu", cle: code },
    };
  }
  if (cat === "radio") {
    const [, , , commune, code, med, ciel] = l as [string, number, number, string, string, number | null, number | null];
    const sol = radioSol({ med, ciel });
    return {
      resume: med == null ? "Pas assez de mesures valides cette semaine" : `Niveau habituel : ${fmt(Math.round(med))} nSv/h`,
      lignes: [
        commune,
        ...(sol != null ? [`Dont ${fmt(Math.round(sol))} nSv/h venus surtout du sol.`] : med != null ? ["Cette balise ne se compare pas aux autres."] : []),
      ],
      alerte: null,
      releve: { quoi: "radio", cle: code },
    };
  }
  if (cat === "baignade") {
    const [, , , commune, insee, milieu, q, precis] = l as [string, number, number, string, string, string, number, number?];
    return {
      resume: `${QUALITE[q] ?? QUALITE[0]}, ${milieu === "mer" ? "eau de mer" : "eau douce"}`,
      lignes: [commune, "Dernier classement publié par le ministère de la Santé.", ...position(precis)],
      alerte: q === 1 ? "qualité insuffisante" : null,
      releve: { quoi: "baignade", cle: cleBaignade(insee, nom) },
    };
  }
  const [, , , commune, code, influence] = l as [string, number, number, string, string, string];
  return { resume: `Station officielle${INFLUENCE[influence] ? `, ${INFLUENCE[influence]}` : ""}`, lignes: [commune], alerte: null, station: code };
}

/** Tout ce qui est à moins de `km`, du plus proche au plus loin, et le premier point au-delà. */
export function autourDe(lieu: { lat: number; lon: number }, km: number, cases: Case[]): { points: PointAutour[]; auDela: { nom: string; cat: CatAutour; d: number } | null } {
  const points: PointAutour[] = [];
  let loin: { nom: string; cat: CatAutour; d: number } | null = null;
  const vus = new Set<string>();
  for (const c of cases)
    for (const cat of CATS_AUTOUR)
      for (const l of c[cat] ?? []) {
        const [nom, lon, lat] = l as [string, number, number];
        const d = distKm([lieu.lon, lieu.lat], [lon, lat]);
        if (d > km) {
          // au-delà du plus grand rayon, des cases manquent : un point plus proche pourrait exister
          if (d <= RAYON_MAX && (!loin || d < loin.d)) loin = { nom: nom || CAT[cat].un, cat, d };
          continue;
        }
        const id = `${cat}|${nom}|${lon}|${lat}`;
        if (vus.has(id)) continue;
        vus.add(id);
        points.push({ id, cat, nom: nom || maj(CAT[cat].un), lon, lat, d, cap: cap(lieu, { lon, lat }), ...decrire(cat, l) });
      }
  points.sort((a, b) => a.d - b.d);
  return { points, auDela: loin };
}

/** Le cercle du rayon, fermé, pour la carte. */
export function cercle(lieu: { lat: number; lon: number }, km: number, n = 96): [number, number][] {
  const dLat = km / 111.195;
  const dLon = dLat / Math.cos((lieu.lat * Math.PI) / 180);
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * (i % n)) / n;
    return [lieu.lon + dLon * Math.sin(a), lieu.lat + dLat * Math.cos(a)];
  });
}
