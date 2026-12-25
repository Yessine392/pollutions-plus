"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Couche, Etape, Grille, Rendu } from "@/lib/recit-types";

const RecitMap = dynamic(() => import("./RecitMap"), { ssr: false });

export type Bloc = { etape: Etape; contenu: ReactNode };

/**
 * Récit défilant : la carte reste fixe en arrière-plan, chaque bloc de texte qui passe au centre de l'écran
 * change les calques et le cadrage.
 */
export function Recit({ blocs, couches, grille, rendus, accent = "bg-teal-300" }: { blocs: Bloc[]; couches: Couche[]; grille?: Grille; rendus?: Rendu[]; accent?: string }) {
  const [i, setI] = useState(0);
  const refs = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setI(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="relative">
      <div className="sticky top-0 h-dvh w-full">
        <RecitMap etape={blocs[i].etape} couches={couches} grille={grille} rendus={rendus} />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0b0f17]/80 via-transparent to-transparent" />
        <div className="absolute right-4 top-1/2 hidden -translate-y-1/2 sm:flex flex-col gap-1.5" aria-hidden>
          {blocs.map((_, k) => (
            <span key={k} className={`w-1.5 rounded-full transition-all ${k === i ? `h-6 ${accent}` : "h-1.5 bg-white/30"}`} />
          ))}
        </div>
      </div>
      <div className="relative -mt-[100dvh]">
        {blocs.map((b, k) => (
          <section
            key={k}
            data-i={k}
            ref={(el) => {
              refs.current[k] = el;
            }}
            // sous 1024 px, la carte passe seule entre deux textes : sinon le bloc cacherait le pays entier
            className={`flex min-h-dvh items-end px-5 pb-24 sm:px-10 lg:items-center lg:py-0 ${k ? "pt-[72dvh]" : ""}`}
          >
            <div className={`max-w-md rounded-3xl bg-[#0b0f17]/85 p-6 ring-1 ring-white/10 backdrop-blur-md transition-opacity duration-500 sm:p-8 ${k === i ? "opacity-100" : "opacity-[0.88]"}`}>
              {b.contenu}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
