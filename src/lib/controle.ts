// Eau du robinet : ce que le contrôle sanitaire (SISE-Eaux, par réseau) dit quand Hub'Eau (par lieu de prélèvement)
// n'a aucune valeur pour la commune. Sans ce rapprochement, une fiche annonçait « pas d'analyse » de pesticides à côté
// d'un dépassement constaté par l'ARS sur le même réseau.
import type { WaterKey } from "./pollutants";

const MOTIFS: Record<WaterKey, RegExp> = {
  pfas: /PFAS/,
  no3: /^NITRATES \(EN NO3\)/,
  pest: /PESTICIDE|CHLORIDAZONE|CHLOROTHALONIL|ATRAZIN|TERBUTHYLAZIN|TERBUM[ÉE]TON|SIMAZINE|FLUF[ÉE]NACET|M[ÉE]TOLACHLORE|ALACHLORE|M[ÉE]TAZACHLORE|DIM[ÉE]TH?ACHLORE|DIM[ÉE]TH[ÉE]NAMIDE|GLYPHOSATE|M[ÉE]TALD[ÉE]HYDE|DALAPON|BENTAZONE|FLUOPYRAM|PROSULFOCARBE|FOSETYL|CHLORTOLURON|DIMETHYLSULFAMIDE/,
};

/** Nombre de prélèvements où l'ARS a constaté un dépassement pour ce paramètre sur 12 mois, 0 si aucun. */
export function depassementsArs(k: WaterKey, params: readonly (readonly [string, number])[]): number {
  // un même prélèvement peut dépasser pour plusieurs substances : le plus grand nombre, pas la somme
  return Math.max(0, ...params.filter(([nom]) => MOTIFS[k].test(nom)).map(([, n]) => n));
}
