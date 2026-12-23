"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

/** Relit les chiffres à la demande, et chaque minute tant que l'onglet est visible. */
export function Rafraichir() {
  const router = useRouter();
  const [attente, start] = useTransition();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    return () => clearInterval(t);
  }, [router]);
  return (
    <button onClick={() => start(() => router.refresh())} disabled={attente} className="pp-chip">
      {attente ? "Lecture…" : "Actualiser"}
    </button>
  );
}
