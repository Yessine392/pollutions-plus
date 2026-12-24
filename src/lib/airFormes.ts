// Les trois formes de la vue Air : vitrail pour l'ozone, mer de brume pour les particules, fleurs pour les pollens.
// Ici, ce qui se calcule sans navigateur : quand les montrer, et leurs couleurs.
import { AIR, encrePapier, hexRgb, paletteCvd, type AirKey } from "./pollutants.ts";

export type FormeAir = "vitrail" | "brume" | "fleurs";
type Rgb = [number, number, number];

/** Forme propre à un polluant ; le NO₂ garde ses feuilles de papier découpé. */
export function formeDe(k: AirKey): FormeAir | null {
  if (k === "ozone") return "vitrail";
  if (k === "pm2_5" || k === "pm10") return "brume";
  return AIR[k].pollen ? "fleurs" : null;
}

const degrade = (rampe: [number, string][], v: number): Rgb => {
  if (!(v > rampe[0][0])) return hexRgb(rampe[0][1]);
  for (let i = 1; i < rampe.length; i++) {
    const [b, c] = rampe[i];
    if (v > b) continue;
    const [a, d] = rampe[i - 1];
    const t = (v - a) / (b - a);
    const [x, y] = [hexRgb(d), hexRgb(c)];
    return x.map((u, q) => Math.round(u + (y[q] - u) * t)) as Rgb;
  }
  return hexRgb(rampe[rampe.length - 1][1]);
};

/** Verre teinté, en µg/m³ d'ozone : bleu pâle dans l'air pur, vert puis jaune au repère de l'OMS (100), rouge à l'alerte. */
const VERRE: [number, string][] = [[0, "#E3F1F3"], [30, "#A9DCEA"], [55, "#6CC3D6"], [75, "#57BFA6"], [92, "#A9CF5B"], [100, "#F0D23A"], [120, "#F59A1F"], [140, "#E4502A"], [180, "#B51E3C"], [240, "#5E1050"]];
const VERRE_CVD: [number, string][] = [[0, "#EAF2F8"], [30, "#B7D5EA"], [55, "#84B5DB"], [75, "#5C93C4"], [92, "#7E93A0"], [100, "#E8D25A"], [120, "#E2A53A"], [140, "#C1712A"], [180, "#873F1E"], [240, "#3E1A14"]];
/** Brume, en µg/m³ de PM2,5 : blanc cassé, ambre au repère de l'OMS (15), rouille puis lie-de-vin. */
const BRUME: [number, string][] = [[0, "#FBF6EA"], [5, "#F8EED6"], [10, "#F5E2B4"], [15, "#F1CF84"], [24, "#E39A45"], [34, "#B9472B"], [46, "#5C1A30"]];

export const NIVEAUX_VERRE = [0, 30, 55, 75, 100, 120, 140, 180, 240];
export const couleurVerre = (v: number) => degrade(paletteCvd() ? VERRE_CVD : VERRE, v);
/** Les PM10 pèsent environ trois fois plus lourd : leur brume se lit à l'échelle de leur propre repère. */
export const echelleBrume = (k: AirKey) => AIR.pm2_5.who / AIR[k].who;
export const NIVEAUX_BRUME = BRUME.map(([v]) => v);
/** Graduations de la légende dans l'unité du polluant, et rang du repère de l'OMS. */
export const bornesForme = (k: AirKey) => (k === "ozone" ? NIVEAUX_VERRE : NIVEAUX_BRUME.map((v) => Math.round(v / echelleBrume(k))));
export const couleurBrume = (k: AirKey, v: number) => degrade(BRUME, v * echelleBrume(k));

export const couleurForme = (k: AirKey, v: number): Rgb => (k === "ozone" ? couleurVerre(v) : couleurBrume(k, v));

/** Sol sous les formes : ardoise sous la brume, prairie sous les fleurs. Bas, haut (sommets), selon le thème. */
export const solDe = (f: FormeAir): [Rgb, Rgb] => {
  const c = encrePapier();
  if (f === "fleurs") return c ? [hexRgb("#66866A"), hexRgb("#DDE3D8")] : [hexRgb("#16241C"), hexRgb("#4A5A50")];
  return c ? [hexRgb("#5E7379"), hexRgb("#DDE2DF")] : [hexRgb("#141B21"), hexRgb("#59656C")];
};
