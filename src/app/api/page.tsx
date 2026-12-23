import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/usages/SiteNav";
import { ApiTry } from "@/components/diffusion/ApiTry";
import { CopyCode } from "@/components/diffusion/CopyCode";
import { ENDPOINTS } from "@/lib/openapi";
import { API_VERSION } from "@/lib/api";

export const metadata: Metadata = {
  title: "API publique : les données de pollution par commune, en JSON · Pollutions+",
  description:
    "Une API ouverte, gratuite et sans clé pour réutiliser les données de Pollutions+ : eau du robinet (PFAS, nitrates, pesticides), rivières, industrie, sols pollués, indice par commune et par département.",
  alternates: { canonical: "/api" },
  openGraph: { title: "API publique Pollutions+", description: "Les données de pollution des 35 000 communes françaises, en JSON, sans clé.", url: "/api" },
};

const BASE = "https://pollutions-plus.vercel.app";

const JS = `const r = await fetch("${BASE}/api/v1/communes/69123");
const lyon = await r.json();

console.log(lyon.indice.score, lyon.indice.note);       // 0 à 100, A à E
console.log(lyon.eau_du_robinet.pfas?.max_12_mois);     // µg/L
console.log(lyon._meta.attribution);                    // mention à afficher`;

const PY = `import requests

r = requests.get("${BASE}/api/v1/eau/pfas", params={"depasse": 1})
d = r.json()
for code, nom, lon, lat, mx, *_ in d["communes"]:
    print(nom, mx, d["unite"])`;

const CURL = `curl "${BASE}/api/v1/communes?q=grenoble&pretty=1"`;

export default function Page() {
  return (
    <main id="contenu" className="pp-page min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-10 text-white sm:px-10">
      <div className="mx-auto max-w-3xl">
        <SiteNav current="/api" />
        <p className="text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Pour les développeurs, journalistes et chercheurs</p>
        <h1 className="mt-1 pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">API publique</h1>
        <p className="mt-4 max-w-2xl text-white/65">
          Toutes les données de Pollutions+, commune par commune, en JSON. Gratuite, <strong className="text-white">sans clé ni inscription</strong>,
          ouverte à tous les sites (CORS) et mise en cache une heure. Les chiffres sont exactement ceux du site : ils viennent des mêmes fichiers,
          mis à jour chaque mois depuis les sources officielles.
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-sm">
          <a href="/api/v1/openapi.json" className="rounded-full bg-white/10 px-3.5 py-1.5 ring-1 ring-white/10 hover:bg-white/15">
            Spécification OpenAPI 3.1
          </a>
          <a href="/api/v1" className="rounded-full bg-white/10 px-3.5 py-1.5 ring-1 ring-white/10 hover:bg-white/15">
            Index de l&apos;API
          </a>
          <Link href="/integrer" className="rounded-full bg-white/10 px-3.5 py-1.5 ring-1 ring-white/10 hover:bg-white/15">
            Pas développeur ? Intégrer une carte →
          </Link>
        </div>

        <section className="mt-10">
          <h2 className="mb-3 text-xl font-semibold">Démarrer en une ligne</h2>
          <CopyCode code={CURL} />
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-medium text-white/70">JavaScript</h3>
              <CopyCode code={JS} />
            </div>
            <div>
              <h3 className="mb-2 text-sm font-medium text-white/70">Python</h3>
              <CopyCode code={PY} />
            </div>
          </div>
        </section>

        <section className="mt-12">
          <h2 className="mb-1 text-xl font-semibold">Les routes</h2>
          <p className="mb-5 text-sm text-white/55">Version {API_VERSION}. Ajoutez ?pretty=1 à n&apos;importe quelle route pour un JSON indenté.</p>
          <div className="space-y-4">
            {ENDPOINTS.map((e) => (
              <article key={e.path} className="rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="rounded-md bg-teal-300/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-teal-200">GET</span>
                  <code className="font-mono text-sm text-white">{e.path}</code>
                </div>
                <h3 className="mt-2 font-medium">{e.titre}</h3>
                <p className="mt-1 text-sm text-white/60">{e.description}</p>
                {e.params.length > 0 && (
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                    {e.params.map((p) => (
                      <div key={p.nom} className="contents">
                        <dt className="font-mono text-xs text-teal-200/90">
                          {p.nom} <span className="font-sans text-white/60">({p.ou})</span>
                        </dt>
                        <dd className="text-white/65">{p.desc}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <p className="mt-3 font-mono text-xs text-white/60">{e.exemple}</p>
                <ApiTry url={e.exemple} />
              </article>
            ))}
          </div>
        </section>

        <section className="mt-12 rounded-3xl bg-amber-300/[0.06] p-6 ring-1 ring-amber-200/20">
          <h2 className="text-xl font-semibold">Réutilisation : ce qu&apos;il faut citer</h2>
          <p className="mt-2 text-sm leading-relaxed text-white/70">
            Les données viennent de producteurs publics (Licence Ouverte 2.0) et, pour les data centers et les parcs, d&apos;OpenStreetMap
            (ODbL). Chaque réponse contient un bloc <code className="font-mono text-teal-200">_meta</code> avec la liste des sources, leurs
            licences et une mention <code className="font-mono text-teal-200">_meta.attribution</code> prête à afficher. Reprenez-la avec la
            date des données. Si vous rediffusez une base qui contient des données OpenStreetMap, elle doit rester sous ODbL.
          </p>
          <Link href="/licences" className="mt-3 inline-block text-sm text-teal-300 hover:text-teal-200">
            Toutes les sources et leurs licences →
          </Link>
        </section>

        <section className="mt-12 space-y-3 text-sm leading-relaxed text-white/65">
          <h2 className="text-xl font-semibold text-white">Bon à savoir</h2>
          <p>
            <strong className="text-white">Fraîcheur.</strong> Les données sont reconstruites chaque mois (le 5 pour l&apos;eau, le 6 pour
            l&apos;industrie, le 7 pour les rivières). La date de chaque jeu est sur la page{" "}
            <Link href="/donnees" className="underline decoration-white/30 hover:decoration-white">
              État des données
            </Link>
            .
          </p>
          <p>
            <strong className="text-white">Codes INSEE.</strong> Paris, Lyon et Marseille sont servies comme une seule commune (75056, 69123,
            13055), comme dans le contrôle sanitaire de l&apos;eau.
          </p>
          <p>
            <strong className="text-white">Limites.</strong> Pas de clé, mais merci de garder un rythme raisonnable et de mettre en cache de votre
            côté : les données ne changent qu&apos;une fois par mois. Pour tout télécharger d&apos;un coup, les fichiers bruts sont aussi dans{" "}
            <a href="https://github.com/yessine392/pollutions-plus/tree/main/public/data" className="underline decoration-white/30 hover:decoration-white">
              le dépôt public
            </a>
            .
          </p>
        </section>
      </div>
    </main>
  );
}
