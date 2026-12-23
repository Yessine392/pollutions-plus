"use client";

import Link from "next/link";
import { GradeBadge } from "@/components/usages/ScoreCard";
import { ATMO_NIVEAUX, POLLEN_SEUILS, frDate, niveauAtmo, niveauJour, type Alerte, type EauStat, type Jour } from "@/lib/alertes-core";
import type { Grade } from "@/lib/indice-shared";
import { WATER, fmt, waterColor, type WaterKey } from "@/lib/pollutants";

export type LieuEtat = {
  code: string;
  nom: string;
  lat: number;
  lon: number;
  score: number | null;
  grade: Grade | null;
  eau: Record<string, EauStat>;
  jours: Jour[];
  alertes: Alerte[];
};

const AIR_LABEL: Record<string, string> = { pm2_5: "PM2,5", pm10: "PM10", nitrogen_dioxide: "NO₂", ozone: "O₃" };

function jourCourt(iso: string, i: number) {
  if (i === 0) return "Aujourd'hui";
  if (i === 1) return "Demain";
  return frDate(iso, true).split(" ").slice(0, 2).join(" ");
}

/** Liste des alertes, de la plus grave à la plus légère. */
export function AlertesListe({ alertes, vide, avecCommune }: { alertes: Alerte[]; vide?: string; avecCommune?: boolean }) {
  if (!alertes.length)
    return (
      <p className="flex items-center gap-2 rounded-2xl bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200 ring-1 ring-emerald-300/20">
        <span aria-hidden>✓</span> {vide ?? "Rien à signaler : eau du robinet conforme et pas de pic de pollution prévu."}
      </p>
    );
  return (
    <ul className="space-y-2">
      {alertes.map((a) => (
        <li
          key={a.id}
          className={`rounded-2xl px-4 py-3 ring-1 ${a.level === "alerte" ? "bg-rose-500/10 ring-rose-400/30" : "bg-amber-300/[0.07] ring-amber-300/20"}`}
        >
          <p className={`text-sm font-medium ${a.level === "alerte" ? "text-rose-200" : "text-amber-100"}`}>
            <span className="mr-2 inline-block rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-white/70">
              {a.kind === "eau" ? "Eau" : a.kind === "air" ? "Air" : "Pollens"} · {a.level}
            </span>
            {avecCommune ? a.titre : a.titre.replace(`${a.commune} : `, "")}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-white/60">{a.texte}</p>
        </li>
      ))}
    </ul>
  );
}

/** Prévision de l'air, jour par jour, au niveau de l'indice ATMO. */
export function AirJours({ jours, pollens }: { jours: Jour[]; pollens?: boolean }) {
  if (!jours.length) return <p className="text-sm text-white/45">Prévision de l&apos;air indisponible pour le moment.</p>;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {jours.slice(0, 4).map((j, i) => {
        const nj = niveauJour(j);
        const lvl = nj ? ATMO_NIVEAUX[nj.niveau] : null;
        const pol = pollens
          ? Object.entries(POLLEN_SEUILS)
              .map(([k, s]) => ({ k, s, v: j.values[k] }))
              .filter((x) => (x.v ?? 0) >= x.s.seuil / 2)
              .sort((a, b) => (b.v ?? 0) / b.s.seuil - (a.v ?? 0) / a.s.seuil)[0]
          : undefined;
        return (
          <div key={j.date} className="rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10">
            <p className="text-[11px] uppercase tracking-[0.14em] text-white/45">{jourCourt(j.date, i)}</p>
            <p className="mt-1.5 flex items-center gap-2 text-sm font-medium">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: lvl?.color ?? "color-mix(in srgb, var(--color-white) 20%, transparent)" }} aria-hidden />
              {lvl?.label ?? "–"}
            </p>
            {nj && nj.niveau >= 2 && <p className="mt-0.5 text-[11px] text-white/50">à cause de {AIR_LABEL[nj.polluant]}</p>}
            <ul className="mt-2 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] tabular-nums text-white/55">
              {Object.keys(AIR_LABEL).map((k) => {
                const v = j.values[k];
                const n = niveauAtmo(k, v);
                return (
                  <li key={k} className="flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: n == null ? "transparent" : ATMO_NIVEAUX[n].color }} aria-hidden />
                    {AIR_LABEL[k]} {v == null ? "–" : Math.round(v)}
                  </li>
                );
              })}
            </ul>
            {pol && (
              <p className="mt-2 text-[11px] text-amber-200/80">
                {pol.s.short.replace("Pollen d'", "").replace("Pollen de ", "")} : {Math.round(pol.v ?? 0)} grains/m³
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Dernière analyse de l'eau du robinet pour les trois paramètres suivis. */
export function EauResume({ eau }: { eau: Record<string, EauStat> }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {(Object.keys(WATER) as WaterKey[]).map((k) => {
        const s = eau[k];
        const ratio = s ? s.last / WATER[k].limit : null;
        return (
          <div key={k} className="rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10">
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.14em] text-white/45">
              <span className="h-2 w-2 rounded-full" style={{ background: waterColor(ratio) }} aria-hidden />
              {WATER[k].short}
            </p>
            <p className="mt-1 text-sm font-medium tabular-nums">
              {s ? `${fmt(s.last, k === "no3" ? 1 : 3)} ${WATER[k].unit}` : "pas d'analyse"}
            </p>
            {s && <p className="text-[11px] text-white/45">le {frDate(s.date)}</p>}
          </div>
        );
      })}
    </div>
  );
}

/** Une commune suivie : note, alertes, air des prochains jours, eau du robinet. */
export function LieuCarte({
  x,
  pollens,
  actions,
}: {
  x: LieuEtat;
  pollens?: boolean;
  actions?: React.ReactNode;
}) {
  const nAlerte = x.alertes.filter((a) => a.level === "alerte").length;
  return (
    <article id={`lieu-${x.code}`} className="scroll-mt-6 rounded-3xl bg-white/[0.03] p-5 ring-1 ring-white/10 sm:p-6">
      <header className="flex flex-wrap items-start gap-4">
        <GradeBadge grade={x.grade} size="ml" />
        <div className="min-w-0 flex-1">
          <h2 className="pp-display text-[1.75rem] leading-tight">
            <Link href={`/commune/${x.code}`} className="hover:text-teal-200">
              {x.nom}
            </Link>
          </h2>
          <p className="text-sm text-white/55">
            {x.score != null ? `Indice Pollutions+ ${x.score}/100` : "Indice indisponible"} ·{" "}
            {nAlerte ? (
              <span className="text-rose-300">
                {nAlerte} alerte{nAlerte > 1 ? "s" : ""}
              </span>
            ) : x.alertes.length ? (
              <span className="text-amber-200">vigilance</span>
            ) : (
              <span className="text-emerald-300">rien à signaler</span>
            )}
          </p>
        </div>
        {actions && <div className="-ml-2 w-full sm:ml-0 sm:w-auto">{actions}</div>}
      </header>
      <div className="mt-5 space-y-5">
        <AlertesListe alertes={x.alertes} />
        <section>
          <h3 className="mb-2 text-xs uppercase tracking-[0.16em] text-white/45">L&apos;air ces prochains jours</h3>
          <AirJours jours={x.jours} pollens={pollens} />
        </section>
        <section>
          <h3 className="mb-2 text-xs uppercase tracking-[0.16em] text-white/45">L&apos;eau du robinet, dernière analyse</h3>
          <EauResume eau={x.eau} />
        </section>
      </div>
    </article>
  );
}
