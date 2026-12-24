"use client";
// Panneau des pesticides dans l'air : comment lire un moulin, et ce que disent les mesures.
import { FAMILLES_AIR, LARGEUR, MOIS_LONGS, type PesticidesAir, contour, ng, pic, teintesMoulins } from "@/lib/moulins";
import type { Releve } from "@/lib/releves";

const nb = (n: number) => n.toLocaleString("fr-FR");

/** Une pale dessinée comme sur la carte. */
function pale(x: number, y: number, r: number): string {
  const w = ((2 * Math.PI) / 12) * LARGEUR;
  const pts = Array.from({ length: 13 }, (_, i) => {
    const s = i / 12;
    const [a, d] = [w * (s - 0.5), r * contour(s)];
    return `${(x + d * Math.sin(a)).toFixed(1)} ${(y - d * Math.cos(a)).toFixed(1)}`;
  });
  return `M${x} ${y}L${pts.join("L")}Z`;
}

export default function MoulinsPanneau({
  etat,
  data,
  onReleve,
  aPlat,
  setAPlat,
}: {
  etat: "ok" | "attente" | "absent" | "sans";
  data: PesticidesAir | null;
  onReleve: (r: Releve) => void;
  aPlat: boolean;
  setAPlat: (v: boolean) => void;
}) {
  if (etat !== "ok" || !data)
    return (
      <p className="pp-card pp-fade p-4 text-xs leading-relaxed text-white/65" role="status">
        {etat === "attente" ? "Chargement des mesures…" : etat === "sans" ? "Cet appareil ne sait pas dessiner cette carte." : "Les mesures de pesticides dans l'air ne sont pas disponibles pour le moment."}
      </p>
    );
  const t = teintesMoulins();
  const forts = data.lieux
    .flatMap((l) => {
      const p = pic(l);
      return p ? [{ l, p }] : [];
    })
    .sort((a, b) => b.p.total - a.p.total)
    .slice(0, 5);
  const [lieuxL, cherchesL, trouvesL, totalL] = data.lindane;
  return (
    <div className="space-y-3 pp-card pp-fade p-4" data-testid="moulins-panneau">
      <div className="pp-seg flex gap-1 p-1 text-xs" role="group" aria-label="Représentation">
        {[true, false].map((v) => (
          <button key={String(v)} onClick={() => setAPlat(!v)} data-active={aPlat !== v} aria-pressed={aPlat !== v} className="pp-seg-btn flex-1 rounded-lg px-1.5 py-1.5">
            {v ? "Moulins" : "À plat"}
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-white/70">
        Un lieu de mesure par moulin, un mois par pale : janvier en haut, puis dans le sens des aiguilles d&apos;une montre. Plus la pale est grande, plus l&apos;air
        contenait de pesticides. En zoomant, une pale par semaine.
      </p>
      <svg viewBox="0 0 260 74" className="w-full text-white/65" role="img" aria-label="Taille des pales pour 1, 10, 50 et 130 nanogrammes par mètre cube">
        {[1, 10, 50, 130].map((c, i) => (
          <g key={c} fill="currentColor">
            <path d={pale([22, 72, 134, 210][i], 58, 4.8 * Math.sqrt(c))} />
            <text x={[22, 72, 134, 210][i]} y="71" textAnchor="middle" fontSize="10">
              {c}
              {i === 3 ? " ng/m³" : ""}
            </text>
          </g>
        ))}
      </svg>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/75">
        {FAMILLES_AIR.map((f, i) => (
          <li key={f} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: t[i] }} aria-hidden="true" />
            <span className="first-letter:uppercase">{f}</span>
          </li>
        ))}
      </ul>
      <div>
        <p className="mb-1 pp-eyebrow">Les plus forts pics d&apos;un mois</p>
        <ol>
          {forts.map(({ l, p }) => (
            <li key={l.cle}>
              <button type="button" onClick={() => onReleve({ quoi: "pesticides-air", cle: l.cle })} className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left text-xs text-white/80 hover:bg-white/5">
                <span className="flex-1 truncate">{l.nom}</span>
                <span className="text-white/50">{MOIS_LONGS[p.mois]}</span>
                <span className="pp-num">{ng(p.total)}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      {totalL > 0 && (
        <p className="text-xs leading-relaxed text-white/70">
          Le lindane, insecticide interdit dans les champs depuis 1998, se mesure encore dans {lieuxL} des {cherchesL} lieux de métropole où on l&apos;a cherché, même peu de temps, et dans {Math.round((100 * trouvesL) / totalL)} %
          des prélèvements, à très faible dose.
        </p>
      )}
      <p className="text-[11px] leading-relaxed text-white/55">
        {data.lieux.length} lieux mesurés pendant au moins neuf mois de l&apos;année, {nb(data.prelevements)} prélèvements, le plus souvent d&apos;une semaine, de {data.annees[0]} à {data.annees[1]} : pas
        tous les mêmes années. Somme de {data.substances.length} substances cherchées presque partout ; le glyphosate, le soufre et le cuivre, cherchés à part, n&apos;y sont pas. Il
        n&apos;existe pas de seuil sanitaire réglementaire pour les pesticides dans l&apos;air. Source : {data.source}.
      </p>
    </div>
  );
}
