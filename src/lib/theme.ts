// Thème clair (papier) ou foncé (sombre), choisi par le visiteur et gardé d'une visite à l'autre.
//
// Le choix vaut pour tout le site. Quelques pages restent foncées quoi qu'il arrive : leurs cartes plein
// écran (récits, sauf celui des maisons, visite guidée) et les cartes intégrées sur d'autres sites sont dessinées pour le noir.

import { FOND_DEFAUT, ecrireFond, lireFond, themeDuFond, type FondId, type FondState } from "./fonds.ts";

export type Theme = "papier" | "sombre";
export const THEME_KEY = "pp-theme";
export const THEME_DEFAUT: Theme = "papier";
/** Couleur de la barre du navigateur, accordée à --pp-bg */
export const THEME_BARRE: Record<Theme, string> = { papier: "#ece8df", sombre: "#070a12" };

const TOUJOURS_SOMBRES = "^/(recits/(?!niveau-de-vie$).+|visualisations/visite|integrer/(carte|commune)(/.*)?)$";

export const themeDePage = (chemin: string, choix: Theme): Theme => (new RegExp(TOUJOURS_SOMBRES).test(chemin) ? "sombre" : choix);

export function lireTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === "papier" || t === "sombre") return t;
  } catch {
    return THEME_DEFAUT;
  }
  // avant le bouton, le thème se déduisait du seul fond de carte : on respecte ce choix-là
  return themeDuFond(lireFond().fond) ?? THEME_DEFAUT;
}

/** Le fond qui va avec un thème : papier ↔ sombre, plan de jour ↔ plan de nuit ; satellite et autres restent. */
export function fondPourTheme(id: FondId, t: Theme): FondId {
  if ((themeDuFond(id) ?? t) === t) return id;
  if (t === "sombre") return "sombre";
  return id === "plan-nuit" ? "plan" : "papier";
}

/** Fond enregistré, accordé au thème. */
export function lireFondAccorde(): FondState {
  if (typeof window === "undefined") return FOND_DEFAUT;
  const f = lireFond();
  return { ...f, fond: fondPourTheme(f.fond, lireTheme()) };
}

const abonnes = new Set<() => void>();
export function suivreTheme(cb: () => void) {
  abonnes.add(cb);
  // l'autre onglet a changé de thème
  const autre = (e: StorageEvent) => e.key === THEME_KEY && cb();
  window.addEventListener("storage", autre);
  return () => {
    abonnes.delete(cb);
    window.removeEventListener("storage", autre);
  };
}

export function choisirTheme(t: Theme) {
  const f = lireFond();
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* navigation privée */
  }
  ecrireFond({ ...f, fond: fondPourTheme(f.fond, t) });
  abonnes.forEach((cb) => cb());
}

/**
 * Couleur de donnée utilisée comme encre d'un texte : même teinte, mais assez foncée sur papier et assez claire
 * sur le noir pour rester lisible (bornes --pp-l-min et --pp-l-max, posées avec le thème). Un navigateur
 * sans couleurs relatives ignore la règle et garde la couleur du texte autour.
 */
export const encre = (c: string) => `oklch(from ${c} clamp(var(--pp-l-min), l, var(--pp-l-max)) min(c, var(--pp-c-max)) h)`;

/** Pose le thème sur <html>, d'où descendent toutes les couleurs. */
export function poserTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_BARRE[t]);
}

/** Exécuté dans <head> avant le premier affichage : pas d'éclair blanc en foncé, ni noir en clair. */
export const SCRIPT_THEME = `(function(){var t="${THEME_DEFAUT}";try{var c=localStorage.getItem("${THEME_KEY}");if(c==="papier"||c==="sombre")t=c;else{var f=JSON.parse(localStorage.getItem("pp-fond-2")||"{}").fond;if(f==="sombre"||f==="plan-nuit"||f==="nuit")t="sombre"}}catch(e){}if(new RegExp(${JSON.stringify(TOUJOURS_SOMBRES)}).test(location.pathname))t="sombre";document.documentElement.dataset.theme=t})()`;
