import { type Aspect, faces, MAISON } from "@/lib/maison";

/** Une maison de la carte, en SVG. `teintes` suit le fond, clair ou foncé. */
export function Maison({ aspect, clair, className, sol = true }: { aspect: Aspect; clair: boolean; className?: string; sol?: boolean }) {
  return (
    <svg viewBox={aspect.usine ? "-1.05 -2.15 2.3 3.1" : "-1.05 -1.2 2.3 2.15"} className={className} aria-hidden="true">
      {faces(aspect, MAISON[clair ? "clair" : "sombre"], sol).map((f, i) => (
        <polygon key={i} points={f.p.map(([x, y]) => `${x.toFixed(3)},${(-y).toFixed(3)}`).join(" ")} fill={f.c} />
      ))}
    </svg>
  );
}

/** Légende des maisons : le toit, le sol, la cheminée. */
export default function LegendeMaisons({ clair, bornes, className = "" }: { clair: boolean; bornes?: number[]; className?: string }) {
  return (
    <div className={`w-[292px] max-w-full ${className}`}>
      <div className="grid grid-cols-5 gap-1">
        {[0, 1, 2, 3, 4].map((toit) => (
          <Maison key={toit} aspect={{ toit, air: false, usine: false }} clair={clair} className="mx-auto h-8 w-full" />
        ))}
      </div>
      <p className="mt-0.5 flex justify-between gap-3 text-[11px] leading-tight text-white/70">
        <span>modestes{bornes && `, moins de ${bornes[0].toLocaleString("fr-FR")} €`}</span>
        <span className="text-right">aisés{bornes && `, plus de ${bornes[3].toLocaleString("fr-FR")} €`}</span>
      </p>
      <div className="mt-1.5 grid gap-x-2 gap-y-1 xl:grid-cols-2 text-[11px] leading-tight text-white/70">
        <span className="flex items-center gap-1.5">
          <Maison aspect={{ toit: 2, air: true, usine: false }} clair={clair} className="h-8 w-9 shrink-0" />
          sol gris : NO₂ au-dessus du repère
        </span>
        <span className="flex items-center gap-1.5">
          <Maison aspect={{ toit: 2, air: false, usine: true }} clair={clair} className="h-10 w-8 shrink-0" />
          cheminée : Seveso à moins de 5 km
        </span>
      </div>
    </div>
  );
}
