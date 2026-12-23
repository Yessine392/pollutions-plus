// Protection contre la copie automatique : une seule liste de robots, lue par robots.txt, next.config.ts et les tests.
// Ce que cela arrête : les robots qui s'annoncent, les aspirateurs courants, l'accès direct aux fichiers de /data.
// Ce que cela n'arrête pas : un outil qui se fait passer pour un navigateur, ou une capture d'écran.
import type { Rewrite, RouteHas } from "next/dist/lib/load-custom-routes";

/** Robots d'IA qui s'annoncent dans leur user-agent : entraînement, recherche et lecture à la demande. */
export const ROBOTS_IA = [
  // OpenAI, Anthropic
  "GPTBot",
  "ChatGPT-User",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-User",
  "Claude-SearchBot",
  "Claude-Web",
  "anthropic-ai",
  // Google hors moteur de recherche (Googlebot reste autorisé)
  "Google-CloudVertexBot",
  "Google-Agent",
  "Google-GeminiNotebook",
  "Google-NotebookLM",
  // Autres
  "PerplexityBot",
  "Perplexity-User",
  "meta-externalagent",
  "meta-externalfetcher",
  "meta-webindexer",
  "MistralAI-User",
  "MistralAI-Index",
  "MistralAI-Training",
  "Amazonbot",
  "Amzn-SearchBot",
  "Amzn-User",
  "Bytespider",
  "CCBot",
  "cohere-ai",
  "cohere-training-data-crawler",
  "DeepSeekBot",
  "DuckAssistBot",
  "ExaSearchBot",
  "ExaUser",
  "Diffbot",
  "FirecrawlAgent",
  "TavilyBot",
  "ApifyBot",
  "Crawl4AI",
  "webzio",
  "omgili",
  "ImagesiftBot",
  "img2dataset",
  "AI2Bot",
  "ICC-Crawler",
  "ElevenlabsCrawler",
  "Reflectionbot",
  "YouBot",
  "Timpibot",
  "PanguBot",
] as const;

/** Noms lus seulement dans robots.txt : ils refusent l'IA sans toucher au référencement Google et Apple. */
export const JETONS_IA = ["Google-Extended", "Applebot-Extended"] as const;

/** Aspirateurs de sites et outils de collecte, refusés sur les pages (l'API publique leur reste ouverte). */
export const ASPIRATEURS = [
  "HTTrack",
  "WebCopier",
  "WebZIP",
  "WebReaper",
  "Teleport",
  "SiteSucker",
  "Offline Explorer",
  "Cyotek",
  "Wget",
  "curl",
  "Scrapy",
  "python-requests",
  "python-httpx",
  "aiohttp",
  "HeadlessChrome",
  "PhantomJS",
] as const;

export const REFUS = "/api/refus";

/** Motif insensible à la casse (les règles de Next et de Vercel n'ont pas d'option pour cela). */
export const motif = (noms: readonly string[]) =>
  `.*(?:${noms.map((n) => n.replace(/[a-z]/gi, (c) => `[${c.toUpperCase()}${c.toLowerCase()}]`)).join("|")}).*`;

// En local (développement, tests, captures), rien n'est bloqué. pollutions.localhost, lui, l'est : les tests s'en servent.
const horsLocal: RouteHas[] = [{ type: "host", value: "localhost|[0-9.]+" }];

const REFERENT = "https?://pollutions-plus\\.vercel\\.app(?:/.*)?";
// Le moteur de rendu de Google et de Bing n'envoie pas toujours ces en-têtes : ne pas abîmer le référencement
const MOTEURS = ".*(?:Googlebot|bingbot).*";

export function regles(): Rewrite[] {
  return [
    // robots.txt, tdmrep.json et /licences restent lisibles : c'est là que l'interdiction est écrite
    {
      source: "/:path((?!robots\\.txt$|\\.well-known/|licences$).*)",
      has: [{ type: "header", key: "user-agent", value: motif(ROBOTS_IA) }],
      missing: horsLocal,
      destination: REFUS,
    },
    // Restent ouverts aux outils : API, flux RSS, plan du site, intégrations et images de partage
    {
      source: "/:path((?!api/|rss|robots\\.txt$|sitemap|\\.well-known/|licences$|integrer/|.*opengraph-image).*)",
      has: [{ type: "header", key: "user-agent", value: motif(ASPIRATEURS) }],
      missing: horsLocal,
      destination: REFUS,
    },
    // Fichiers de la carte : seulement demandés par une page du site. Les navigateurs actuels le disent
    // dans Sec-Fetch-Site (qu'une page ne peut pas falsifier) ; les anciens, dans Referer.
    {
      source: "/data/:path*",
      has: [{ type: "header", key: "sec-fetch-site", value: "(?!same-origin$).*" }],
      missing: horsLocal,
      destination: REFUS,
    },
    {
      source: "/data/:path*",
      missing: [
        ...horsLocal,
        { type: "header", key: "sec-fetch-site" },
        { type: "header", key: "referer", value: REFERENT },
        { type: "header", key: "user-agent", value: MOTEURS },
      ],
      destination: REFUS,
    },
  ];
}
