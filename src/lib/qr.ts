// Code QR en un seul chemin SVG (un module vaut une unité), avec sa marge blanche réglementaire de quatre modules.
import qrcode from "qrcode-generator";

export function qrChemin(texte: string): { d: string; taille: number } {
  const q = qrcode(0, "M");
  q.addData(texte);
  q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!q.isDark(y, x)) continue;
      let l = 1;
      while (x + l < n && q.isDark(y, x + l)) l++;
      d += `M${x + 4},${y + 4}h${l}v1h-${l}z`;
      x += l;
    }
  return { d, taille: n + 8 };
}
