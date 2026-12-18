"use client";

import { useEffect } from "react";

/**
 * Dans une intégration (iframe), signale sa hauteur à la page hôte, qui peut ajuster le cadre
 * avec le petit script fourni par le générateur de code (/integrer).
 */
export function AutoHeight({ id }: { id: string }) {
  useEffect(() => {
    if (window.parent === window) return;
    const send = () =>
      window.parent.postMessage({ type: "pollutions-plus:hauteur", id, hauteur: Math.ceil(document.documentElement.scrollHeight) }, "*");
    send();
    const ro = new ResizeObserver(send);
    ro.observe(document.body);
    return () => ro.disconnect();
  }, [id]);
  return null;
}
