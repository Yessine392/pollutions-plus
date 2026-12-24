// Achats de pesticides (public/data/pesticides.json) : additionner des lignes sans compter deux fois un code postal.
// Une commune à plusieurs codes postaux a sa propre ligne (« 51130+51190 »), qui reprend les kilos de codes
// postaux souvent déjà présents seuls. Additionner toutes les lignes donne 13 % de trop en 2024.

/** Début d'une ligne : code postal (ou codes postaux joints par « + »), kg/km², kg. */
type Ligne = [string, number, number, ...unknown[]];

/** Kilos propres à chaque ligne, une fois retirés les codes postaux déjà comptés seuls. */
export function kilosPropres(rows: Ligne[]): Map<string, number> {
  const seuls = new Map<string, number>();
  for (const [cp, , kg] of rows) if (!cp.includes("+")) seuls.set(cp, kg);
  const out = new Map<string, number>(seuls);
  const vus = new Set<string>();
  for (const [cle, , kg] of rows) {
    if (!cle.includes("+")) continue;
    const cps = cle.split("+");
    const reste = cps.filter((c) => !seuls.has(c)).join("+");
    const deja = !reste || vus.has(reste);
    if (reste) vus.add(reste);
    out.set(cle, deja ? 0 : Math.max(0, kg - cps.reduce((s, c) => s + (seuls.get(c) ?? 0), 0)));
  }
  return out;
}
