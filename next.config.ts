import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Fichiers de données statiques : gardés une heure par le navigateur et le CDN, puis servis
  // pendant une journée le temps de revérifier (ils changent au plus une fois par jour).
  // Tuiles des communes : contours fixes, une journée de cache et une semaine de grâce, servies compressées.
  async headers() {
    return [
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
        headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" }],
      },
      {
        source: "/data/geo/communes/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
          { key: "Content-Type", value: "application/x-protobuf" },
          // fichiers déjà compressés par scripts/build_communes_tiles.py
          { key: "Content-Encoding", value: "gzip" },
        ],
      },
    ];
  },
};

export default nextConfig;
