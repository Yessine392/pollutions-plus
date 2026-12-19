// Comparer une prévision horaire aux valeurs guides de l'OMS (2021) sans se tromper de durée.
// Les valeurs guides portent sur une moyenne : 24 h pour les particules et le NO₂, 8 h glissantes
// pour l'ozone. Une valeur horaire, mesurée ou modélisée, ne se compare donc pas directement au guide :
// un pic d'une heure à 30 µg/m³ de PM2,5 ne dépasse pas, à lui seul, le repère de 15 µg/m³ sur 24 h.
import type { AirKey } from "./pollutants.ts";

/** Durée de moyenne de la valeur guide OMS, en heures. Pollens : repère quotidien Atmo, traité sur 24 h. */
export function dureeGuide(k: AirKey): number {
  return k === "ozone" ? 8 : 24;
}

/**
 * Exposition à comparer au guide sur les 24 prochaines heures, à partir d'une série horaire :
 * moyenne des 24 heures pour une valeur guide sur 24 h, plus forte moyenne glissante sur 8 h pour l'ozone.
 * Les heures manquantes (null, NaN) sont ignorées ; il faut au moins les trois quarts de la fenêtre
 * (règle de complétude des moyennes réglementaires), sinon le résultat est null.
 */
export function expositionGuide(series: readonly (number | null | undefined)[], debut: number, k: AirKey, horizon = 24): number | null {
  const d = dureeGuide(k);
  const fin = Math.min(series.length, debut + Math.max(horizon, d));
  const moyenne = (a: number, b: number) => {
    let s = 0;
    let n = 0;
    for (let i = a; i < b; i++) {
      const v = series[i];
      if (v != null && Number.isFinite(v)) {
        s += v;
        n++;
      }
    }
    return n >= Math.ceil(d * 0.75) ? s / n : null;
  };
  if (d >= horizon) return moyenne(debut, fin);
  let best: number | null = null;
  for (let a = debut; a + d <= fin; a++) {
    const m = moyenne(a, a + d);
    if (m != null && (best == null || m > best)) best = m;
  }
  return best;
}

/** Libellé court de la durée du guide : « moyenne 24 h » ou « moyenne 8 h ». */
export const libelleDureeGuide = (k: AirKey) => `moyenne ${dureeGuide(k)} h`;
