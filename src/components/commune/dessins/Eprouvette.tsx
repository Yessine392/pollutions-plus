// Éprouvette graduée : la pire analyse de l'année remplit le verre, la limite est un trait. Au-delà d'une fois et demie
// la limite, le verre est plein et déborde ; le nombre de fois est écrit dessus.
import { palierEau } from "@/lib/portrait";

const HAUT = 1.6; // le verre contient 1,6 fois la limite
const [Y0, Y1] = [186, 24];
const y = (r: number) => Y0 - (Math.min(HAUT, Math.max(0, r)) / HAUT) * (Y0 - Y1);

/** `depasse` : limite dépassée selon l'ARS, sans valeur publiée. Le verre est hachuré au-delà de la limite, sans hauteur à lire. */
export function Eprouvette({ ratio, dernier, depasse = false, id, mot = "limite", className = "", label }: { ratio: number | null; dernier?: number | null; depasse?: boolean; id: string; mot?: string; className?: string; label: string }) {
  const plein = ratio != null && ratio > HAUT;
  const n = plein ? 18 : y(ratio ?? 0);
  const c = ratio == null ? "transparent" : `var(--pp-palier-${palierEau(ratio)})`;
  const verre = "M15 14 V170 A20 20 0 0 0 55 170 V14";
  return (
    <svg viewBox="0 0 100 200" className={className} role="img" aria-label={label}>
      <defs>
        <clipPath id={`verre-${id}`}>
          <path d={`${verre}Z`} />
        </clipPath>
        <linearGradient id={`jour-${id}`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.22" />
          <stop offset="0.25" stopColor="#fff" stopOpacity="0.4" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.26" />
        </linearGradient>
        {depasse && (
          <pattern id={`hachures-${id}`} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width={3} height={7} fill="var(--pp-palier-3)" />
          </pattern>
        )}
      </defs>
      <ellipse cx={38} cy={192} rx={20} ry={3.5} fill="#000" opacity={0.14} />
      <path d={`${verre}Z`} fill="var(--color-white)" fillOpacity={0.05} />
      <g clipPath={`url(#verre-${id})`}>
        {depasse && <rect x={15} y={y(1.25)} width={40} height={200 - y(1.25)} fill={`url(#hachures-${id})`} opacity={0.75} />}
        {ratio != null && ratio > 0 && (
          <>
            <rect x={15} y={n} width={40} height={200 - n} fill={c} />
            <rect x={15} y={n} width={40} height={200 - n} fill={`url(#jour-${id})`} />
            <ellipse cx={35} cy={n} rx={20} ry={3.4} fill={c} />
            <ellipse cx={35} cy={n} rx={20} ry={3.4} fill="#fff" opacity={0.35} />
            {[
              [27, 0.25, 1.8],
              [42, 0.5, 1.3],
              [33, 0.72, 1.1],
            ].map(([x, t, r], i) => (
              <circle key={i} cx={x} cy={n + (188 - n) * t} r={r} fill="#fff" opacity={188 - n > 26 ? 0.45 : 0} />
            ))}
          </>
        )}
      </g>
      {plein && (
        <g fill={c}>
          <path d="M12 13 q-5 1 -4.6 10 V58 a2.6 2.6 0 0 0 5.2 0 V26 Z" />
          <path d="M58 13 q4.4 1 4 9 V40 a2.3 2.3 0 0 1 -4.6 0 V24 Z" />
          <circle cx={10} cy={74} r={2.7} />
        </g>
      )}
      <path d={verre} fill="none" stroke="var(--color-white)" strokeOpacity={0.55} strokeWidth={1.6} strokeLinecap="round" />
      <ellipse cx={35} cy={14} rx={22} ry={4} fill={plein ? c : "none"} stroke="var(--color-white)" strokeOpacity={0.55} strokeWidth={1.6} />
      {[0.25, 0.5, 0.75, 1.25].map((g) => (
        <line key={g} x1={47} x2={55} y1={y(g)} y2={y(g)} stroke="var(--color-white)" strokeOpacity={0.45} strokeWidth={1} />
      ))}
      <line x1={9} x2={64} y1={y(1)} y2={y(1)} stroke="var(--color-white)" strokeWidth={1.6} strokeDasharray="4 2.5" />
      <text x={67} y={y(1) + 3.6} fontSize={11} fill="var(--color-white)" fillOpacity={0.8}>
        {mot}
      </text>
      {dernier != null && ratio != null && ratio > 0 && dernier < ratio && dernier <= HAUT && (
        <path d={`M7 ${y(dernier) - 4.5} L15 ${y(dernier)} L7 ${y(dernier) + 4.5} Z`} fill="var(--color-white)">
          <title>Dernière analyse</title>
        </path>
      )}
      {plein && (
        <text x={35} y={128} textAnchor="middle" fontSize={13} fontWeight={700} fill="#fff">
          ×{ratio!.toLocaleString("fr-FR", { maximumFractionDigits: ratio! < 10 ? 1 : 0 })}
        </text>
      )}
    </svg>
  );
}
