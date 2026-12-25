// Carte des dix kilomètres autour d'une commune, en SVG : la teinte des communes est celle de leur eau du robinet,
// les billes sont les sites Seveso et industriels, les losanges les sols pollués. Dessin vectoriel : net à l'écran comme sur le papier.
import type { CarteDix, SiteProche } from "@/lib/commune-portrait";
import { RAYON_KM, U_KM } from "@/lib/portrait";

const R = RAYON_KM * U_KM;
const COULEUR: Record<SiteProche["sorte"], string> = {
  haut: "var(--pp-seveso-haut)",
  bas: "var(--pp-seveso-bas)",
  industrie: "rgb(var(--pp-industrie))",
  sol: "var(--pp-sol)",
};
const TAILLE = { haut: 6.2, bas: 5, industrie: 3.8, sol: 3 };
export const SORTES: { sorte: SiteProche["sorte"]; un: string; des: string }[] = [
  { sorte: "haut", un: "site Seveso seuil haut", des: "sites Seveso seuil haut" },
  { sorte: "bas", un: "site Seveso seuil bas", des: "sites Seveso seuil bas" },
  { sorte: "industrie", un: "industriel déclarant ses rejets", des: "industriels déclarant leurs rejets" },
  { sorte: "sol", un: "sol pollué, à 3 km", des: "sols pollués, à 3 km" },
];
const EAU: { v: string; t: string }[] = [
  { v: "0", t: "rien de détecté" },
  { v: "1", t: "sous la moitié de la limite" },
  { v: "2", t: "proche de la limite" },
  { v: "3", t: "au-dessus" },
];

export function CarteDixKm({ c, insee, nom, className = "" }: { c: CarteDix; insee: string; nom: string; className?: string }) {
  const ici = c.communes.find((x) => x.code === insee);
  return (
    <svg viewBox="-212 -212 424 424" className={className} role="img" aria-label={`Dix kilomètres autour de ${nom} : communes, rivières et sites à risque`}>
      <defs>
        <clipPath id="dix-disque">
          <circle r={R} />
        </clipPath>
        <radialGradient id="dix-reflet" cx="0.34" cy="0.28" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.85" />
          <stop offset="0.35" stopColor="#fff" stopOpacity="0.1" />
          <stop offset="1" stopColor="#000" stopOpacity="0.32" />
        </radialGradient>
      </defs>
      {/* l'épaisseur de la feuille */}
      <circle r={R} cx={3} cy={5} fill="#000" opacity={0.16} />
      <circle r={R} fill="var(--pp-palier-nul)" />
      <g clipPath="url(#dix-disque)">
        {c.communes.map((x) =>
          x.code === insee ? null : (
            <path
              key={x.code}
              d={x.d}
              fill={x.palier == null ? "var(--pp-palier-nul)" : `var(--pp-palier-${x.palier})`}
              fillOpacity={0.5}
              stroke="var(--pp-bg-2)"
              strokeWidth={1}
              strokeLinejoin="round"
            />
          ),
        )}
        {/* la commune, découpée et posée au-dessus de ses voisines */}
        {ici && (
          <>
            <path d={ici.d} transform="translate(4 7)" fill="#000" opacity={0.12} />
            <path d={ici.d} transform="translate(2 3.5)" fill="#000" opacity={0.16} />
            <path
              d={ici.d}
              fill={ici.palier == null ? "var(--pp-palier-nul)" : `var(--pp-palier-${ici.palier})`}
              stroke="var(--color-white)"
              strokeWidth={1.8}
              strokeLinejoin="round"
            />
          </>
        )}
        {c.rivieres.map((r, i) => (
          <path key={i} d={r.d} fill="none" stroke="var(--pp-fil)" strokeWidth={r.w} strokeOpacity={0.75} strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </g>
      {[3, 5].map((k) => (
        <g key={k}>
          <circle r={k * U_KM} fill="none" stroke="var(--color-white)" strokeOpacity={0.35} strokeWidth={0.8} strokeDasharray="1.5 4" />
          <text y={-k * U_KM - 3} textAnchor="middle" fontSize={8} fill="var(--color-white)" stroke="var(--pp-bg-2)" strokeWidth={2} paintOrder="stroke">
            {k} km
          </text>
        </g>
      ))}
      <circle r={R} fill="none" stroke="var(--color-white)" strokeOpacity={0.4} strokeWidth={1} />
      <text y={-R + 11} textAnchor="middle" fontSize={8} fill="var(--color-white)" stroke="var(--pp-bg-2)" strokeWidth={2} paintOrder="stroke">
        10 km
      </text>

      {c.noms.map((n) => (
        <text
          key={`${n.nom}-${n.n}`}
          x={n.x}
          y={n.y + 3}
          textAnchor="middle"
          fontSize={9}
          fill="var(--color-white)"
          stroke="var(--pp-bg-2)"
          strokeWidth={2.6}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {n.nom}
        </text>
      ))}
      {c.sites.map((s, i) => {
        const r = TAILLE[s.sorte];
        return (
          <g key={`${s.id}-${i}`} transform={`translate(${s.x} ${s.y})`}>
            <title>{`${s.nom}, à ${s.d.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km`}</title>
            {s.sorte === "sol" ? (
              <rect x={-r} y={-r} width={2 * r} height={2 * r} transform="rotate(45)" fill={COULEUR.sol} stroke="var(--pp-bg-2)" strokeWidth={0.8} />
            ) : (
              <>
                <ellipse cx={1.4} cy={r * 0.75} rx={r} ry={r * 0.5} fill="#000" opacity={0.25} />
                <circle r={r} fill={COULEUR[s.sorte]} />
                <circle r={r} fill="url(#dix-reflet)" />
              </>
            )}
          </g>
        );
      })}
      <text
        y={4}
        textAnchor="middle"
        fontSize={14}
        fontWeight={600}
        fill="var(--color-white)"
        stroke="var(--pp-bg-2)"
        strokeWidth={4}
        strokeLinejoin="round"
        paintOrder="stroke"
        style={{ fontFamily: "var(--font-serif), Georgia, serif" }}
      >
        {nom}
      </text>
      {c.numeros.map((s) => (
        <g key={s.n} transform={`translate(${s.x} ${s.y})`}>
          <circle r={7.6} fill={COULEUR[s.sorte]} stroke="var(--pp-bg-2)" strokeWidth={1.6} />
          <circle r={7.6} fill="url(#dix-reflet)" opacity={0.55} />
          <text y={3.3} textAnchor="middle" fontSize={9.5} fontWeight={700} fill={s.sorte === "bas" ? "#2a1a28" : "#fff"}>
            {s.n}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Ce que la carte montre : les sites numérotés, les comptes, la teinte des communes. */
export function LegendeDix({ c, serre = false }: { c: CarteDix; serre?: boolean }) {
  const t = serre ? "text-[8.5pt]" : "text-sm";
  return (
    <div className={`${t} leading-snug`}>
      {c.numeros.length > 0 && (
        <ol className={serre ? "space-y-[3px]" : "space-y-1.5"} data-testid="dix-numeros">
          {c.numeros.map((s) => (
            <li key={s.n} className="flex items-baseline gap-2 text-white/80">
              <span
                className="inline-flex h-[1.5em] w-[1.5em] shrink-0 items-center justify-center self-start rounded-full text-[0.8em] font-bold"
                style={{ background: COULEUR[s.sorte], color: s.sorte === "bas" ? "#2a1a28" : "#fff" }}
              >
                {s.n}
              </span>
              <span className="min-w-0 flex-1 truncate" title={s.nom}>
                {s.nom}
              </span>
              <span className="shrink-0 text-white/55">{s.d.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km</span>
            </li>
          ))}
        </ol>
      )}
      <ul className={`${serre ? "mt-2.5 space-y-[3px]" : "mt-4 space-y-1.5"} text-white/70`} data-testid="dix-comptes">
        {SORTES.map(({ sorte, un, des }) => (
          <li key={sorte} className="flex items-baseline gap-2">
            <span
              aria-hidden="true"
              className={`h-[0.65em] w-[0.65em] shrink-0 ${sorte === "sol" ? "rotate-45" : "rounded-full"}`}
              style={{ background: COULEUR[sorte], marginInline: "0.42em" }}
            />
            <span>
              <strong className="font-semibold text-white">{c.compte[sorte] || "aucun"}</strong> {c.compte[sorte] > 1 ? des : un}
            </span>
          </li>
        ))}
      </ul>
      <p className={`${serre ? "mt-2.5" : "mt-4"} text-white/55`}>Teinte des communes : leur eau du robinet, pire analyse sur 12 mois.</p>
      <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-white/70">
        {[...EAU, { v: "nul", t: "pas mesurée ici" }].map((e) => (
          <li key={e.v} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-[0.8em] w-[0.8em] rounded-[2px] ring-1 ring-white/15" style={{ background: `var(--pp-palier-${e.v})` }} />
            {e.t}
          </li>
        ))}
      </ul>
    </div>
  );
}
