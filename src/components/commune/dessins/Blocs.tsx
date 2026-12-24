// Blocs de terre : les hectares de nature consommés chaque année, empilés en cubes sur une dalle d'herbe.
import { tailleBloc } from "@/lib/portrait";

const PAS = 46;
const A = 13; // demi-largeur d'un cube
const B = 6.5; // demi-profondeur
const HB = 13; // hauteur d'un bloc entier
const MAX = 8;

export type Annee = { an: number; ha: number };

const face = (pts: [number, number][]) => `M${pts.map((p) => p.map((v) => v.toFixed(1)).join(",")).join("L")}Z`;

function Cube({ x, bas, h, c, dessus }: { x: number; bas: number; h: number; c: string; dessus: boolean }) {
  const t = bas - h;
  return (
    <g strokeLinejoin="round" stroke="var(--pp-bg-2)" strokeWidth={0.7}>
      <path d={face([[x - A, bas], [x, bas + B], [x, t + B], [x - A, t]])} fill={`color-mix(in srgb, ${c} 82%, #000)`} />
      <path d={face([[x, bas + B], [x + A, bas], [x + A, t], [x, t + B]])} fill={`color-mix(in srgb, ${c} 62%, #000)`} />
      {dessus && <path d={face([[x - A, t], [x, t + B], [x + A, t], [x, t - B]])} fill={`color-mix(in srgb, ${c} 88%, #fff)`} />}
    </g>
  );
}

/** `couleur` par année ; `plafond` : hectares par an à ne pas dépasser, tracé en pointillés à partir de `depuis`. */
export function Blocs({ v, couleur, plafond, depuis, label, texte, className = "" }: { v: Annee[]; couleur: (a: Annee) => string; plafond?: number | null; depuis?: number; label: string; texte?: string; className?: string }) {
  const haut = Math.max(...v.map((a) => a.ha), 0.01);
  const u = tailleBloc(haut, MAX);
  const H = Math.max(3, Math.min(MAX, Math.ceil(haut / u))) * HB;
  const sol = H + B + 20;
  const i0 = depuis != null ? v.findIndex((a) => a.an >= depuis) : -1;
  const W = v.length * PAS;
  return (
    <svg viewBox={`0 0 ${W} ${sol + B + 27}`} className={className} role="img" aria-label={label}>
      {v.map((a, i) => {
        const x = PAS * (i + 0.5);
        const n = a.ha / u;
        const entiers = Math.floor(n + 1e-6);
        const reste = n - entiers;
        const c = couleur(a);
        return (
          <g key={a.an}>
            <title>{`${a.an} : ${a.ha.toLocaleString("fr-FR", { maximumFractionDigits: a.ha < 1 ? 2 : 1 })} ha`}</title>
            <path d={face([[x - A - 5, sol], [x, sol + B + 2.5], [x + A + 5, sol], [x, sol - B - 2.5]])} fill="#7f9f52" fillOpacity={0.55} />
            {Array.from({ length: entiers }, (_, j) => (
              <Cube key={j} x={x} bas={sol - j * HB} h={HB} c={c} dessus={j === entiers - 1 && reste * HB < 0.8} />
            ))}
            {reste * HB >= 0.8 && <Cube x={x} bas={sol - entiers * HB} h={reste * HB} c={c} dessus />}
            <text x={x} y={sol + B + 21} fontSize={16} textAnchor="middle" fill="var(--color-white)" fillOpacity={0.65}>
              {String(a.an).slice(2)}
            </text>
          </g>
        );
      })}
      {plafond != null && plafond > 0 && i0 >= 0 && plafond / u <= MAX && (
        <>
          <line x1={i0 * PAS + 2} x2={W} y1={sol - (plafond / u) * HB} y2={sol - (plafond / u) * HB} stroke="var(--color-white)" strokeWidth={1.3} strokeDasharray="4 3" />
          {texte && (
            <text x={W} y={13} fontSize={16} textAnchor="end" fill="var(--color-white)" fillOpacity={0.75}>
              {texte}
            </text>
          )}
        </>
      )}
    </svg>
  );
}
/** Surface d'un bloc pour ces années, en hectares. */
export const surfaceBloc = (v: Annee[]) => tailleBloc(Math.max(...v.map((a) => a.ha), 0.01), MAX);
