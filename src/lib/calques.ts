// Couches superposées : en plus de la vue principale, d'autres pollutions affichées sur la même carte.
// Les nappes et les cours d'eau partagent la même source sur la carte : un seul des deux à la fois.
import { AIR, INDUS, RIVER, WATER, airKeys, riverKeys, type AirKey, type IndusKey, type RiverKey, type WaterKey } from "./pollutants";
import { TERR, terrKeys, type TerrKey } from "./territoire";

export type Calque = "air" | "eau" | "rivieres" | "nappes" | "industrie" | "territoire";
export const CALQUES: Calque[] = ["air", "eau", "rivieres", "nappes", "industrie", "territoire"];

export const CALQUE_NOM: Record<Calque, string> = {
  air: "Air",
  eau: "Robinet",
  rivieres: "Rivières",
  nappes: "Nappes",
  industrie: "Industrie",
  territoire: "Territoire",
};

/** Ce que la couche montre une fois posée sur une autre vue (rendu allégé, pour rester lisible). */
export const CALQUE_RENDU: Record<Calque, string> = {
  air: "champ de couleur, plus transparent",
  eau: "points par commune",
  rivieres: "points par station",
  nappes: "points par station",
  industrie: "sites, taille selon les rejets",
  territoire: "aplats par commune, sous les points",
};

/** Mode de carte qui dessine la couche (les nappes sont dessinées par la vue rivières). */
export const calqueMode = (c: Calque) => (c === "nappes" ? "rivieres" : c);

export type CalqueKeys = { airKey: AirKey; waterKey: WaterKey; rivKey: RiverKey; indusKey: IndusKey; terrKey: TerrKey };

/** Polluants proposés pour une couche, avec leur nom court. */
export function calqueOptions(c: Calque): [string, string][] {
  switch (c) {
    case "air":
      return [...airKeys(false), ...airKeys(true)].map((k) => [k, AIR[k].short]);
    case "eau":
      return (Object.keys(WATER) as WaterKey[]).map((k) => [k, WATER[k].short]);
    case "rivieres":
      return riverKeys("riv").map((k) => [k, RIVER[k].short]);
    case "nappes":
      return riverKeys("nap").map((k) => [k, RIVER[k].short]);
    case "industrie":
      return (Object.keys(INDUS) as IndusKey[]).map((k) => [k, INDUS[k].short]);
    case "territoire":
      return terrKeys.map((k) => [k, TERR[k].short]);
  }
}

export function calqueKey(c: Calque, k: CalqueKeys): string {
  return c === "air" ? k.airKey : c === "eau" ? k.waterKey : c === "rivieres" || c === "nappes" ? k.rivKey : c === "industrie" ? k.indusKey : k.terrKey;
}

/** Couches actives, sans la vue principale ni ce qui partage sa source. */
export function calquesActifs(sel: Calque[], principale: Calque): Calque[] {
  const eaux = principale === "rivieres" || principale === "nappes";
  return sel.filter((c) => c !== principale && !(eaux && (c === "rivieres" || c === "nappes")));
}

/** Ajoute ou retire une couche ; cours d'eau et nappes s'excluent. */
export function basculer(sel: Calque[], c: Calque): Calque[] {
  if (sel.includes(c)) return sel.filter((x) => x !== c);
  const sans = c === "rivieres" ? sel.filter((x) => x !== "nappes") : c === "nappes" ? sel.filter((x) => x !== "rivieres") : sel;
  return [...sans, c];
}

/** Adresse : c=eau:pfas,industrie:nox */
export function calquesToParam(sel: Calque[], k: CalqueKeys): string {
  return sel.map((c) => `${c}:${calqueKey(c, k)}`).join(",");
}

export function calquesFromParam(v: string | null): [Calque, string | null][] {
  if (!v) return [];
  const out: [Calque, string | null][] = [];
  for (const part of v.split(",")) {
    const [c, k] = part.split(":");
    if ((CALQUES as string[]).includes(c) && !out.some(([x]) => x === c)) out.push([c as Calque, k || null]);
  }
  // cours d'eau et nappes partagent la carte : on garde le premier
  const eaux = out.filter(([c]) => c === "rivieres" || c === "nappes");
  return eaux.length > 1 ? out.filter(([c]) => c !== eaux[1][0]) : out;
}

/** Le polluant lu dans l'adresse vaut-il pour cette couche ? */
export function cleValide(c: Calque, k: string | null): boolean {
  return !!k && calqueOptions(c).some(([x]) => x === k);
}
