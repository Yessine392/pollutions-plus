/** Plus petit nombre de sites qui cumulent la moitié des rejets, avec leurs parts. */
export function moitie(valeurs: number[]) {
  const v = valeurs.filter((a) => a > 0).sort((a, b) => b - a);
  const total = v.reduce((s, a) => s + a, 0);
  const parts: number[] = [];
  let cumul = 0;
  for (const a of v) {
    if (cumul >= total / 2) break;
    cumul += a;
    parts.push(a / total);
  }
  return { n: v.length, parts, part: total ? cumul / total : 0 };
}
