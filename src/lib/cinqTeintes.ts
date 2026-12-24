// Teintes, mots et bulles des « cinq formes » : tôle rouillée (anciens sites industriels), carton percé (extinction des
// lumières), étoffe (pesticides achetés et retrouvés au robinet), buvard (sols pollués) et briques (plastique).
// Les mêmes teintes que dans scripts/rendus. Le dessin : briqueTrouEncre.ts, matieres.ts et tissuLayer.ts.
import type { PlastCat } from "./plastique.ts";

/** Le carton, en clair puis en foncé : mêmes teintes que scripts/rendus/carton.py */
export const CARTON = { papier: "#F3EBDA", sombre: "#141A2B" };
/** Teinte moyenne de chaque motif, pour la légende */
export const ROUILLES = { papier: ["#B9C4CC", "#DE9148", "#C4672D", "#9B4722", "#6B341F", "#43241B"], sombre: ["#465369", "#F2A24E", "#DE7430", "#B84F22", "#83351C", "#4E2117"] };

/** Fils de l'étoffe, du plus fin au plus gros : la chaîne pour les achats, la trame pour le robinet */
export const FILS = {
  papier: { chaine: ["#EFE3D2", "#E9BFA8", "#D8707C", "#A82461", "#5E0F43"], trame: ["#EDE8DA", "#B4D3CE", "#4E9FA8", "#17637F", "#0B2E4F"] },
  sombre: { chaine: ["#3A2A36", "#7A3A55", "#C04A76", "#F0609A", "#FFC2D6"], trame: ["#26363E", "#2C6673", "#2FA0AE", "#55D3DC", "#D2FAF6"] },
};
/** Ce que la commune a fait de ses rues, dans l'ordre de `pratiques` (lumiere.json) : éteintes, inchangées, rallumées */
export const LUEURS = {
  allumee: { papier: "#F0A30F", sombre: "#FFC46B", mot: "allumé" },
  eteinte: { papier: "#2F6BD8", sombre: "#76B0FF", mot: "éteint la nuit" },
  rallumee: { papier: "#DB2B39", sombre: "#FF5454", mot: "rallumé" },
};
export const lueur = (pratique: number): keyof typeof LUEURS => (pratique === 0 ? "eteinte" : pratique === 2 ? "rallumee" : "allumee");

/** Une encre par famille de polluants, du centre de la tache vers son bord (scripts/rendus/buvard.py) */
export const ENCRES: { famille: string; mot: string; papier: string; sombre: string }[] = [
  { famille: "Métaux", mot: "métaux", papier: "#DB4F27", sombre: "#FF6A3D" },
  { famille: "BTEX / benzène", mot: "benzène", papier: "#F2A81C", sombre: "#FFBE3B" },
  { famille: "Pesticides", mot: "pesticides", papier: "#8BB02A", sombre: "#A6D13A" },
  { famille: "Solvants chlorés", mot: "solvants", papier: "#D8357A", sombre: "#FF5A9C" },
  { famille: "PCB", mot: "PCB", papier: "#159C98", sombre: "#26C6BE" },
  { famille: "Cyanures", mot: "cyanures", papier: "#2A62DA", sombre: "#5B93FF" },
  { famille: "Hydrocarbures", mot: "hydro\u00adcarbures", papier: "#2A2358", sombre: "#8E7BE8" },
];
/** Briques du plastique : une par site, une par accident (scripts/rendus/briques.py) */
export const BRIQUES: Record<PlastCat | "accident", { papier: string; sombre: string; mot: string }> = {
  dechets: { papier: "#22A04B", sombre: "#2FB45C", mot: "tri de déchets" },
  stockage: { papier: "#1769C8", sombre: "#2F86EE", mot: "stockage" },
  transformation: { papier: "#FFC400", sombre: "#FFC933", mot: "transfor\u00admation" },
  production: { papier: "#E2231A", sombre: "#F5402F", mot: "production" },
  accident: { papier: "#23211F", sombre: "#FFF3DC", mot: "un accident" },
};
/** Ordre dans la pile, de bas en haut */
export const ORDRE_BRIQUES: PlastCat[] = ["dechets", "stockage", "transformation", "production"];

const nb = (v: number) => v.toLocaleString("fr-FR");
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const puce = (c: string) => `<span style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;background:${c}"></span>`;
const petit = (t: string) => `<div style="opacity:.72;font-size:11px;margin-top:3px">${t}</div>`;
const APPROCHER = petit("Cliquer : approcher, le groupe se sépare");
const SATELLITE = petit("Cliquer : vue satellite, avant et après");
/** Bulle d'une goutte d'encre, la même de loin et de près. `parts` : sites qui citent chaque famille, dans l'ordre d'ENCRES. */
export function bulleGoutte(o: { sites: number; parts: number[]; titre: string; lieu?: string; theme: "papier" | "sombre"; separable: boolean }): string {
  const cites = ENCRES.map((e, k) => ({ e, n: o.parts[k] })).filter((x) => x.n);
  return (
    `<div style="font-weight:600">${esc(o.titre)}</div>` +
    (o.lieu ? `<div style="opacity:.8;font-size:12px">${esc(o.lieu)}</div>` : "") +
    (cites.length
      ? `<div style="margin-top:4px;font-size:12px">${cites.map(({ e, n }) => `<div>${puce(e[o.theme])}${e.famille}${o.sites > 1 ? ` : <b>${nb(n)}</b> site${n > 1 ? "s" : ""}` : ""}</div>`).join("")}</div>`
      : `<div style="margin-top:4px;font-size:12px">Aucun polluant nommé dans la fiche</div>`) +
    (o.separable ? APPROCHER : SATELLITE)
  );
}
/** Bulle d'une pile de briques vue de loin. */
export function bullePile(o: { parts: number[]; accidents: number; commune: string; theme: "papier" | "sombre" }): string {
  const n = o.parts.reduce((s, v) => s + v, 0);
  return (
    `<div style="font-weight:600">${nb(n)} site${n > 1 ? "s" : ""} du plastique</div><div style="opacity:.8;font-size:12px">${n > 1 ? "autour de" : "à"} ${esc(o.commune)}, sur 64 km²</div>` +
    `<div style="margin-top:4px;font-size:12px">${ORDRE_BRIQUES.map((c, k) => (o.parts[k] ? `<div>${puce(BRIQUES[c][o.theme])}${BRIQUES[c].mot.replace("\u00ad", "")} : <b>${nb(o.parts[k])}</b></div>` : "")).join("")}` +
    `${o.accidents ? `<div>${puce(BRIQUES.accident[o.theme])}accidents : <b>${nb(o.accidents)}</b></div>` : ""}</div>` +
    (n > 1 ? APPROCHER : SATELLITE)
  );
}
