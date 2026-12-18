"use client";
// « Mes lieux » : communes suivies et réglages des alertes, gardés dans le navigateur (aucun compte, rien n'est envoyé).
// Une copie est rangée dans le cache du service worker pour qu'il puisse vérifier les alertes en arrière-plan.
import { useSyncExternalStore } from "react";
import { notifiable, type Alerte, type Types } from "@/lib/alertes-core";

export type Lieu = { code: string; nom: string };
export type Reglages = { notif: boolean; types: Types; push?: boolean };

const KEY = "pp-lieux";
const REG_KEY = "pp-alertes";
const EVENT = "pp-lieux";
export const MAX_LIEUX = 12;
const DEFAULT_REG: Reglages = { notif: false, types: { eau: true, air: true, pollens: false } };

// Cache partagé avec public/sw.js : mêmes noms des deux côtés
const SW_CACHE = "pp-prefs";
const SW_PREFS = "/__pp/prefs";
const SW_VUES = "/__pp/vues";

function read<T>(k: string, fallback: T): T {
  try {
    const t = localStorage.getItem(k);
    return t ? ({ ...fallback, ...JSON.parse(t) } as T) : fallback;
  } catch {
    return fallback;
  }
}

let lieuxSnap: Lieu[] | null = null;
let regSnap: Reglages | null = null;

export function getLieux(): Lieu[] {
  if (lieuxSnap) return lieuxSnap;
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    lieuxSnap = Array.isArray(v) ? v.filter((x) => x && typeof x.code === "string").slice(0, MAX_LIEUX) : [];
  } catch {
    lieuxSnap = [];
  }
  return lieuxSnap!;
}

export function getReglages(): Reglages {
  regSnap ??= read(REG_KEY, DEFAULT_REG);
  return regSnap;
}

let pushTimer: ReturnType<typeof setTimeout> | undefined;
function emit() {
  lieuxSnap = null;
  regSnap = null;
  window.dispatchEvent(new Event(EVENT));
  void syncSw();
  // le serveur doit connaître les nouveaux lieux de l'abonné
  if (getReglages().push) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => void envoyerAbonnement(), 800);
  }
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === REG_KEY) {
      lieuxSnap = null;
      regSnap = null;
      cb();
    }
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

const EMPTY: Lieu[] = [];
export function useLieux(): Lieu[] {
  return useSyncExternalStore(subscribe, getLieux, () => EMPTY);
}
export function useReglages(): Reglages {
  return useSyncExternalStore(subscribe, getReglages, () => DEFAULT_REG);
}

export function isSuivi(code: string) {
  return getLieux().some((l) => l.code === code);
}

export function suivre(l: Lieu): boolean {
  const cur = getLieux();
  if (cur.some((x) => x.code === l.code)) return true;
  if (cur.length >= MAX_LIEUX) return false;
  localStorage.setItem(KEY, JSON.stringify([...cur, { code: l.code, nom: l.nom }]));
  emit();
  return true;
}

export function retirer(code: string) {
  localStorage.setItem(KEY, JSON.stringify(getLieux().filter((l) => l.code !== code)));
  emit();
}

export function deplacer(code: string, delta: -1 | 1) {
  const cur = [...getLieux()];
  const i = cur.findIndex((l) => l.code === code);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= cur.length) return;
  [cur[i], cur[j]] = [cur[j], cur[i]];
  localStorage.setItem(KEY, JSON.stringify(cur));
  emit();
}

export function setReglages(r: Partial<Reglages>) {
  const cur = getReglages();
  localStorage.setItem(REG_KEY, JSON.stringify({ ...cur, ...r, types: { ...cur.types, ...(r.types ?? {}) } }));
  emit();
}

export function typesParam(t: Types) {
  return (["eau", "air", "pollens"] as const).filter((k) => t[k]).join(",") || "eau";
}

export function alertesUrl(codes: string[], t: Types) {
  return `/api/alertes?c=${codes.join(",")}&t=${typesParam(t)}`;
}

// ── Lien avec le service worker ────────────────────────────────────────────

export async function syncSw() {
  if (!("caches" in window)) return;
  try {
    const c = await caches.open(SW_CACHE);
    const r = getReglages();
    await c.put(SW_PREFS, Response.json({ codes: getLieux().map((l) => l.code), types: typesParam(r.types), notif: r.notif, push: !!r.push }));
  } catch {
    /* navigation privée : pas de cache, pas d'arrière-plan */
  }
}

async function vues(): Promise<string[]> {
  try {
    const res = await (await caches.open(SW_CACHE)).match(SW_VUES);
    return res ? ((await res.json()) as string[]) : [];
  } catch {
    return [];
  }
}
async function setVues(ids: string[]) {
  try {
    await (await caches.open(SW_CACHE)).put(SW_VUES, Response.json(ids.slice(-400)));
  } catch {
    /* rien */
  }
}

export { notifiable };

export function notificationsSupported() {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;
}

/** Montre les alertes pas encore vues (au plus trois, puis un récapitulatif). Renvoie le nombre de nouvelles alertes. */
export async function notifierNouvelles(alertes: Alerte[]): Promise<number> {
  const seen = new Set(await vues());
  const fresh = alertes.filter((a) => notifiable(a) && !seen.has(a.id));
  if (!fresh.length) return 0;
  if (notificationsSupported() && Notification.permission === "granted") {
    const reg = await navigator.serviceWorker.ready;
    const shown = fresh.slice(0, 3);
    for (const a of shown)
      await reg.showNotification(a.titre, { body: a.texte, tag: a.id, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: a.lien } });
    if (fresh.length > shown.length)
      await reg.showNotification(`Pollutions+ : ${fresh.length - shown.length} autres alertes`, {
        body: "Ouvrez « Mes lieux » pour tout voir.",
        tag: "pp-recap",
        icon: "/icons/icon-192.png",
        data: { url: "/mes-lieux" },
      });
  }
  await setVues([...seen, ...fresh.map((a) => a.id)]);
  return fresh.length;
}

/** Demande l'autorisation et, quand le navigateur le permet (Chrome, appli installée), une vérification en arrière-plan. */
export async function activerNotifications(): Promise<NotificationPermission | "unsupported"> {
  if (!notificationsSupported()) return "unsupported";
  const p = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (p === "granted") {
    setReglages({ notif: true });
    await registerPeriodic();
    await abonnerPush();
  }
  return p;
}

export function desactiverNotifications() {
  setReglages({ notif: false, push: false });
  void desabonnerPush();
  void navigator.serviceWorker?.ready
    .then((reg) => (reg as ServiceWorkerRegistration & { periodicSync?: { unregister(t: string): Promise<void> } }).periodicSync?.unregister("pp-alertes"))
    .catch(() => {});
}

export async function registerPeriodic(): Promise<boolean> {
  try {
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      periodicSync?: { register(t: string, o: { minInterval: number }): Promise<void> };
    };
    if (!reg.periodicSync) return false;
    const st = await (navigator.permissions as Permissions).query({ name: "periodic-background-sync" as PermissionName });
    if (st.state !== "granted") return false;
    await reg.periodicSync.register("pp-alertes", { minInterval: 4 * 3600 * 1000 });
    return true;
  } catch {
    return false;
  }
}

/** Alertes affichées à l'écran : inutile de les notifier ensuite. */
export async function marquerVues(alertes: Alerte[]) {
  const seen = await vues();
  const add = alertes.filter((a) => notifiable(a) && !seen.includes(a.id)).map((a) => a.id);
  if (add.length) await setVues([...seen, ...add]);
}

// ── Vraies notifications (Web Push), quand le serveur est configuré ────────

let infoPush: Promise<{ actif: boolean; cle: string | null }> | null = null;
export function pushInfo() {
  infoPush ??= fetch("/api/push")
    .then((r) => (r.ok ? r.json() : { actif: false, cle: null }))
    .catch(() => ({ actif: false, cle: null }));
  return infoPush;
}

function cleBinaire(b64: string) {
  const s = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Abonne l'appareil aux notifications envoyées par le serveur. Renvoie false si le serveur ou le navigateur ne le permet pas. */
export async function abonnerPush(): Promise<boolean> {
  try {
    const info = await pushInfo();
    if (!info.actif || !info.cle || !("PushManager" in window)) return false;
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleBinaire(info.cle) }));
    const ok = await envoyerAbonnement(sub);
    if (ok && !getReglages().push) setReglages({ push: true });
    return ok;
  } catch {
    return false;
  }
}

/** Transmet au serveur l'abonnement et la liste à jour des lieux suivis. */
export async function envoyerAbonnement(sub?: PushSubscription | null): Promise<boolean> {
  try {
    sub ??= await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (!sub) return false;
    const r = getReglages();
    const res = await fetch("/api/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ abonnement: sub.toJSON(), codes: getLieux().map((l) => l.code), types: typesParam(r.types), vues: await vues() }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function desabonnerPush() {
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (!sub) return;
    await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    await sub.unsubscribe();
  } catch {
    /* rien */
  }
}
