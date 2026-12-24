"use client";

import dynamic from "next/dynamic";

// MapLibre ne tourne que dans le navigateur
export const EmbedMapLoader = dynamic(() => import("./EmbedMap"), {
  ssr: false,
  loading: () => <p data-theme="sombre" className="absolute inset-0 flex items-center justify-center bg-[var(--pp-bg)] text-sm text-white/50">Chargement de la carte…</p>,
});
