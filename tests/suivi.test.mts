// Suivi des visites : événements reçus, session du tableau de bord privé, mise en forme. npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { campagne, jourParis, lireAppareil, lireEvenement, lireLieu } from "../src/lib/obs-core.ts";
import { creerJeton, duree, evolution, jetonValide, lirePeriode, motDePasseOk, nomSource, regrouper } from "../src/lib/suivi-core.ts";

test("cartes et temps passé : valeurs attendues seulement", () => {
  assert.deepEqual(lireEvenement({ t: "carte", page: "/", vue: "eau", couche: "pfas" }), { t: "carte", vue: "eau", couche: "pfas" });
  assert.equal(lireEvenement({ t: "carte", page: "/", vue: "autre", couche: "pfas" }), null);
  assert.equal(lireEvenement({ t: "carte", page: "/", vue: "eau", couche: "<script>" }), null);
  assert.deepEqual(lireEvenement({ t: "fin", page: "/", s: 42.4 }), { t: "fin", s: 42 });
  assert.deepEqual(lireEvenement({ t: "fin", page: "/", s: 1e9 }), { t: "fin", s: 1800 });
  assert.equal(lireEvenement({ t: "fin", page: "/", s: -3 }), null);
  assert.equal(lireEvenement({ t: "fin", page: "/", s: "x" }), null);
});

test("le tableau de bord ne se compte pas, ses erreurs si", () => {
  assert.equal(lireEvenement({ t: "vue", page: "/suivi?jours=7" }), null);
  assert.equal(lireEvenement({ t: "err", page: "/suivi", message: "TypeError: x" })?.t, "err");
});

test("campagne, appareil et lieu : rien de précis n'est gardé", () => {
  assert.equal(campagne(" Lettre d'info n°3 "), "lettre-d-info-n-3");
  assert.equal(campagne(null), "");
  assert.deepEqual(lireAppareil("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile Safari/604.1"), { navigateur: "Safari", systeme: "iOS" });
  assert.deepEqual(lireAppareil("Mozilla/5.0 (Windows NT 10.0; Win64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0"), { navigateur: "Edge", systeme: "Windows" });
  assert.deepEqual(lireAppareil("Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537 Instagram 300"), { navigateur: "Navigateur d'une application", systeme: "Android" });
  assert.deepEqual(lireLieu(new Headers({ "x-vercel-ip-country": "FR", "x-vercel-ip-country-region": "IDF", "x-vercel-ip-city": "Paris" })), { pays: "FR", region: "IDF" });
  assert.deepEqual(lireLieu(new Headers({ "x-vercel-ip-country": "BE", "x-vercel-ip-country-region": "BRU" })), { pays: "BE", region: "" });
  assert.equal(jourParis(new Date("2026-12-23T23:30:00Z")), "2026-12-24");
});

test("session : signée, datée, fermée si le mot de passe change", () => {
  const mdp = "valeur-factice-de-test";
  const j = creerJeton(mdp, 1_800_000_000_000);
  assert.ok(jetonValide(j, mdp, 1_800_000_000_001));
  assert.ok(!jetonValide(j, "autre-valeur-factice", 1_800_000_000_001));
  assert.ok(!jetonValide(j, mdp, 1_800_000_000_000 + 31 * 86_400_000));
  const [, sig] = j.split(".");
  assert.ok(!jetonValide(`1999999999999.${sig}`, mdp, 1_800_000_000_001));
  for (const x of [undefined, "", ".", "a.b", `${j}.x`]) assert.ok(!jetonValide(x, mdp));
  assert.ok(motDePasseOk(mdp, mdp));
  assert.ok(!motDePasseOk("", mdp));
});

test("provenances regroupées et chiffres lisibles", () => {
  assert.equal(nomSource("google.fr"), "Google");
  assert.equal(nomSource("l.instagram.com"), "Instagram");
  assert.equal(nomSource("notgoogle.org"), "notgoogle.org");
  assert.equal(nomSource("netflix.com"), "netflix.com");
  assert.equal(nomSource(""), "Accès direct ou inconnu");
  assert.deepEqual(regrouper([{ cle: "google.fr", n: 2 }, { cle: "bing.com", n: 3 }, { cle: "google.com", n: 4 }], nomSource), [
    { nom: "Google", n: 6 },
    { nom: "Bing", n: 3 },
  ]);
  assert.equal(duree(42), "42 s");
  assert.equal(duree(125), "2 min 05");
  assert.equal(duree(3720), "1 h 02");
  assert.equal(evolution(15, 10), 50);
  assert.equal(evolution(15, 0), null);
  assert.equal(lirePeriode("7"), 7);
  assert.equal(lirePeriode("9999"), 30);
});
