import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { SiteNav } from "@/components/usages/SiteNav";

const title = "Que signifie ce chiffre ? Les repères santé des pollutions · Pollutions+";
const description =
  "PFAS, nitrates, pesticides, dioxyde d'azote, radon, sols pollués, eaux de baignade, lumière la nuit, sols artificialisés : d'où viennent les seuils, ce qu'ils protègent, ce qu'ils ne disent pas, avec les sources officielles.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/comprendre" },
  openGraph: { title, description, url: "/comprendre" },
  twitter: { title, description },
};

type Fiche = {
  id: string;
  nom: string;
  tone: string;
  repere: ReactNode;
  sante: ReactNode;
  limites: ReactNode;
  liens: { href: string; label: string }[];
  sources: { href: string; label: string }[];
};

const FICHES: Fiche[] = [
  {
    id: "pfas",
    nom: "PFAS dans l'eau",
    tone: "text-rose-300",
    repere: (
      <>
        <b>0,1 µg/L</b> pour la somme de 20 PFAS dans l&apos;eau du robinet, obligatoire depuis le 1<sup>er</sup> janvier 2026 (directive
        européenne sur l&apos;eau potable). Un microgramme par litre, c&apos;est un millionième de gramme : ces seuils sont très bas parce que
        ces molécules s&apos;accumulent.
      </>
    ),
    sante: (
      <>
        Les PFAS ne se dégradent presque pas et restent des années dans le corps. Plusieurs sont associés à une baisse de la réponse aux
        vaccins, à une hausse du cholestérol et à certains cancers. Le Centre international de recherche sur le cancer a classé le PFOA
        cancérogène pour l&apos;homme en 2023.
      </>
    ),
    limites: (
      <>
        Un dépassement ponctuel n&apos;est pas un danger immédiat : le risque vient d&apos;une exposition longue. Une commune sans mesure
        n&apos;est pas une commune sans PFAS. Les points de nappe sont comparés au même seuil, mais une nappe n&apos;est pas l&apos;eau
        du robinet.
      </>
    ),
    liens: [
      { href: "/recits/pfas", label: "Récit : les polluants éternels" },
      { href: "/?vue=eau&p=pfas", label: "Carte PFAS au robinet" },
    ],
    sources: [
      { href: "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32020L2184", label: "Directive (UE) 2020/2184" },
      { href: "https://www.anses.fr/fr/content/pfas-substances-chimiques-persistantes", label: "Anses, PFAS" },
    ],
  },
  {
    id: "nitrates",
    nom: "Nitrates",
    tone: "text-sky-300",
    repere: (
      <>
        <b>50 mg/L</b> dans l&apos;eau du robinet, valeur reprise de l&apos;Organisation mondiale de la santé. Au-delà de 100 mg/L,
        l&apos;eau est déconseillée à toute la population. Dans les rivières, le site compare aussi à 50 mg/L, seuil au-delà duquel
        l&apos;eau ne peut plus servir à produire de l&apos;eau potable.
      </>
    ),
    sante: (
      <>
        Dans le corps, les nitrates deviennent des nitrites qui gênent le transport de l&apos;oxygène dans le sang. Les nourrissons de
        moins de six mois et les femmes enceintes sont les plus sensibles : entre 50 et 100 mg/L, l&apos;eau leur est déconseillée.
      </>
    ),
    limites: (
      <>
        Pour la nature, 50 mg/L est un seuil très haut : les algues vertes et l&apos;eutrophisation apparaissent bien avant. Le site
        affiche la pire valeur sur 12 mois, qui peut être un pic isolé ; la fiche de votre commune donne aussi la dernière valeur.
      </>
    ),
    liens: [
      { href: "/recits/nitrates", label: "Récit : les nitrates" },
      { href: "/?vue=eau&p=no3", label: "Carte des nitrates au robinet" },
    ],
    sources: [
      { href: "https://www.sante.fr/node/1904335", label: "Sante.fr, eau du robinet et nitrates" },
    ],
  },
  {
    id: "pesticides",
    nom: "Pesticides et glyphosate",
    tone: "text-lime-300",
    repere: (
      <>
        <b>0,1 µg/L</b> par pesticide (et par métabolite « pertinent ») et <b>0,5 µg/L</b> pour la somme, dans l&apos;eau du robinet. Le
        site affiche le total. Pour les rivières (glyphosate, AMPA), il compare à 0,1 µg/L.
      </>
    ),
    sante: (
      <>
        Ces limites ne sont pas des seuils de toxicité : ce sont des seuils de qualité, fixés bas pour que l&apos;eau potable soit presque
        exempte de pesticides. Au-delà, l&apos;Anses fixe pour chaque molécule une valeur sanitaire maximale ; tant qu&apos;elle
        n&apos;est pas atteinte, l&apos;eau reste consommable pendant que l&apos;exploitant corrige. Le glyphosate est classé «
        probablement cancérogène » par le Centre international de recherche sur le cancer, ce que l&apos;agence européenne ne retient pas.
      </>
    ),
    limites: (
      <>
        Les achats de pesticides sont rattachés au code postal de l&apos;acheteur, pas à la parcelle traitée. On ne cherche pas toutes les
        molécules partout : une absence de dépassement dépend aussi de ce qui a été analysé.
      </>
    ),
    liens: [
      { href: "/recits/pesticides", label: "Récit : pesticides et vignobles" },
      { href: "/?vue=territoire&p=pesticides", label: "Carte des achats de pesticides" },
    ],
    sources: [
      { href: "https://www.anses.fr/fr/content/pesticides-dans-eau-du-robinet", label: "Anses, pesticides dans l'eau du robinet" },
    ],
  },
  {
    id: "no2",
    nom: "Dioxyde d'azote (NO₂)",
    tone: "text-teal-300",
    repere: (
      <>
        L&apos;OMS recommande de ne pas dépasser <b>10 µg/m³</b> en moyenne sur l&apos;année. La limite européenne est de 40 µg/m³ et
        passera à <b>20 µg/m³</b> en 2030. Le satellite, lui, mesure une quantité dans toute la basse atmosphère (la troposphère), en µmol/m² : on
        ne peut pas la comparer directement à ces seuils, seulement d&apos;un endroit à l&apos;autre.
      </>
    ),
    sante: (
      <>
        Le NO₂ irrite les voies respiratoires et aggrave l&apos;asthme, surtout chez les enfants. Santé publique France lui attribue environ
        7 000 décès par an en France métropolitaine (période 2016-2019), en plus des 40 000 attribués aux particules fines.
      </>
    ),
    limites: (
      <>
        Au bord d&apos;une grande route, l&apos;exposition peut être bien plus forte que la moyenne d&apos;un quartier. Les valeurs heure par
        heure de la vue Air sont des modèles de prévision ; les stations de mesure font foi.
      </>
    ),
    liens: [
      { href: "/recits/air-no2", label: "Récit : ce que voit le satellite" },
      { href: "/?vue=air", label: "Carte de l'air" },
    ],
    sources: [
      {
        href: "https://www.santepubliquefrance.fr/les-actualites/2021/journee-nationale-de-la-qualite-de-l-air-2021",
        label: "Santé publique France, 2021",
      },
      {
        href: "https://www.eea.europa.eu/en/analysis/publications/air-quality-status-report-2025/benchmark-analysis-against-the-standards-in-the-revised-directive-eu-2024-2881",
        label: "AEE, directive (UE) 2024/2881",
      },
      { href: "https://www.who.int/publications/i/item/9789240034228", label: "OMS, lignes directrices 2021" },
    ],
  },
  {
    id: "radon",
    nom: "Radon",
    tone: "text-violet-300",
    repere: (
      <>
        Chaque commune est classée en <b>catégorie 1, 2 ou 3</b> selon le potentiel des sols à émettre du radon. Dans un logement, le
        niveau de référence est de <b>300 Bq/m³</b> en moyenne annuelle ; l&apos;OMS conseille de viser 100 Bq/m³.
      </>
    ),
    sante: (
      <>
        Ce gaz radioactif naturel est la deuxième cause de cancer du poumon après le tabac : environ 3 000 décès par an en France, et le
        risque est bien plus fort chez les fumeurs.
      </>
    ),
    limites: (
      <>
        La catégorie dit ce que peut le sol, pas ce qu&apos;il y a dans votre maison. Seule une mesure chez vous, en hiver et sur deux mois,
        donne la réponse. Aérer et étanchéifier le sous-sol suffit souvent.
      </>
    ),
    liens: [{ href: "/?vue=territoire&p=radon", label: "Carte du potentiel radon" }],
    sources: [
      {
        href: "https://recherche-expertise.asnr.fr/sites/default/files/documents/connaissances/environnement/expertises-radioactivite-naturelle/radon/irsn_livret_radon.pdf",
        label: "IRSN (ASNR), livret radon",
      },
      { href: "https://www.who.int/fr/news-room/fact-sheets/detail/radon-and-health", label: "OMS, radon et santé" },
    ],
  },
  {
    id: "sols",
    nom: "Sols pollués et anciens sites industriels",
    tone: "text-amber-300",
    repere: (
      <>
        Trois inventaires : les <b>anciens sites</b> (CASIAS, des activités passées qui ont pu polluer), les <b>sites pollués</b> suivis
        par l&apos;administration (ex-BASOL) et les <b>secteurs d&apos;information sur les sols</b> (SIS), où une étude de sol est imposée
        avant tout projet.
      </>
    ),
    sante: (
      <>
        Hydrocarbures, métaux, solvants : le risque vient surtout du contact avec la terre (enfants), des légumes cultivés sur place et des
        vapeurs qui remontent dans les bâtiments. Il dépend de l&apos;usage du terrain bien plus que de la seule présence d&apos;un polluant.
      </>
    ),
    limites: (
      <>
        Un ancien site recensé n&apos;est pas forcément pollué. À l&apos;inverse, l&apos;inventaire est incomplet : beaucoup
        d&apos;activités anciennes n&apos;y figurent pas. Avant d&apos;acheter ou de cultiver, consultez Géorisques à l&apos;adresse.
      </>
    ),
    liens: [
      { href: "/recits/friches", label: "Récit : le sol se souvient" },
      { href: "/?vue=territoire&p=casias", label: "Carte des anciens sites" },
    ],
    sources: [{ href: "https://www.georisques.gouv.fr", label: "Géorisques" }],
  },
  {
    id: "baignade",
    nom: "Eaux de baignade",
    tone: "text-cyan-300",
    repere: (
      <>
        Chaque site reçoit une classe : <b>excellente, bonne, suffisante ou insuffisante</b>, d&apos;après les analyses de bactéries
        d&apos;origine fécale (E. coli, entérocoques) des quatre dernières saisons, selon la directive européenne de 2006.
      </>
    ),
    sante: (
      <>
        Une eau contaminée peut donner gastro-entérites, otites ou infections de la peau. Le risque monte après de fortes pluies, quand les
        réseaux d&apos;eaux usées débordent.
      </>
    ),
    limites: (
      <>
        La classe résume plusieurs années ; une fermeture temporaire peut tomber sur un site bien classé. Consultez l&apos;affichage sur
        place le jour de la baignade.
      </>
    ),
    liens: [{ href: "/?vue=territoire&p=baignade", label: "Carte des sites de baignade" }],
    sources: [{ href: "https://baignades.sante.gouv.fr", label: "Ministère de la Santé, baignades" }],
  },
  {
    id: "lumiere",
    nom: "Lumière la nuit",
    tone: "text-yellow-200",
    repere: (
      <>
        Il n&apos;existe pas de seuil à ne pas dépasser. Le site montre la lumière que chaque commune envoie vers le ciel, mesurée par le
        satellite VIIRS en nanowatts par cm² et par stéradian : c&apos;est utile pour comparer des lieux et des années. L&apos;arrêté du
        27 décembre 2018 encadre, lui, les horaires et les couleurs de l&apos;éclairage extérieur.
      </>
    ),
    sante: (
      <>
        La lumière du soir et de la nuit, surtout quand elle est riche en bleu, dérègle l&apos;horloge biologique et le sommeil : l&apos;Anses
        juge cet effet avéré. Elle perturbe aussi les animaux : 64 % des invertébrés et 28 % des vertébrés vivent au moins en partie la nuit.
      </>
    ),
    limites: (
      <>
        Le satellite passe en cœur de nuit et ne voit pas la lumière bleue des LED blanches. Une baisse vue du ciel peut donc venir
        d&apos;une extinction, mais aussi en partie d&apos;un changement d&apos;ampoules. L&apos;éclairage du soir lui échappe.
      </>
    ),
    liens: [
      { href: "/recits/nuit", label: "Récit : la nuit revient" },
      { href: "/?vue=territoire&p=lumiere", label: "Carte de la lumière la nuit" },
    ],
    sources: [
      { href: "https://www.cerema.fr/fr/actualites/extinction-eclairage-public-nouvelles-donnees-2024-2025", label: "Cerema, extinction de l'éclairage public" },
      { href: "https://sante.gouv.fr/effets-sur-la-sante-de-lexposition-la-lumiere-bleue", label: "Ministère de la Santé, lumière bleue" },
      { href: "https://www.trameverteetbleue.fr/vie-tvb/actualites/biodiversite-nocturne-et-trame-noire-dans-les-abc-resultats-de-lenquete", label: "Trame verte et bleue, biodiversité nocturne" },
    ],
  },
  {
    id: "artif",
    nom: "Sols artificialisés",
    tone: "text-orange-300",
    repere: (
      <>
        La loi Climat et résilience de 2021 demande de <b>diviser par deux</b> la consommation d&apos;espaces naturels, agricoles et
        forestiers entre 2021 et 2031, par rapport aux dix années précédentes, puis <b>zéro artificialisation nette en 2050</b>.
      </>
    ),
    sante: (
      <>
        Un sol imperméable n&apos;absorbe plus la pluie, ce qui aggrave ruissellement et inondations. Il stocke moins de carbone, et la vie
        qu&apos;il abritait disparaît.
      </>
    ),
    limites: (
      <>
        Un espace « consommé » n&apos;est pas entièrement bétonné : le jardin d&apos;un lotissement en fait partie, une centrale solaire au
        sol aussi. La part artificialisée et la part imperméable sont des mesures différentes, faites par l&apos;IGN à partir de photos
        aériennes.
      </>
    ),
    liens: [
      { href: "/recits/sols", label: "Récit : des champs aux villes" },
      { href: "/?vue=territoire&p=artif", label: "Carte des sols consommés" },
    ],
    sources: [
      { href: "https://www.ecologie.gouv.fr/politiques-publiques/artificialisation-sols", label: "Ministère de la Transition écologique" },
      { href: "https://artificialisation.developpement-durable.gouv.fr/", label: "Portail de l'artificialisation" },
    ],
  },
  {
    id: "indice",
    nom: "L'indice Pollutions+ (A à E)",
    tone: "text-white",
    repere: (
      <>
        Deux domaines notés de A (le moins exposé) à E : l&apos;<b>eau du robinet</b>, comparée aux limites de qualité, et l&apos;<b>air</b>,
        comparé aux recommandations de l&apos;OMS et aux limites européennes. La lettre de la commune est celle du domaine le plus
        défavorable : un bon résultat ne compense pas un dépassement.
      </>
    ),
    sante: <>Ce n&apos;est pas un indicateur de risque sanitaire : c&apos;est un résumé pour comparer et savoir où regarder de plus près.</>,
    limites: (
      <>
        Sans station de mesure de l&apos;air assez proche, la note ne repose que sur l&apos;eau : elle est alors provisoire et sa lettre
        s&apos;affiche en pointillés. L&apos;industrie, les sols, le radon et la rivière la plus proche sont donnés à côté, sans entrer dans la
        note.
      </>
    ),
    liens: [{ href: "/methode/indice", label: "La méthode de l'indice" }],
    sources: [],
  },
];

export default function Page() {
  return (
    <main id="contenu" className="min-h-dvh overflow-y-auto bg-[var(--pp-bg)] px-5 py-6 text-white sm:px-10">
      <div className="mx-auto max-w-3xl">
        <SiteNav current="/comprendre" />
        <header className="mb-10">
          <p className="text-[11px] uppercase tracking-[0.2em] text-teal-300/80">Comprendre</p>
          <h1 className="pp-display mt-2 text-5xl tracking-tight sm:text-6xl">Que signifie ce chiffre ?</h1>
          <p className="mt-4 text-white/65">
            Un seuil n&apos;est pas une frontière entre le sain et le toxique. Certains sont fixés pour protéger la santé, d&apos;autres pour
            garder une eau presque pure, d&apos;autres encore n&apos;existent pas. Voici, pour chaque polluant suivi sur le site, le repère
            utilisé, ce qu&apos;il protège et ce qu&apos;il ne dit pas.
          </p>
          <nav className="mt-6 flex flex-wrap gap-2 text-sm" aria-label="Sommaire">
            {FICHES.map((f) => (
              <a key={f.id} href={`#${f.id}`} className="rounded-full bg-white/5 px-3 py-1 text-white/70 ring-1 ring-white/10 hover:bg-white/10 hover:text-white">
                {f.nom}
              </a>
            ))}
          </nav>
        </header>
        <div className="space-y-6">
          {FICHES.map((f) => (
            <section key={f.id} id={f.id} aria-labelledby={`t-${f.id}`} className="scroll-mt-6 rounded-3xl bg-white/[0.04] p-6 ring-1 ring-white/10">
              <h2 id={`t-${f.id}`} className={`text-2xl font-semibold tracking-tight ${f.tone}`}>
                {f.nom}
              </h2>
              <dl className="mt-4 space-y-4 text-[15px] leading-relaxed">
                <div>
                  <dt className="text-xs uppercase tracking-[0.15em] text-white/45">Le repère</dt>
                  <dd className="mt-1 text-white/80">{f.repere}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.15em] text-white/45">Pour la santé</dt>
                  <dd className="mt-1 text-white/80">{f.sante}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.15em] text-white/45">Ce que le chiffre ne dit pas</dt>
                  <dd className="mt-1 text-white/70">{f.limites}</dd>
                </div>
              </dl>
              <div className="mt-5 flex flex-wrap gap-2 text-sm">
                {f.liens.map((l) => (
                  <Link key={l.href} href={l.href} className="rounded-full bg-white/10 px-3 py-1 text-white/85 ring-1 ring-white/10 hover:bg-white/15">
                    {l.label} →
                  </Link>
                ))}
              </div>
              {f.sources.length > 0 && (
                <p className="mt-4 text-xs text-white/45">
                  Sources :{" "}
                  {f.sources.map((s, k) => (
                    <span key={s.href}>
                      {k > 0 && " · "}
                      <a href={s.href} className="underline underline-offset-2 hover:text-white" rel="noopener" target="_blank">
                        {s.label}
                      </a>
                    </span>
                  ))}
                </p>
              )}
            </section>
          ))}
        </div>
        <p className="mt-10 pb-10 text-xs text-white/40">
          Ces repères résument des textes officiels et ne remplacent pas un avis médical. En cas de doute sur l&apos;eau de votre commune,
          l&apos;ARS et votre mairie publient les résultats complets du contrôle sanitaire.
        </p>
      </div>
    </main>
  );
}
