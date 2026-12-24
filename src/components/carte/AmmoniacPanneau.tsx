"use client";
// Panneau de l'ammoniac : comment lire la bâche (hauteur et couleur), les départements en tête, les limites de l'estimation.
import { type Ammoniac, DENSITES, PARTS, css, densDep, parKm2, partBat, pct, teinteAmmoniac } from "@/lib/ammoniac";

/** Un carreau de bâche vu de face, plus ou moins gonflé. */
function Coussin({ dens, part, plat }: { dens: number; part: number; plat: boolean }) {
  const h = plat ? 0 : dens * 7;
  const c = css(teinteAmmoniac(dens, part));
  return (
    <svg viewBox="0 0 44 40" className="h-10 w-11" aria-hidden="true">
      <path d="M2 30 L42 30 L42 34 L2 34Z" fill={c} style={{ filter: "brightness(.55)" }} />
      <path d={`M2 24 Q22 ${24 - h * 2} 42 24 L42 30 L2 30Z`} fill={c} />
      {!plat && <path d={`M9 ${23 - h * 0.45} Q15 ${22 - h * 1.05} 23 ${22 - h * 0.98}`} fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.6" strokeLinecap="round" />}
    </svg>
  );
}

export default function AmmoniacPanneau({ etat, d, plat, onPlat }: { etat: "ok" | "attente" | "absent" | "sans"; d: Ammoniac | null; plat: boolean; onPlat: (v: boolean) => void }) {
  if (etat !== "ok" || !d)
    return (
      <p className="pp-card pp-fade p-4 text-xs leading-relaxed text-white/65" role="status">
        {etat === "attente" ? "Chargement de l'ammoniac…" : etat === "sans" ? "Cet appareil ne sait pas dessiner cette carte." : "La carte de l'ammoniac n'est pas disponible pour le moment."}
      </p>
    );
  const tete = d.departements.slice(0, 8);
  const max = densDep(tete[0]);
  return (
    <div className="space-y-3 pp-card pp-fade p-4" data-testid="ammoniac-panneau">
      <div className="flex gap-1.5" role="group" aria-label="Forme de la carte">
        {([[false, "En volume"], [true, "À plat"]] as const).map(([v, mot]) => (
          <button
            key={mot}
            onClick={() => onPlat(v)}
            aria-pressed={plat === v}
            className={`flex-1 rounded-full px-2 py-1.5 text-xs ring-1 transition ${plat === v ? "bg-white/15 text-white ring-white/30" : "bg-white/5 text-white/65 ring-white/10"}`}
          >
            {mot}
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-white/70">
        L&apos;ammoniac est un gaz qui s&apos;échappe des déjections et des engrais. Dans l&apos;air, il aide à former des particules fines.{" "}
        {plat ? "Plus un carreau est vif, plus il s'en échappe." : "Ici, il gonfle une bâche cousue en carreaux : plus elle monte, plus il s'en échappe."}
      </p>
      <table className="w-full text-center text-[11px] text-white/65">
        <caption className="sr-only">Lecture de la carte : quantité en lignes, part des bâtiments d&apos;élevage en colonnes</caption>
        <tbody>
          {[...DENSITES].reverse().map((dens) => (
            <tr key={dens}>
              <th scope="row" className="pp-num pr-2 text-right font-normal">
                {parKm2(dens)} t/km²
              </th>
              {PARTS.map((p) => (
                <td key={p}>
                  <span className="inline-block align-middle">
                    <Coussin dens={dens} part={p} plat={plat} />
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            <td className="w-1/4 pt-1 leading-tight">surtout des champs</td>
            <td className="w-1/4 pt-1 leading-tight">{pct(PARTS[1])} des bâtiments</td>
            <td className="w-1/4 pt-1 leading-tight">moitié des bâtiments</td>
          </tr>
        </tfoot>
      </table>
      <div>
        <p className="mb-1.5 pp-eyebrow">Départements les plus chargés, en t/km²</p>
        <ul className="space-y-1.5">
          {tete.map((x) => (
            <li key={x.code} className="text-xs text-white/75">
              <span className="flex justify-between">
                <span>{x.nom}</span>
                <span className="pp-num">{parKm2(densDep(x))}</span>
              </span>
              <span className="mt-0.5 flex h-1.5 overflow-hidden rounded-full" style={{ width: `${(100 * densDep(x)) / max}%` }} title={`${pct(partBat(x))} des bâtiments d'élevage`}>
                <span style={{ width: `${partBat(x) * 100}%`, background: css(teinteAmmoniac(3.5, 0.5)) }} />
                <span className="flex-1" style={{ background: css(teinteAmmoniac(3.5, 0.08)) }} />
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 flex gap-3 text-[11px] text-white/55">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: css(teinteAmmoniac(3.5, 0.5)) }} /> bâtiments et fosses
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: css(teinteAmmoniac(3.5, 0.08)) }} /> champs
          </span>
        </p>
      </div>
      <p className="text-[11px] leading-relaxed text-white/55">
        « Champs » : engrais, épandage des fumiers et lisiers, pâture ; l&apos;élevage y a donc aussi sa part. Ce sont des estimations tirées des cheptels et des
        engrais, pas des mesures : l&apos;incertitude est d&apos;environ 41 % sur le total du pays, et plus forte sur un seul carreau. Le registre de la vue Industrie, où ne
        déclarent que les plus grands élevages de porcs et de volailles, n&apos;en compte qu&apos;environ 2 %. Source : EMEP/CEIP, d&apos;après l&apos;inventaire
        officiel de la France, {d.annee}, CC BY 4.0.
      </p>
    </div>
  );
}
