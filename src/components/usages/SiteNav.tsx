import Link from "next/link";

const LINKS = [
  { href: "/", label: "Carte" },
  { href: "/ma-commune", label: "Ma commune" },
  { href: "/mes-lieux", label: "Mes lieux" },
  { href: "/comparer", label: "Comparer" },
  { href: "/classements", label: "Classements" },
  { href: "/tendances", label: "Tendances" },
  { href: "/territoires", label: "Territoires" },
  { href: "/visualisations", label: "Visualisations" },
  { href: "/recits", label: "Récits" },
  { href: "/comprendre", label: "Comprendre" },
  { href: "/integrer", label: "Intégrer" },
  { href: "/api", label: "API" },
];

/** Barre de navigation des pages éditoriales (hors carte). */
export function SiteNav({ current }: { current?: string }) {
  return (
    <nav className="mb-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm print:hidden" aria-label="Navigation principale">
      <Link href="/" className="mr-2 text-lg font-semibold tracking-tight text-white">
        Pollutions<span className="text-teal-300">+</span>
      </Link>
      {LINKS.slice(1).map((l) => {
        const on = current === l.href || (l.href === "/recits" && !!current?.startsWith("/recits/"));
        return (
        <Link
          key={l.href}
          href={l.href}
          aria-current={current === l.href ? "page" : undefined}
          className={on ? "text-teal-300" : "text-white/55 hover:text-white"}
        >
          {l.label}
        </Link>
        );
      })}
      <Link href="/" className="ml-auto rounded-full bg-white/10 px-3 py-1 text-white/80 ring-1 ring-white/10 hover:bg-white/15">
        Ouvrir la carte →
      </Link>
    </nav>
  );
}
