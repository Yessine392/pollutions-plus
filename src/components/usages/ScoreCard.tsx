import Link from "next/link";
import {
  CONTEXTE_KEYS,
  CONTEXTES,
  DOMAIN_KEYS,
  DOMAINS,
  GRADE_COLORS,
  METHODE_URL,
  couverture,
  type Grade,
  type Indice,
} from "@/lib/indice-shared";

export function GradeBadge({ grade, size = "md", provisoire = false }: { grade: Grade | null; size?: "sm" | "md" | "ml" | "lg"; provisoire?: boolean }) {
  const s = size === "lg" ? "h-20 w-20 text-5xl rounded-3xl" : size === "ml" ? "h-14 w-14 text-3xl rounded-2xl" : size === "md" ? "h-9 w-9 text-lg rounded-xl" : "h-6 w-6 text-xs rounded-md";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center font-bold text-slate-950 ${s}`}
      style={{
        background: grade ? GRADE_COLORS[grade] : "color-mix(in srgb, var(--color-white) 12%, transparent)",
        color: grade ? undefined : "color-mix(in srgb, var(--color-white) 50%, transparent)",
        // note provisoire : un domaine manque, la lettre ne peut que se dégrader
        outline: provisoire ? "2px dashed color-mix(in srgb, var(--color-white) 55%, transparent)" : undefined,
        outlineOffset: provisoire ? 3 : undefined,
      }}
      aria-label={grade ? `note ${grade}${provisoire ? ", provisoire" : ""}` : "pas de donnée"}
    >
      {grade ?? "?"}
    </span>
  );
}

/** « Ma commune en un coup d'œil » : note globale (domaine le plus défavorable), couverture, détail par domaine et repères de contexte. */
export function ScoreCard({ x, compact = false }: { x: Indice; compact?: boolean }) {
  const det = x.notes[x.determinant];
  return (
    <div className="rounded-3xl bg-white/[0.04] p-5 ring-1 ring-white/10">
      <div className={`flex items-center ${compact ? "gap-4" : "gap-5"}`}>
        <GradeBadge grade={x.grade} size={compact ? "ml" : "lg"} provisoire={!x.complet} />
        <div className="min-w-0">
          <p className="pp-tile-label text-white/45">Indice Pollutions+</p>
          <p className={`pp-tile-num ${compact ? "text-[2.1rem]" : "text-[2.8rem]"} leading-none`}>
            {x.score}
            <span className="text-lg text-white/40"> / 100</span>
          </p>
          <p className={`${compact ? "text-xs" : "text-sm"} text-white/60`}>
            {det ? `${DOMAINS[x.determinant].paliers[x.grade]} (${DOMAINS[x.determinant].label.toLowerCase()})` : ""}
          </p>
        </div>
      </div>
      <p className={`mt-3 inline-flex rounded-full px-3 py-1 text-xs ring-1 ${x.complet ? "bg-white/[0.05] text-white/65 ring-white/10" : "bg-amber-300/10 text-amber-100 ring-amber-200/30"}`}>
        {couverture(x)}
      </p>

      <ul className={`mt-4 grid gap-2 ${compact ? "" : "sm:grid-cols-2"}`}>
        {DOMAIN_KEYS.map((k) => {
          const n = x.notes[k];
          return (
            <li key={k} className="rounded-2xl bg-white/[0.03] p-3">
              <div className="flex items-start gap-3">
                <GradeBadge grade={n?.grade ?? null} />
                <div className="min-w-0">
                  <p className="text-sm font-medium">{DOMAINS[k].label}</p>
                  <p className="text-xs leading-snug text-white/55">
                    {n ? n.detail : k === "air" ? "Pas de station de fond à moins de 10 km (25 km en zone rurale) : non noté" : "Pas d'analyse publiée sur 12 mois : non noté"}
                  </p>
                </div>
              </div>
              {n && !compact && n.parametres.length > 1 && (
                <ul className="mt-2 flex flex-wrap gap-1.5 pl-12">
                  {n.parametres.map((p) => (
                    <li key={p.cle} title={p.source} className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] px-2 py-0.5 text-[11px] text-white/70">
                      <span className="h-2 w-2 rounded-full" style={{ background: GRADE_COLORS[p.grade] }} />
                      {p.label} {p.grade}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      {!compact && (
        <>
          <p className="pp-eyebrow mt-5 text-white/45">À savoir aussi, hors de la note</p>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {CONTEXTE_KEYS.map((k) => {
              const c = x.contexte[k];
              return (
                <li key={k} className="flex items-start gap-2 rounded-xl bg-white/[0.02] px-3 py-2" title={CONTEXTES[k].how}>
                  <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${c?.vigilance ? "bg-amber-300" : "bg-white/30"}`} />
                  <div className="min-w-0">
                    <p className="text-xs">
                      <span className="font-medium text-white/85">{CONTEXTES[k].label} · </span>
                      <span className="text-white/70">{c?.statut ?? "Pas de donnée"}</span>
                    </p>
                    {c && <p className="text-[11px] leading-snug text-white/45">{c.detail}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-white/40">
            La note est celle du domaine le plus défavorable, comparé à des seuils sanitaires fixes : elle ne dépend pas des autres communes.{" "}
            <Link href={METHODE_URL} className="underline decoration-white/30 hover:text-white">
              Méthode et seuils
            </Link>
          </p>
        </>
      )}
    </div>
  );
}
