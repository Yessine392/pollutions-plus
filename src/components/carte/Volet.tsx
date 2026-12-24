"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { useSwipe } from "@/lib/useSwipe";

/** Fiche ouverte sur la carte : colonne de droite sur ordinateur, volet du bas à glisser du doigt sur téléphone. */
export default function Volet({ surtitre, titre, entete, children, onClose }: { surtitre: string; titre: string; entete?: ReactNode; children: ReactNode; onClose: () => void }) {
  // Téléphone : mi-hauteur ou plein écran
  const [full, setFull] = useState(false);
  const swipe = useSwipe({
    onUp: () => setFull(true),
    onDown: () => (full ? setFull(false) : onClose()),
    onTap: () => setFull((f) => !f),
  });
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Lecteurs d'écran et clavier : la fiche qui s'ouvre prend le focus
    // et le rend à la fermeture : la carte garde sa place au clavier
    const avant = document.activeElement as HTMLElement | null;
    titleRef.current?.focus({ preventScroll: true });
    return () => {
      if (avant?.isConnected && document.activeElement === document.body) avant.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[aria-modal='true']")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <aside
      aria-labelledby="pp-place-title"
      className={`glass pp-panel pp-slide-right pointer-events-auto flex w-full flex-col overflow-hidden rounded-3xl max-sm:[background:var(--pp-bg-2)]! max-sm:fixed! max-sm:inset-x-2 max-sm:bottom-2 max-sm:z-20 max-sm:w-auto sm:max-h-full sm:w-[380px] ${
        full ? "max-sm:h-[calc(100dvh-1rem)]" : "max-sm:max-h-[52dvh]"
      } ${swipe.dragging ? "" : "transition-[height,max-height,transform] duration-300"}`}
      style={swipe.dragging ? { transform: `translateY(${Math.max(full ? 0 : -40, swipe.dy)}px)` } : undefined}
    >
      <button
        type="button"
        {...swipe.handlers}
        aria-label={full ? "Réduire la fiche" : "Agrandir la fiche"}
        aria-expanded={full}
        className="flex h-8 w-full shrink-0 touch-none items-center justify-center sm:hidden"
      >
        <span className="h-1 w-10 rounded-full bg-white/30" />
      </button>
      <header className="flex items-start justify-between gap-3 border-b border-white/10 p-5 max-sm:pt-1">
        <div className="min-w-0">
          <p className="pp-eyebrow">{surtitre}</p>
          <h2 id="pp-place-title" ref={titleRef} tabIndex={-1} className="pp-display mt-1 text-[1.9rem] leading-[1.05] outline-none [overflow-wrap:anywhere]">
            {titre}
          </h2>
          {entete}
        </div>
        <button onClick={onClose} className="-m-1 rounded-full p-2.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Fermer la fiche">
          <span aria-hidden="true">✕</span>
        </button>
      </header>
      <div className="space-y-6 overflow-y-auto overscroll-contain p-5">{children}</div>
    </aside>
  );
}

/** Intertitre éditorial : numéro et surtitre en machine à écrire, titre en serif, filet fin. */
export function Titre({ n, sur, children }: { n: string; sur: string; children: ReactNode }) {
  return (
    <h3 className={`mb-3 ${n === "01" ? "" : "border-t border-white/10 pt-3"}`}>
      <span className="pp-eyebrow block">
        <span className="text-white/35">{n}</span> · {sur}
      </span>
      <span className="mt-1 block font-[family-name:var(--font-serif)] text-[1.2rem] font-semibold leading-tight tracking-[-0.01em] text-white/95">
        {children}
      </span>
    </h3>
  );
}
