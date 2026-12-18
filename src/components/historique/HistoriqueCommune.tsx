"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { HistPol, Serie } from "@/lib/historique-shared";
import { JourParJour } from "./JourParJour";

type Rep = { lat: number; lon: number } & Partial<Record<HistPol, Serie>>;

/** Fiche commune : l'air modélisé autour de la commune, jour par jour sur l'année écoulée (archive CAMS). */
export function HistoriqueCommune({ lat, lon, nom }: { lat: number; lon: number; nom: string }) {
  const [d, setD] = useState<Rep | null>(null);
  useEffect(() => {
    let off = false;
    fetch(`/api/historique?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => !off && setD(j))
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, [lat, lon]);
  if (!d || !(["pm25", "pm10", "no2", "o3"] as const).some((k) => d[k])) return null;
  return (
    <section className="mb-10" aria-labelledby="air-annee">
      <h2 id="air-annee" className="mb-1 text-xl font-semibold">
        L&apos;air de {nom}, jour par jour
      </h2>
      <p className="mb-5 max-w-2xl text-sm text-white/55">
        Moyenne de chaque journée selon le modèle européen Copernicus (CAMS, mailles d&apos;environ 10 km), gardée chaque matin par
        Pollutions+.{" "}
        <Link href="/historique" className="text-teal-300 hover:text-teal-200">
          Les stations de mesure, jour par jour →
        </Link>
      </p>
      <div className="rounded-3xl bg-white/[0.035] p-4 ring-1 ring-white/10 sm:p-5">
        <JourParJour series={d} label={`Air modélisé à ${nom}`} />
      </div>
    </section>
  );
}
