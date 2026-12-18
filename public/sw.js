// Pollutions+ : service worker minimal.
// - Pages : réseau d'abord, copie en cache pour rouvrir l'appli hors connexion.
// - Fichiers /_next/static (nom haché, immuables) et icônes : cache d'abord.
// - Données (/data, /api) : réseau d'abord, dernière copie si hors connexion.
// Rien n'est servi depuis le cache tant que le réseau répond : les chiffres restent frais.
const VERSION = "pp-v1";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const DATA = `${VERSION}-data`;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(PAGES).then((c) => c.addAll(["/"])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  // une page = une entrée, quels que soient les paramètres (?vue=…&lat=…)
  const key = req.mode === "navigate" ? new URL(req.url).pathname : req;
  try {
    const res = await fetch(req);
    if (res.ok && res.type === "basic") cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(key)) || (req.mode === "navigate" ? await cache.match("/") : undefined);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/maplibre/")) {
    e.respondWith(cacheFirst(req));
  } else if (req.mode === "navigate") {
    e.respondWith(networkFirst(req, PAGES));
  } else if (url.pathname.startsWith("/data/") || url.pathname.startsWith("/api/")) {
    e.respondWith(networkFirst(req, DATA));
  }
});
