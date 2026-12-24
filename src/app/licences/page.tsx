import type { Metadata } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/usages/SiteNav";
import { CopyCode } from "@/components/diffusion/CopyCode";
import { LICENCES, SOURCES, attribution, type LicenceId, type SourceId } from "@/lib/sources";

export const metadata: Metadata = {
  title: "Sources, licences et réutilisation des données · Pollutions+",
  description:
    "Les licences des données affichées par Pollutions+ (Licence Ouverte 2.0, ODbL, Copernicus, CC BY 4.0) et la façon de les citer quand vous les réutilisez.",
  alternates: { canonical: "/licences" },
};

const ORDRE = Object.keys(LICENCES) as LicenceId[];

export default function Page() {
  const ids = Object.keys(SOURCES) as SourceId[];
  return (
    <main id="contenu" className="pp-page min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-10 text-white sm:px-10">
      <div className="mx-auto max-w-3xl">
        <SiteNav current="/licences" />
        <p className="text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Réutilisation</p>
        <h1 className="mt-1 pp-display text-[2.6rem] leading-[1.05] sm:text-5xl">Sources et licences</h1>
        <p className="mt-4 max-w-2xl text-white/65">
          Pollutions+ n&apos;invente aucune donnée : tout vient de producteurs publics et de projets ouverts comme OpenStreetMap, presque
          toujours sous une licence ouverte. Les exceptions sont indiquées : la base ARIA et certaines images satellite sont réservées aux
          usages non commerciaux. Vous pouvez reprendre nos chiffres, notre API et nos cartes à intégrer, y compris dans un média ou un rapport, à condition de
          citer les sources. Voici lesquelles et comment. Le site lui-même, son code et ses visuels sont protégés.
        </p>

        <section id="droits" className="mt-10 rounded-3xl bg-white/5 p-5 ring-1 ring-white/10">
          <h2 className="text-xl font-semibold">Ce qui est protégé</h2>
          <p className="mt-2 text-sm leading-relaxed text-white/65">
            © Pollutions+, tous droits réservés : le design, les textes, le code, les rendus en volume des cartes et leurs animations. Les
            copier, les republier ou en tirer un autre site demande un accord écrit. Restent libres les données publiques, chacune sous sa
            licence indiquée plus bas, et le code repris d&apos;autres projets, sous la sienne.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-white/65">
            <strong className="text-white">Robots et IA.</strong> La fouille de textes et de données de ce site est réservée (article 4 de la
            directive (UE) 2019/790, article L.122-5-3 du code de la propriété intellectuelle) : pas de collecte pour entraîner ou alimenter
            un modèle d&apos;intelligence artificielle. Cette réserve ne porte pas sur l&apos;API publique.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-white/65">
            <strong className="text-white">Une carte dans un article ?</strong> Utilisez les{" "}
            <Link href="/integrer" className="text-teal-300 hover:text-teal-200">
              cartes et fiches à intégrer
            </Link>
            , faites pour cela.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="mb-3 text-xl font-semibold">Comment citer</h2>
          <p className="mb-3 text-sm text-white/60">Sous un graphique, une carte ou un chiffre repris d&apos;une fiche commune :</p>
          <CopyCode code={`Source : ${attribution(["eau", "rivieres", "industrie", "sols"])}. Données de [mois année].`} />
          <p className="mb-3 mt-5 text-sm text-white/60">Si vous utilisez le nombre de data centers ou les contours des parcs (OpenStreetMap) :</p>
          <CopyCode code="© les contributeurs d'OpenStreetMap (ODbL), via Pollutions+" />
          <p className="mb-3 mt-5 text-sm text-white/60">
            Si vous reprenez les accidents industriels de la vue Industrie (base ARIA) : leur réutilisation n&apos;est permise que pour un
            usage non commercial.
          </p>
          <CopyCode code="BARPI, base ARIA (ministère de la Transition écologique), via Pollutions+" />
          <p className="mt-4 text-sm text-white/60">
            Chaque réponse de l&apos;<Link href="/api" className="text-teal-300 hover:text-teal-200">API</Link> contient sa propre mention dans
            <code className="mx-1 font-mono text-teal-200">_meta.attribution</code>, et les{" "}
            <Link href="/integrer" className="text-teal-300 hover:text-teal-200">
              cartes intégrables
            </Link>{" "}
            l&apos;affichent d&apos;elles-mêmes.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="mb-4 text-xl font-semibold">Les licences</h2>
          <div className="space-y-3">
            {ORDRE.map((l) => {
              const srcs = ids.filter((id) => SOURCES[id].licence === l);
              return (
                <article key={l} className={`rounded-3xl p-5 ring-1 ${l === "odbl" ? "bg-violet-400/[0.06] ring-violet-300/20" : "bg-white/5 ring-white/10"}`}>
                  <h3 className="font-semibold">
                    <a href={LICENCES[l].url} target="_blank" rel="noreferrer" className="hover:text-teal-200">
                      {LICENCES[l].nom} ↗
                    </a>
                  </h3>
                  <p className="mt-1 text-sm text-white/65">{LICENCES[l].obligations}</p>
                  <p className="mt-2 text-xs text-white/50">Concerne : {srcs.map((id) => SOURCES[id].titre.toLowerCase()).join(", ")}.</p>
                </article>
              );
            })}
          </div>
          <p className="mt-4 text-sm leading-relaxed text-white/60">
            <strong className="text-white">Le cas de l&apos;ODbL.</strong> Les data centers et les parcs viennent d&apos;OpenStreetMap. La
            licence ODbL est « à partage identique » : si vous extrayez ces données (par l&apos;API ou les exports) pour constituer et
            rediffuser votre propre base, celle-ci doit rester sous ODbL et citer OpenStreetMap. Une simple carte ou un chiffre cité dans un
            article (une « production ») peut être publié sous la licence de votre choix, avec la mention.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="mb-4 text-xl font-semibold">Toutes les sources</h2>
          <ul className="divide-y divide-white/10 rounded-3xl bg-white/5 ring-1 ring-white/10">
            {ids.map((id) => {
              const s = SOURCES[id];
              return (
                <li key={id} className="px-5 py-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <a href={s.url} target="_blank" rel="noreferrer" className="font-medium hover:text-teal-200">
                      {s.titre}
                    </a>
                    <span className="text-xs text-white/50">{LICENCES[s.licence].nom}</span>
                  </div>
                  <p className="text-sm text-white/55">{s.producteur}</p>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-sm text-white/55">
            Dates de mise à jour et contrôles de chaque jeu :{" "}
            <Link href="/donnees" className="text-teal-300 hover:text-teal-200">
              État des données
            </Link>
            . Version lisible par une machine :{" "}
            <a href="/api/v1/sources" className="text-teal-300 hover:text-teal-200">
              /api/v1/sources
            </a>
            .
          </p>
        </section>

        <section className="mt-12 text-sm leading-relaxed text-white/60">
          <h2 className="mb-2 text-xl font-semibold text-white">Sources écartées</h2>
          <p>
            Certaines sources populaires ne sont pas utilisées parce que leur licence interdit la mise en cache ou la rediffusion (indices
            de qualité de l&apos;air de WAQI ou IQAir), ou n&apos;autorise pas un usage libre (recensements sous CC BY-NC). Pollutions+ les
            écarte. Deux sources réservées aux usages non commerciaux restent affichées et signalées comme telles : les accidents de la base
            ARIA et les mosaïques Sentinel-2 d&apos;EOX. L&apos;API gratuite d&apos;Open-Meteo est elle aussi réservée à un usage non
            commercial ; ses données, elles, sont sous CC BY 4.0.
          </p>
        </section>

        <section className="mt-12 text-sm leading-relaxed text-white/60">
          <h2 className="mb-2 text-xl font-semibold text-white">Code repris</h2>
          <p>
            Les lignes de courant du vent, le matériau lumineux des rivières qui s&apos;écoulent, la table de couleurs par bandes du champ
            continu, et dans la vue satellite d&apos;un site le séparateur avant / après, la recherche des photos de rue Panoramax et le
            catalogue des images Sentinel-2 / Landsat récentes reprennent, adaptés à la carte, des parties du code de{" "}
            <a href="https://github.com/bilawalsidhu/gods-eye-view" className="underline decoration-white/30 hover:text-white">
              God&apos;s Eye View
            </a>{" "}
            (licence MIT, © 2026 Bilawal Sidhu). Aucune donnée de ce projet n&apos;est reprise.
          </p>
        </section>

        <section className="mt-12 text-sm leading-relaxed text-white/60">
          <h2 className="mb-2 text-xl font-semibold text-white">Images satellite et fonds de carte</h2>
          <p>
            Les images sont lues directement chez leurs producteurs, à l&apos;affichage, sans copie sur ce site : orthophotographies de
            l&apos;IGN (Géoplateforme, Licence Ouverte 2.0), imagerie et archives Wayback d&apos;Esri (Esri, Vantor, Earthstar
            Geographics et la communauté des utilisateurs SIG, conditions d&apos;Esri), mosaïques EOxCloudless d&apos;EOX (CC BY-NC-SA 4.0,
            usage non commercial, données Copernicus Sentinel modifiées), images HLS
            de la NASA (GIBS, données Copernicus Sentinel-2 et Landsat), bâtiments de la BD TOPO (IGN), photos de rue Panoramax (licence
            indiquée sur chaque photo), photos Wikimedia Commons (auteur et licence sur chaque photo) et webcams fournies par Windy.com.
          </p>
          <p className="mt-2">
            Les autres fonds au choix gardent la mention de leur auteur sur la carte : Plan IGN, cartes d&apos;état-major et de Cassini (IGN,
            BnF), OSM France et OpenTopoMap (© les contributeurs d&apos;OpenStreetMap, style OpenTopoMap sous CC BY-SA), carte géologique du
            BRGM, Corine Land Cover (Copernicus), Terrain Light (EOX) et Black Marble (NASA).
          </p>
        </section>
      </div>
    </main>
  );
}
