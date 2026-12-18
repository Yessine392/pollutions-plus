import Link from "next/link";

export const SITE = "https://pollutions-plus.vercel.app";

/** Données structurées schema.org, échappées pour être insérées sans risque. */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export type Crumb = { nom: string; href: string };

/** Fil d'Ariane visible + son équivalent BreadcrumbList pour les moteurs. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <>
      <nav aria-label="Fil d'Ariane" className="text-sm text-white/60">
        <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          {items.map((c, i) => (
            <li key={c.href} className="flex items-center gap-1.5">
              {i > 0 && <span aria-hidden="true">›</span>}
              {i === items.length - 1 ? (
                <span aria-current="page" className="text-white/80">
                  {c.nom}
                </span>
              ) : (
                <Link href={c.href} className="hover:text-white">
                  {i === 0 ? (
                    <>
                      Pollutions<span className="text-teal-300">+</span>
                    </>
                  ) : (
                    c.nom
                  )}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: items.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.nom, item: `${SITE}${c.href}` })),
        }}
      />
    </>
  );
}
