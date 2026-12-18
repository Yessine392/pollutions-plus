// Pollutions+ : service worker minimal.
// - Pages : réseau d'abord, copie en cache pour rouvrir l'appli hors connexion.
// - Fichiers /_next/static (nom haché, immuables) et icônes : cache d'abord.
// - Données (/data, /api) : réseau d'abord, dernière copie si hors connexion.
// Rien n'est servi depuis le cache tant que le réseau répond : les chiffres restent frais.
const VERSION = "pp-v2";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const DATA = `${VERSION}-data`;
// Communes suivies et alertes déjà montrées, écrites par la page (src/lib/lieux.ts)
const PREFS = "pp-prefs";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(PAGES).then((c) => c.addAll(["/"])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      // pp-prefs garde les communes suivies : on ne l'efface jamais
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION) && k !== PREFS).map((k) => caches.delete(k))))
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

// ── Alertes « Mes lieux » ──────────────────────────────────────────────────
// Vérification en arrière-plan (Periodic Background Sync : Chrome et Edge, appli installée).
// Même règle que src/lib/lieux.ts : l'eau seulement si la dernière analyse dépasse, l'air et les pollens dès la vigilance.

async function readJson(path, fallback) {
  try {
    const res = await (await caches.open(PREFS)).match(path);
    return res ? await res.json() : fallback;
  } catch {
    return fallback;
  }
}

async function verifierAlertes() {
  const prefs = await readJson("/__pp/prefs", null);
  if (!prefs || !prefs.notif || prefs.push || !prefs.codes || !prefs.codes.length) return;
  if (self.Notification && self.Notification.permission !== "granted") return;
  const res = await fetch(`/api/alertes?c=${prefs.codes.join(",")}&t=${prefs.types || "eau,air"}`);
  if (!res.ok) return;
  const json = await res.json();
  const alertes = (json.lieux || []).flatMap((l) => l.alertes || []);
  const seen = new Set(await readJson("/__pp/vues", []));
  const fresh = alertes.filter((a) => (a.level === "alerte" || a.kind !== "eau") && !seen.has(a.id));
  if (!fresh.length) return;
  for (const a of fresh.slice(0, 3)) {
    await self.registration.showNotification(a.titre, { body: a.texte, tag: a.id, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: a.lien } });
  }
  if (fresh.length > 3) {
    await self.registration.showNotification(`Pollutions+ : ${fresh.length - 3} autres alertes`, {
      body: "Ouvrez « Mes lieux » pour tout voir.",
      tag: "pp-recap",
      icon: "/icons/icon-192.png",
      data: { url: "/mes-lieux" },
    });
  }
  const ids = [...seen, ...fresh.map((a) => a.id)].slice(-400);
  await (await caches.open(PREFS)).put("/__pp/vues", new Response(JSON.stringify(ids), { headers: { "Content-Type": "application/json" } }));
}

self.addEventListener("periodicsync", (e) => {
  if (e.tag === "pp-alertes") e.waitUntil(verifierAlertes().catch(() => {}));
});

// Notifications envoyées par un serveur (Web Push), si elles sont activées un jour : { title, body, url, tag }
self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { title: "Pollutions+", body: e.data ? e.data.text() : "" };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || "Pollutions+", {
      body: d.body || "",
      tag: d.tag,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: d.url || "/mes-lieux" },
    }),
  );
});

// Abonnement renouvelé par le navigateur : on le transmet au serveur avec les lieux suivis
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil(
    (async () => {
      const prefs = await readJson("/__pp/prefs", null);
      if (!prefs || !prefs.push) return;
      let sub = e.newSubscription;
      if (!sub) {
        const info = await (await fetch("/api/push")).json();
        if (!info.cle) return;
        const s = (info.cle + "=".repeat((4 - (info.cle.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
        const key = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
        sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ abonnement: sub.toJSON(), codes: prefs.codes, types: prefs.types, vues: await readJson("/__pp/vues", []) }),
      });
    })().catch(() => {}),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/mes-lieux", self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url === url && "focus" in c) return c.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
