import { GES_SECTEURS } from "@/lib/ges";
import { encrePapier } from "@/lib/pollutants";

/** Couleurs des ballons de la carte des gaz à effet de serre, et ce que vaut un ballon à l'échelle en cours. */
export default function LegendeBallons({ tonnes, className = "" }: { tonnes: number; className?: string }) {
  const teinte = encrePapier() ? "clair" : "sombre";
  return (
    <div className={className}>
      <p className="text-[12.5px] leading-snug text-white/80">
        1 ballon = <strong className="pp-num">{tonnes.toLocaleString("fr-FR")}</strong> tonnes
      </p>
      <ul className="mt-2 grid w-fit grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-1.5">
        {GES_SECTEURS.map((s) => (
          <li key={s.mot} className="flex items-center gap-1.5 text-[12px] leading-tight text-white/80">
            <i className="pp-ballon shrink-0" style={{ "--ballon": s[teinte] } as React.CSSProperties} aria-hidden="true" />
            {s.mot}
          </li>
        ))}
      </ul>
    </div>
  );
}
