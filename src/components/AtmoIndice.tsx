"use client";
// L'indice ATMO officiel d'une commune, aujourd'hui et les jours suivants (AASQA via Atmo France).
// Chargé à la demande depuis /api/atmo ; rien n'est affiché si la région ne publie pas par commune.
import { useEffect, useState } from "react";
import { type AtmoJour, atmoClasse, responsables } from "@/lib/atmo";

/** Date locale AAAA-MM-JJ (l'indice est publié en heure de Paris, pas en UTC). */
const iso = (t: Date) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;

const jourCourt = (d: string, i: number, today: string) => {
  if (d === today) return "Aujourd'hui";
  const t = new Date();
  t.setDate(t.getDate() + 1);
  if (d === iso(t)) return "Demain";
  return i === 0 ? "Hier" : new Date(d).toLocaleDateString("fr-FR", { weekday: "long" });
};

export function AtmoIndice({ insee, compact = false }: { insee: string; compact?: boolean }) {
  // réponse gardée avec sa commune : changer de lieu n'affiche jamais l'indice du précédent
  const [res, setRes] = useState<{ insee: string; jours: AtmoJour[] } | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/atmo/${insee}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { jours: AtmoJour[] } | null) => alive && setRes({ insee, jours: d?.jours ?? [] }))
      .catch(() => alive && setRes({ insee, jours: [] }));
    return () => {
      alive = false;
    };
  }, [insee]);
  const jours = res?.insee === insee ? res.jours : null;

  const today = iso(new Date());
  const vis = (jours ?? []).filter((j) => j.date >= today).slice(0, 2);
  if (!vis.length) return null;
  const source = vis[0].source;
  return (
    <div className={compact ? "mt-3" : "mt-4"} data-testid="atmo-indice">
      <p className="mb-1.5 pp-eyebrow">Indice ATMO officiel</p>
      <div className="flex gap-2">
        {vis.map((j, i) => {
          const c = atmoClasse(j.code);
          const color = j.couleur || c?.color || "#64748b";
          const resp = responsables(j);
          return (
            <div key={j.date} className="flex-1 rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
              <p className="text-[10px] uppercase tracking-wider text-white/45">{jourCourt(j.date, i, today)}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-sm text-white/90">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
                {j.libelle || c?.label || "Indisponible"}
              </p>
              {resp.length > 0 && j.code >= 2 && <p className="mt-0.5 text-[10px] text-white/45">à cause de : {resp.join(", ")}</p>}
            </div>
          );
        })}
      </div>
      <p className="mt-1.5 text-[10px] text-white/35">
        {source || "Association régionale de surveillance de l'air"}, via Atmo France (ODbL). L&apos;indice des bulletins et des alertes préfectorales.
      </p>
    </div>
  );
}
