import { phrase, variationTotale, type Tendance } from "@/lib/tendance";

const STYLE = {
  baisse: { cls: "bg-teal-400/12 text-teal-200 ring-teal-300/25", arrow: "↘", mot: "En baisse" },
  hausse: { cls: "bg-rose-500/12 text-rose-200 ring-rose-400/30", arrow: "↗", mot: "En hausse" },
  stable: { cls: "bg-white/6 text-white/70 ring-white/12", arrow: "→", mot: "Sans évolution nette" },
  court: { cls: "bg-white/4 text-white/45 ring-white/8", arrow: "·", mot: "Série courte" },
} as const;

const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, signDisplay: "always" });
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0, signDisplay: "always" });

/** Pastille de tendance : sens, rythme annuel, et variation sur toute la période. Une baisse de pollution est en vert d'eau, une hausse en rose. */
export function TrendBadge({ t, unite, compact }: { t: Tendance; unite?: string; compact?: boolean }) {
  const st = STYLE[t.sens];
  const tot = variationTotale(t);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${st.cls}`}
      title={`${phrase(t, unite)}${t.sens !== "court" ? ` (Theil-Sen et Mann-Kendall, p = ${t.p.toFixed(3).replace(".", ",")}, ${t.n} années)` : ""}`}
    >
      <span aria-hidden="true">{st.arrow}</span>
      {st.mot}
      {!compact && (t.sens === "hausse" || t.sens === "baisse") && t.penteRel != null && (
        <span className="pp-num font-normal opacity-80">{nf1.format(t.penteRel)} %/an</span>
      )}
      {!compact && (t.sens === "hausse" || t.sens === "baisse") && tot != null && (
        <span className="pp-num font-normal opacity-60">
          · {nf0.format(tot)} % entre {t.bouts!.de.join("-")} et {t.bouts!.a.join("-")}
        </span>
      )}
    </span>
  );
}
