import Link from "next/link";
import { DOMAIN_KEYS, DOMAINS, GRADE_COLORS, type Grade, type Indice } from "@/lib/indice-shared";

export function GradeBadge({ grade, size = "md" }: { grade: Grade | null; size?: "sm" | "md" | "ml" | "lg" }) {
  const s = size === "lg" ? "h-20 w-20 text-5xl rounded-3xl" : size === "ml" ? "h-14 w-14 text-3xl rounded-2xl" : size === "md" ? "h-9 w-9 text-lg rounded-xl" : "h-6 w-6 text-xs rounded-md";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center font-bold text-slate-950 ${s}`}
      style={{ background: grade ? GRADE_COLORS[grade] : "rgba(255,255,255,.12)", color: grade ? undefined : "rgba(255,255,255,.5)" }}
      aria-label={grade ? `note ${grade}` : "pas de donnée"}
    >
      {grade ?? "?"}
    </span>
  );
}

/** « Ma commune en un coup d'œil » : note globale, rang national et une note par thème. */
export function ScoreCard({ x, compact = false }: { x: Indice; compact?: boolean }) {
  const pct = Math.round(x.rang * 100);
  return (
    <div className="rounded-3xl bg-white/[0.04] p-5 ring-1 ring-white/10">
      <div className={`flex items-center ${compact ? "gap-4" : "gap-5"}`}>
        <GradeBadge grade={x.grade} size={compact ? "ml" : "lg"} />
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-white/45">Indice Pollutions+</p>
          <p className={`${compact ? "text-3xl" : "text-4xl"} font-semibold tabular-nums`}>
            {x.score}
            <span className="text-lg text-white/40"> / 100</span>
          </p>
          <p className={`${compact ? "text-xs" : "text-sm"} text-white/60`}>
            {pct === 0 ? "Parmi les communes les moins exposées de France" : `Plus exposée que ${pct} % des communes françaises`}
          </p>
        </div>
      </div>
      <ul className={`mt-5 grid gap-2 ${compact ? "" : "sm:grid-cols-2"}`}>
        {DOMAIN_KEYS.map((k) => {
          const n = x.notes[k];
          return (
            <li key={k} className="flex items-start gap-3 rounded-2xl bg-white/[0.03] p-3">
              <GradeBadge grade={n?.grade ?? null} />
              <div className="min-w-0">
                <p className="text-sm font-medium">{DOMAINS[k].label}</p>
                <p className="text-xs leading-snug text-white/55">{n?.detail ?? "Pas de mesure disponible"}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {!compact && (
        <p className="mt-3 text-xs text-white/40">
          100 = le moins exposé. Moyenne des notes disponibles (A = 100, E = 0).{" "}
          <Link href="/ma-commune#methode" className="underline decoration-white/30 hover:text-white">
            Comment c&apos;est calculé
          </Link>
        </p>
      )}
    </div>
  );
}
