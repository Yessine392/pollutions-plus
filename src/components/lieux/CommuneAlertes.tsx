"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AirJours, AlertesListe, type LieuEtat } from "@/components/lieux/LieuPanel";
import { FollowButton } from "@/components/lieux/FollowButton";

/** Sur la fiche commune : alertes en cours, air des prochains jours, et de quoi suivre la commune. */
export function CommuneAlertes({ code, nom }: { code: string; nom: string }) {
  const [x, setX] = useState<LieuEtat | null | "err">(null);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/alertes?c=${code}&t=eau,air,pollens`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { lieux: LieuEtat[] }) => setX(j.lieux[0] ?? "err"))
      .catch((e) => e.name !== "AbortError" && setX("err"));
    return () => ctrl.abort();
  }, [code]);

  return (
    <section id="alertes" className="mb-10 scroll-mt-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Alertes et air des prochains jours</h2>
          <p className="text-sm text-white/55">Eau du robinet au-dessus des limites, pics de pollution et de pollens prévus.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FollowButton code={code} nom={nom} />
          <a href={`/rss/${code}`} className="rounded-full bg-white/10 px-3 py-2 text-xs text-white/75 ring-1 ring-white/10 hover:bg-white/15">
            Flux RSS
          </a>
        </div>
      </div>
      {x === null && <div role="status" className="h-32 animate-pulse rounded-3xl bg-white/[0.04]" aria-label="Chargement des alertes" />}
      {x === "err" && <p className="text-sm text-white/45">Alertes indisponibles pour le moment.</p>}
      {x && x !== "err" && (
        <div className="space-y-4">
          <AlertesListe alertes={x.alertes} />
          <AirJours jours={x.jours} pollens />
          <p className="text-xs text-white/40">
            Prévision Copernicus CAMS, au niveau de l&apos;indice ATMO. Suivez la commune pour être prévenu :{" "}
            <Link href="/mes-lieux" className="underline decoration-white/25 hover:text-white">
              mes lieux et alertes
            </Link>
            .
          </p>
        </div>
      )}
    </section>
  );
}
