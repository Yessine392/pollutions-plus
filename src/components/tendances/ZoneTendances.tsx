import { MILIEUX, seriesZone, type SerieZone } from "@/lib/tendances";
import { TrendBadge } from "./TrendBadge";
import { TrendChart } from "./TrendChart";

function Carte({ s, accent, nom, partielle, isFr }: { s: SerieZone; accent: string; nom: string; partielle: number | null; isFr: boolean }) {
  const { ind, t } = s;
  const dec = ind.dec ?? 1;
  const repere =
    ind.repere != null
      ? { v: ind.repere, label: `${ind.repere_label ?? "limite"} ${ind.repere.toLocaleString("fr-FR")} ${ind.unite}` }
      : undefined;
  // l'année en cours ne compte pas : son périmètre peut différer (toutes les communes, au lieu de deux sur trois avant 2026)
  const nMax = Math.max(0, ...s.n.filter((_, i) => ind.annees[i] !== partielle));
  const unite = ind.milieu === "industrie" ? "établissements" : ind.milieu === "robinet" ? "communes" : s.key === "riv_gly_part" ? "analyses" : ind.milieu === "nappes" ? "points d'eau" : "stations";
  return (
    <article className="rounded-3xl bg-white/[0.035] p-4 ring-1 ring-white/10 sm:p-5">
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-medium text-white">{ind.label}</h3>
          <p className="text-xs text-white/45">
            {ind.unite === "%" ? "en % " : `en ${ind.unite} `}· {ind.annees[0]}–{ind.annees[ind.annees.length - 1]}
          </p>
        </div>
        <TrendBadge t={t} unite={ind.unite} />
      </header>
      <TrendChart
        annees={ind.annees}
        unite={ind.unite}
        dec={dec}
        label={`${ind.label}, ${nom}, année par année`}
        partielle={partielle}
        repere={repere}
        tendance={t.sens === "court" ? null : t}
        height={210}
        series={[
          { label: nom, v: s.zone, color: accent },
          // un total (tonnes) ne se compare pas à celui de la France entière : seulement les moyennes et les parts
          ...(isFr || ind.milieu === "industrie" ? [] : [{ label: "France", v: s.fr, color: "var(--color-white)", kind: "ref" as const }]),
        ]}
      />
      {ind.note && <p className="mt-2 rounded-xl bg-amber-300/[0.07] px-3 py-2 text-[11px] leading-relaxed text-amber-100/75 ring-1 ring-amber-200/10">{ind.note}</p>}
      <p className="mt-2 text-[11px] leading-relaxed text-white/40">
        {ind.def.charAt(0).toUpperCase() + ind.def.slice(1)}. {nMax > 0 && `Jusqu'à ${nMax.toLocaleString("fr-FR")} ${unite} par an.`}
        {!isFr && s.tFr.sens !== "court" && (
          <>
            {" "}
            France : <span className="text-white/60">{s.tFr.sens === "stable" ? "sans évolution nette" : `en ${s.tFr.sens}`}</span>.
          </>
        )}
      </p>
    </article>
  );
}

/** Toutes les tendances d'une zone (France, département ou région), groupées par milieu. */
export async function ZoneTendances({ zone, nom, only, large }: { zone: string; nom: string; only?: string[]; large?: boolean }) {
  const d = await seriesZone(zone);
  if (!d || !d.series.length) return null;
  const isFr = zone === "FR";
  return (
    <div className="space-y-8">
      {MILIEUX.filter((m) => !only || only.includes(m.key)).map((m) => {
        const list = d.series.filter((s) => s.ind.milieu === m.key);
        if (!list.length) return null;
        return (
          <section key={m.key} aria-label={m.titre}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-medium uppercase tracking-[0.16em] text-white/55">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: m.accent }} />
              {m.titre}
            </h3>
            <div className={`grid gap-4 ${large ? "lg:grid-cols-2" : ""}`}>
              {list.map((s) => (
                <Carte key={s.key} s={s} accent={m.accent} nom={nom} partielle={d.partielle} isFr={isFr} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Résumé en pastilles : une ligne par indicateur, pour les en-têtes de page. */
export async function ZoneResume({ zone }: { zone: string }) {
  const d = await seriesZone(zone);
  if (!d) return null;
  const h = d.series.filter((s) => s.t.sens === "hausse");
  const b = d.series.filter((s) => s.t.sens === "baisse");
  if (!h.length && !b.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {[...h, ...b].map((s) => (
        <span key={s.key} className="inline-flex items-center gap-2 text-xs text-white/65">
          <TrendBadge t={s.t} compact />
          {s.ind.court}
        </span>
      ))}
    </div>
  );
}
