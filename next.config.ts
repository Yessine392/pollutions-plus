import type { NextConfig } from "next";
import { regles } from "./src/lib/protection.ts";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Les images et les fichiers allégés de la carte sont servis tels quels : aucune page ne les lit côté serveur. Sans
  // cette liste, chaque fonction Vercel les embarque tous et approche la taille maximale (250 Mo).
  outputFileTracingExcludes: {
    "/*": ["public/data/rendus/**", "public/data/carte/**", "public/data/geo/communes/**", "public/data/geo/nappes/**", "public/data/geo/vitrail-*.json", "public/data/geo/brume.webp", "public/data/pollens.json", "public/data/bruit/**", "public/data/feux/**", "public/data/lyon/**"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Robots d'IA, aspirateurs et accès directs à /data refusés avant toute lecture de fichier (src/lib/protection.ts)
  async rewrites() {
    return { beforeFiles: regles(), afterFiles: [], fallback: [] };
  },
  // Fichiers de données statiques : gardés une heure par le navigateur et le CDN, puis servis
  // pendant une journée le temps de revérifier (ils changent au plus une fois par jour).
  // Tuiles des communes : contours fixes, une journée de cache et une semaine de grâce, servies compressées.
  async headers() {
    return [
      // Droits réservés pour la fouille de textes et de données (directive UE 2019/790, art. 4), lisibles par une machine
      {
        source: "/((?!api/v1).*)",
        headers: [
          { key: "tdm-reservation", value: "1" },
          { key: "tdm-policy", value: "https://pollutions-plus.vercel.app/licences" },
          { key: "X-Robots-Tag", value: "noai, noimageai" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      // Le site ne s'affiche pas dans la page d'un autre, sauf les cartes et fiches prévues pour (/integrer/…)
      {
        source: "/((?!integrer/).*)",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
      },
      // Le service worker doit toujours être relu, sinon une ancienne version resterait installée
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      // Intégrations : affichables dans un iframe sur n'importe quel site (médias, associations)
      {
        source: "/integrer/commune/:insee",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
      },
      {
        source: "/integrer/carte",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
      },
      {
        source: "/data/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" },
          // un autre site ne peut pas afficher nos tuiles, et les moteurs n'indexent pas les fichiers bruts
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, noai, noimageai" },
        ],
      },
      {
        source: "/data/geo/:couche(communes|nappes)/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
          { key: "Content-Type", value: "application/x-protobuf" },
          // fichiers déjà compressés par scripts/build_communes_tiles.py et build_nappes_tuiles.py
          { key: "Content-Encoding", value: "gzip" },
        ],
      },
      {
        source: "/data/bruit/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
          { key: "Content-Type", value: "application/x-protobuf" },
          // fichiers déjà compressés par scripts/build_bruit.py
          { key: "Content-Encoding", value: "gzip" },
        ],
      },
      {
        source: "/data/lyon/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
          { key: "Content-Type", value: "application/octet-stream" },
          // fichier déjà compressé par scripts/build_lyon.py
          { key: "Content-Encoding", value: "gzip" },
        ],
      },
    ];
  },
};

export default nextConfig;
