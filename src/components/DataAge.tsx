"use client";

import { useEffect, useState } from "react";
import { trancheHoraire } from "@/lib/mesures";

/** Pastille d'âge d'un fichier de données, calculée dans le navigateur (la page est statique). */
export function DataAge({ iso, maxDays }: { iso: string | null; maxDays: number }) {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    if (!iso) return;
    const t = Date.parse(iso);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- l'âge dépend de l'heure du visiteur, pas du rendu serveur
    if (Number.isFinite(t)) setDays(Math.max(0, Math.floor((Date.now() - t) / 864e5)));
  }, [iso]);
  if (!iso) return <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/50">date inconnue</span>;
  if (days == null) return null;
  const late = days > maxDays;
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] ${late ? "bg-amber-400/15 text-amber-200" : "bg-teal-400/15 text-teal-200"}`}
      title={late ? "Collecte en retard : la mise à jour automatique a sans doute échoué" : "Mise à jour dans les délais prévus"}
    >
      {days === 0 ? "aujourd'hui" : days === 1 ? "hier" : `il y a ${days} jours`}
      {late ? " · en retard" : ""}
    </span>
  );
}

/** Dernière mesure horaire des stations, lue en direct sur /api/stations. */
export function LiveStations() {
  const [state, setState] = useState<{ updated?: string; n?: number; error?: boolean } | null>(null);
  useEffect(() => {
    fetch("/api/stations")
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => setState({ updated: d.updated, n: Object.keys(d.values ?? {}).length }))
      .catch(() => setState({ error: true }));
  }, []);
  if (!state) return <span className="text-white/40">vérification…</span>;
  if (state.error || !state.updated) return <span className="text-amber-200">flux indisponible pour le moment</span>;
  return (
    <span>
      dernière mesure le {new Date(state.updated).toLocaleDateString("fr-FR")} {trancheHoraire(state.updated)} (heure de Paris), {state.n} stations
    </span>
  );
}
