"use client";

import { useEffect } from "react";
import { abonnerPush, alertesUrl, getLieux, getReglages, notifierNouvelles, pushAConfirmer, registerPeriodic, syncSw } from "@/lib/lieux";
import type { Alerte } from "@/lib/alertes-core";

const LAST = "pp-alertes-check";
const EVERY = 2 * 3600 * 1000;

/**
 * À chaque visite (au plus toutes les deux heures), vérifie les alertes des lieux suivis
 * et montre une notification pour chaque nouvelle alerte, si l'utilisateur les a activées.
 */
export default function AlertWatcher() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    const lieux = getLieux();
    const r = getReglages();
    // copie à jour pour le service worker (lieux ajoutés dans un autre onglet, ou avant sa mise à jour)
    void syncSw();
    if (!r.notif || !lieux.length || !("Notification" in window) || Notification.permission !== "granted") return;
    void registerPeriodic();
    // passe aux vraies notifications dès que le serveur les propose, et garde l'abonnement à jour
    if (pushAConfirmer()) void abonnerPush();
    // avec les vraies notifications, c'est le serveur qui prévient : pas de doublon local
    if (r.push) return;
    const last = Number(localStorage.getItem(LAST) ?? 0);
    if (Date.now() - last < EVERY) return;
    const t = setTimeout(() => {
      fetch(alertesUrl(lieux.map((l) => l.code), r.types))
        .then((res) => (res.ok ? res.json() : null))
        .then(async (j: { lieux: { alertes: Alerte[] }[] } | null) => {
          if (!j) return;
          localStorage.setItem(LAST, String(Date.now()));
          await notifierNouvelles(j.lieux.flatMap((l) => l.alertes));
        })
        .catch(() => {});
    }, 4000);
    return () => clearTimeout(t);
  }, []);
  return null;
}
