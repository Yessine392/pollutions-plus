"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { SECTIONS } from "@/lib/parcours";

/**
 * Menu « Tout le site » ouvert depuis la carte. Il ne quitte pas la carte tant qu'on n'a pas choisi :
 * un volet par-dessus, refermé par Échap, un clic à côté ou le bouton. Rendu dans <body> : le panneau
 * de la carte est transformé (animation, flou), ce qui piégerait un élément « fixed ».
 */
export default function MapMenu({ rond = false }: { /** Bouton rond de la barre du haut (téléphone) */ rond?: boolean }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    sheet.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={rond ? "Menu" : undefined}
        className={
          rond
            ? "glass pointer-events-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white/90"
            : "flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1.5 text-xs text-white/85 ring-1 ring-white/10 hover:bg-white/15"
        }
      >
        <svg viewBox="0 0 24 24" className={rond ? "h-5 w-5" : "h-3.5 w-3.5"} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h10" />
        </svg>
        {!rond && "Menu"}
      </button>
      {open &&
        createPortal(
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-3 backdrop-blur-sm sm:items-center" onClick={() => setOpen(false)}>
          <div
            ref={sheet}
            role="dialog"
            aria-modal="true"
            aria-label="Tout le site"
            onClick={(e) => e.stopPropagation()}
            className="glass pp-panel pp-rise max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-3xl p-5 sm:p-6"
          >
            <div className="flex items-center justify-between">
              <p className="text-lg font-semibold tracking-tight">Tout Pollutions+</p>
              <ThemeToggle className="ml-auto mr-2 sm:hidden" />
              <button onClick={() => setOpen(false)} className="-m-1 rounded-full p-2.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Fermer le menu">
                <span aria-hidden="true">✕</span>
              </button>
            </div>
            <p className="mt-1 text-sm text-white/55">Chaque page vous ramène ici, à la vue que vous quittez.</p>
            <div className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2">
              {SECTIONS.map((s) => (
                <div key={s.titre}>
                  <p className="pp-eyebrow">{s.titre}</p>
                  <ul className="mt-2 space-y-1">
                    {s.liens.map((l) => (
                      <li key={l.href}>
                        <a href={l.href} className="-mx-2.5 block rounded-xl px-2.5 py-1.5 text-sm text-white hover:bg-white/5">
                          {l.label}
                          {l.note && <span className="block text-xs text-white/50">{l.note}</span>}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
