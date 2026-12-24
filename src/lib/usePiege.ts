"use client";

import { type RefObject, useEffect } from "react";

const CIBLES = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex='-1'])";

/**
 * Fenêtre modale au clavier : Tab reste dans la boîte tant qu'elle est ouverte, et le focus revient à
 * l'élément qui l'avait à l'ouverture. Avec deux fenêtres empilées, seule celle du dessus retient Tab.
 */
export function usePiege(boite: RefObject<HTMLElement | null>, ouvert = true) {
  useEffect(() => {
    if (!ouvert) return;
    const avant = document.activeElement as HTMLElement | null;
    const ouverte = boite.current;
    const onKey = (e: KeyboardEvent) => {
      const b = boite.current;
      if (e.key !== "Tab" || !b || [...document.querySelectorAll("[aria-modal='true']")].at(-1) !== b) return;
      const f = [...b.querySelectorAll<HTMLElement>(CIBLES)].filter((x) => x.checkVisibility());
      if (!f.length) return;
      const ou = document.activeElement;
      const dehors = !b.contains(ou);
      if (e.shiftKey ? dehors || ou === b || ou === f[0] : dehors || ou === f[f.length - 1]) {
        e.preventDefault();
        f[e.shiftKey ? f.length - 1 : 0].focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // le focus est tombé avec la boîte ; s'il est déjà parti ailleurs, on le laisse
      if (avant?.isConnected && (document.activeElement === document.body || ouverte?.contains(document.activeElement))) avant.focus({ preventScroll: true });
    };
  }, [boite, ouvert]);
}
