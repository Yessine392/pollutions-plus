"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePiege } from "@/lib/usePiege";

export type IntroChoice = "air" | "eau" | "rivieres" | "industrie";

export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  // un identifiant par exemplaire : un dégradé rangé dans un élément masqué ne se dessine plus ailleurs
  const id = `pp-logo-${useId().replace(/[^\w-]/g, "")}`;
  return (
    <svg viewBox="0 0 32 32" className={`pp-logo-mark ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="rgb(var(--accent))" />
          <stop offset="1" stopColor="var(--color-white)" stopOpacity="0.85" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="14.5" fill="none" stroke={`url(#${id})`} strokeWidth="1.5" opacity="0.9" />
      <circle cx="16" cy="16" r="9" fill="none" stroke={`url(#${id})`} strokeWidth="1" opacity="0.45" />
      <path d="M16 10v12M10 16h12" stroke="var(--color-white)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

const ENTRIES: { mode: IntroChoice; color: string; title: string; text: string; icon: React.ReactNode }[] = [
  {
    mode: "air",
    color: "var(--pp-air)",
    title: "L'air, heure par heure",
    text: "NO₂, particules, ozone et pollens, d'hier à dans trois jours, avec le vent et les stations officielles.",
    icon: (
      <path d="M3 8h10a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5" />
    ),
  },
  {
    mode: "eau",
    color: "var(--pp-eau)",
    title: "L'eau du robinet",
    text: "PFAS, nitrates et pesticides : la pire analyse de l'année dans chacune des communes contrôlées.",
    icon: <path d="M12 3c3.5 4.2 6 7.6 6 10.5a6 6 0 0 1-12 0C6 10.6 8.5 7.2 12 3Z" />,
  },
  {
    mode: "rivieres",
    color: "var(--pp-rivieres)",
    title: "Rivières et nappes",
    text: "Des milliers de points de mesure, fleuve par fleuve, et vingt-quatre mois d'analyses à rejouer.",
    icon: <path d="M3 8c3 0 3-2 6-2s3 2 6 2 3-2 6-2M3 13c3 0 3-2 6-2s3 2 6 2 3-2 6-2M3 18c3 0 3-2 6-2s3 2 6 2 3-2 6-2" />,
  },
  {
    mode: "industrie",
    color: "var(--pp-industrie)",
    title: "L'industrie",
    text: "Les rejets déclarés par les grands sites, les sols pollués suivis par l'État et les data centers.",
    icon: <path d="M3 21V11l6 4V11l6 4V7l6-3v17H3Z" />,
  },
];

const KEY = "pp-intro-vu";

/**
 * Accueil plein écran, par-dessus la carte qui s'anime déjà derrière.
 * Montré une seule fois par navigateur, jamais sur un lien partagé (lieu ou vue précise).
 */
export default function Intro({
  open,
  onOpenChange,
  onChoose,
  search,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onChoose: (m: IntroChoice) => void;
  /** Champ d'adresse : choisir un lieu ferme l'accueil et pose la carte dessus. */
  search?: (done: () => void) => React.ReactNode;
}) {
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    let seen = true;
    try {
      seen = localStorage.getItem(KEY) === "1";
    } catch {}
    const shared = q.has("lat") || q.has("vue") || q.has("echelle");
    const t = setTimeout(() => {
      if (!seen && !shared) onOpenChange(true);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = (m?: IntroChoice) => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
    if (m) onChoose(m);
    setClosing(true);
    setTimeout(() => {
      setClosing(false);
      onOpenChange(false);
    }, 380);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const boite = useRef<HTMLDivElement>(null);
  usePiege(boite, open);

  if (!open) return null;

  return (
    <div
      ref={boite}
      role="dialog"
      aria-modal="true"
      aria-label="Bienvenue sur Pollutions+"
      className={`pp-intro absolute inset-0 z-40 overflow-y-auto transition-opacity duration-300 ${closing ? "opacity-0" : "opacity-100"}`}
    >
      <div className="pp-aurora" />
      <div className="relative mx-auto flex min-h-full max-w-5xl flex-col justify-center px-5 py-10 sm:px-8">
        <div className="pp-rise flex items-center gap-2.5">
          <LogoMark />
          <span className="pp-display text-xl">
            Pollutions<span className="pp-accent-text">+</span>
          </span>
          <span className="pp-mono ml-2 hidden items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-[11px] uppercase tracking-[0.14em] text-white/60 ring-1 ring-white/10 sm:inline-flex">
            <span className="pp-live-dot" /> Données publiques, mises à jour en continu
          </span>
        </div>

        <h1 className="pp-rise pp-display mt-8 max-w-3xl text-[2.7rem] leading-[1.0] tracking-[-0.03em] sm:mt-12 sm:text-[5.2rem]" style={{ animationDelay: "80ms" }}>
          Ce que vous respirez.
          <br />
          <span className="font-normal italic text-white/85">Ce que vous buvez.</span>
        </h1>
        <p className="pp-rise mt-5 max-w-xl font-[family-name:var(--font-serif)] text-[17px] leading-relaxed text-white/70 sm:text-xl" style={{ animationDelay: "160ms" }}>
          L&apos;air, l&apos;eau du robinet, les rivières, les nappes et l&apos;industrie en France, sur une seule carte. Les données publiques
          existent&nbsp;: on vous les montre, sans filtre.
        </p>

        {search && (
          <div className="pp-rise relative z-10 mt-8 max-w-xl sm:mt-10" style={{ animationDelay: "200ms" }}>
            <label htmlFor="pp-intro-search" className="text-sm font-medium text-white/85">
              Où habitez-vous&nbsp;? La carte vous y emmène.
            </label>
            <div className="mt-2 rounded-2xl bg-[var(--pp-bg-2)] backdrop-blur">{search(() => close())}</div>
          </div>
        )}

        <p className="pp-rise pp-eyebrow mt-8 sm:mt-10" style={{ animationDelay: "220ms" }}>
          Ou commencez par un thème
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ENTRIES.map((e, i) => (
            <button
              key={e.mode}
              onClick={() => close(e.mode)}
              className="pp-entry pp-rise group"
              style={{ ["--c" as string]: e.color, animationDelay: `${240 + i * 70}ms` }}
            >
              <span className="pp-entry-icon">
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {e.icon}
                </svg>
              </span>
              <span className="pp-display mt-4 block text-[19px] leading-tight text-white">{e.title}</span>
              <span className="mt-1.5 block text-[13px] leading-relaxed text-white/55">{e.text}</span>
              <span className="mt-auto inline-flex items-center gap-1 pt-3 pp-mono text-[11px] uppercase tracking-[0.14em] text-white/50 transition group-hover:text-white">
                Explorer <span className="transition-transform group-hover:translate-x-0.5">→</span>
              </span>
            </button>
          ))}
        </div>

        <div className="pp-rise mt-8 flex flex-wrap items-center gap-4" style={{ animationDelay: "560ms" }}>
          <button onClick={() => close()} className="pp-btn text-sm">
            Ouvrir la carte
          </button>
          <p className="text-xs text-white/40">Copernicus · Hub&apos;Eau · Géorisques · LCSQA · Sentinel-5P</p>
        </div>
      </div>
    </div>
  );
}
