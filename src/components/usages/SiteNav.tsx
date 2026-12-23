import Link from "next/link";
import { SECTIONS } from "@/lib/parcours";
import ThemeToggle from "@/components/theme/ThemeToggle";
import { themeDePage } from "@/lib/theme";
import { RetourCarte } from "./RetourCarte";

// Liens visibles directement sur grand écran ; le reste est dans « Tout le site ».
const VISIBLES = ["/ma-commune", "/comparer", "/classements", "/recits", "/visualisations", "/tendances"];
const TOUS = SECTIONS.flatMap((s) => s.liens);

const estCourant = (href: string, current?: string) => !!current && (current === href || current.startsWith(`${href}/`));

/**
 * Barre de navigation des pages hors carte. La carte reste le centre du parcours :
 * le bouton blanc y ramène toujours, à la vue exacte qu'on a quittée.
 */
export function SiteNav({ current }: { current?: string }) {
  return (
    <nav className="relative z-30 mb-8 flex flex-wrap items-center gap-x-4 gap-y-3 text-sm print:hidden" aria-label="Navigation principale">
      <Link href="/" className="pp-display mr-1 text-[1.4rem] leading-none text-white">
        Pollutions<span className="text-teal-300">+</span>
      </Link>
      <RetourCarte className="max-sm:order-last max-sm:mt-1.5 max-sm:w-full max-sm:justify-center max-sm:py-2.5" />
      <ul className="hidden flex-wrap items-center gap-x-4 gap-y-2 lg:flex">
        {VISIBLES.map((href) => {
          const l = TOUS.find((x) => x.href === href)!;
          const on = estCourant(href, current);
          return (
            <li key={href}>
              <Link href={href} aria-current={current === href ? "page" : undefined} className={on ? "text-teal-300" : "text-white/60 hover:text-white"}>
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="ml-auto flex items-center gap-2 max-sm:absolute max-sm:right-0 max-sm:top-0">
        {/* pas de bouton là où la page reste foncée (récits) : il ne changerait rien à l'écran */}
        {themeDePage(current ?? "", "papier") === "papier" && <ThemeToggle />}
        <details className="pp-menu group relative">
          <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-white/85 ring-1 ring-white/10 hover:bg-white/15 [&::-webkit-details-marker]:hidden">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h10" />
            </svg>
            <span>
              <span className="lg:hidden">Menu</span>
              <span className="hidden lg:inline">Tout le site</span>
            </span>
          </summary>
          <div className="glass pp-fade absolute! bg-[var(--pp-bg-2)]! right-0 top-full z-40 mt-2 grid w-[min(calc(100vw-2.5rem),40rem)] gap-x-6 gap-y-5 rounded-3xl p-5 sm:grid-cols-2">
            {SECTIONS.map((s) => (
              <div key={s.titre}>
                <p className="pp-eyebrow">{s.titre}</p>
                <ul className="mt-2 space-y-1">
                  {s.liens.map((l) => (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        aria-current={current === l.href ? "page" : undefined}
                        className={`block rounded-xl px-2.5 py-1.5 -mx-2.5 hover:bg-white/5 ${estCourant(l.href, current) ? "text-teal-300" : "text-white"}`}
                      >
                        {l.label}
                        {l.note && <span className="block text-xs text-white/50">{l.note}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      </div>
    </nav>
  );
}
