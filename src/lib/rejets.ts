/** Milieu d'un rejet déclaré au registre IREP. « eau » : versé directement dans la rivière ou la mer ;
 *  « station » : envoyé à une station d'épuration, qui le traite avant la rivière. */
export type MilieuRejet = "air" | "eau" | "station" | "sol";
export type Rejet = [milieu: string, polluant: string, kg: number];

const ICONES: Record<MilieuRejet, string> = { air: "🌫", eau: "💧", station: "🚰", sol: "⛰" };
export const iconeRejet = (m: string) => ICONES[m as MilieuRejet] ?? ICONES.sol;
export const nomMilieu = (m: string) => (m === "station" ? "vers une station d'épuration" : m);

/** Contour des sites dont l'essentiel part à une station d'épuration (carte et légende), fond clair ou foncé. */
export const encreStation = (papier: boolean) => (papier ? "#0a6fa8" : "#7dd3fc");

/** Précision ajoutée à un rejet quand son milieu est l'eau : « (station d'épuration) » ou « (direct dans l'eau) ». */
export const precisionEau = (m: string) => (m === "station" ? " (station d'épuration)" : m === "eau" ? " (direct dans l'eau)" : "");

/** Part d'un total (métaux, PFAS) envoyée à une station d'épuration, en kg. Les autres totaux ne concernent que l'air. */
export function versStation(columns: string[], row: readonly unknown[], cle: string): number {
  const i = columns.indexOf(`${cle}_station`);
  return i < 0 ? 0 : Number(row[i]) || 0;
}
