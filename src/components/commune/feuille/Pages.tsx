"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import s from "./feuille.module.css";

const LARGEUR = 794; // 210 mm à 96 points par pouce

/** Barre d'outils et feuilles A4, réduites pour tenir dans l'écran. À l'impression, il ne reste que les feuilles. */
export function Pages({ retour, nom, children }: { retour: string; nom: string; children: ReactNode }) {
  const [une, setUne] = useState(false);
  const cadre = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = cadre.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setZoom(Math.min(1, e.contentRect.width / LARGEUR)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className={s.page} data-une={une || undefined}>
      <style>{"@page{size:A4 portrait;margin:0}"}</style>
      <div className={s.outils}>
        <Link href={retour} className="rounded-full bg-white/8 px-3.5 py-2 text-sm text-white/80 ring-1 ring-white/10 hover:bg-white/15">
          <span aria-hidden="true">←</span> Fiche de {nom}
        </Link>
        <div className="pp-seg inline-flex gap-1 p-1" role="group" aria-label="Longueur de la fiche">
          {[
            [true, "Une page"],
            [false, "Deux pages"],
          ].map(([v, t]) => (
            <button
              key={String(v)}
              type="button"
              onClick={() => setUne(v as boolean)}
              data-active={une === v}
              aria-pressed={une === v}
              className="pp-seg-btn rounded-xl px-3 py-1.5 text-sm font-medium"
            >
              {t}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => window.print()} className="rounded-full bg-teal-300 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-teal-200">
          Imprimer ou enregistrer en PDF
        </button>
        <p className="w-full text-xs text-white/55">Pour un PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d&apos;impression.</p>
      </div>
      <div ref={cadre} className={s.cadre}>
        <div className={s.feuilles} style={{ zoom }}>
          {children}
        </div>
      </div>
    </div>
  );
}
