// Dessins de la fiche commune : carte des dix kilomètres, cent communes, billes, blocs, code QR
import assert from "node:assert/strict";
import { test } from "node:test";
import { aNumeroter, billesParAnnee, centCommunes, chemin, courbeDouce, hauteurCent, palierEau, phraseAccidents, phraseCent, phraseControle, placerNoms, projeteur, resumeAccidents, tailleBloc, U_KM } from "../src/lib/portrait.ts";
import { qrChemin } from "../src/lib/qr.ts";

test("projection locale : dix kilomètres au nord, vers le haut", () => {
  const pr = projeteur(2.35, 48.85);
  assert.deepEqual(pr(2.35, 48.85), [0, 0]);
  const [x, y] = pr(2.35, 48.85 + 10 / 110.57);
  assert.ok(Math.abs(x) < 1e-6 && Math.abs(y + 10 * U_KM) < 0.01);
  assert.match(chemin({ type: "Polygon", coordinates: [[[2.35, 48.85], [2.36, 48.85], [2.35, 48.86], [2.35, 48.85]]] }, pr), /^M0\.0,-?0\.0L.*Z$/);
});

test("cent communes : ordre, place et phrase", () => {
  const tri = Array.from({ length: 1000 }, (_, i) => (i < 400 ? 0 : i / 10)); // 400 communes sans rien, puis 40 à 99,9
  const c = centCommunes(tri, 70, 50)!;
  assert.equal(c.barres.length, 100);
  assert.ok(c.barres.every((v, i) => i === 0 || v >= c.barres[i - 1]));
  assert.equal(c.place, 70);
  assert.equal(phraseCent(c, 1.4), "70 communes sur 100 ont une valeur plus basse.");
  // à égalité : au milieu du groupe
  const z = centCommunes(tri, 0, 50)!;
  assert.equal(z.place, 20);
  assert.equal(phraseCent(z, 0), "Rien de détecté, comme dans 40 communes sur 100.");
  assert.equal(phraseCent(centCommunes(tri, 99.9, 50)!, 2), "Plus de 99 communes sur 100 ont une valeur plus basse.");
  assert.equal(phraseCent({ ...c, sous: 1.2 }, 0.1), "1 commune sur 100 a une valeur plus basse.");
  assert.equal(phraseCent({ ...c, sous: 0.1 }, 0.1), "Parmi les valeurs les plus basses de France.");
  assert.equal(centCommunes([1, 2, 3], 2, 50), null, "trop peu de communes pour en dire quelque chose");
});

test("paliers et hauteurs : la limite n'est pas un dépassement", () => {
  assert.deepEqual([0, 0.5, 1, 1.01].map(palierEau), [0, 1, 2, 3]);
  assert.equal(hauteurCent(0), 0);
  assert.equal(hauteurCent(2), 1);
  assert.equal(hauteurCent(9), 1);
});

test("billes : une par accident, sans trou entre les années", () => {
  const a = billesParAnnee([
    { date: "2003-05-01", gravite: 3 },
    { date: "2001-01-01", gravite: 0 },
    { date: "2003-02-01", gravite: 1 },
    { date: "", gravite: 1 },
  ]);
  assert.deepEqual(a, [
    { annee: 2001, g: [0] },
    { annee: 2002, g: [] },
    { annee: 2003, g: [1, 3] },
  ]);
  assert.deepEqual(billesParAnnee([]), []);
});

test("blocs de terre : la plus haute année tient en huit blocs", () => {
  assert.equal(tailleBloc(7.9), 1);
  assert.equal(tailleBloc(55), 10);
  for (const h of [0.02, 0.3, 4, 61, 257, 900]) assert.ok(h / tailleBloc(h) <= 8, String(h));
});

test("repères et noms : aucun recouvrement, tout tient dans le disque", () => {
  const pts = [
    { id: "a", x: 0, y: 0 },
    { id: "b", x: 5, y: 0 },
    { id: "c", x: 30, y: 0 },
  ];
  assert.deepEqual(aNumeroter(pts, 6, 19).map((p) => p.id), ["a", "c"]);
  const noms = placerNoms(
    [
      { x: 0, y: 40, nom: "Miribel" },
      { x: 6, y: 42, nom: "Thil" },
      { x: 190, y: 0, nom: "Bourg-en-Bresse" },
      { x: 0, y: 2, nom: "Ici" },
    ],
    [{ x: 0, y: 0, r: 20 }],
    9,
    196,
  );
  assert.deepEqual(noms.map((n) => n.nom), ["Miribel"]);
});

test("rivière adoucie : garde ses deux bouts", () => {
  const d = courbeDouce([[0, 0], [10, 0], [10, 10], [20, 10]]);
  assert.ok(d.startsWith("M0.0,0.0") && d.endsWith("L20.0,10.0"));
  assert.equal(courbeDouce([[0, 0], [1, 1]]), "M0.0,0.0L1.0,1.0");
});

test("code QR : marge de quatre modules et repère d'angle", () => {
  const q = qrChemin("https://pollutions-plus.vercel.app/commune/01276");
  assert.equal((q.taille - 8 - 17) % 4, 0);
  assert.ok(q.d.startsWith("M4,4h7v1h-7z"));
});

test("accidents : ceux qui ne viennent pas d'un site Seveso ne lui sont pas attribués", () => {
  const a = (annee: number, lien: number) => ({ date: `${annee}-06-01`, gravite: 1, lien });
  const seveso = resumeAccidents([a(2001, 0), a(2004, 1)]);
  assert.equal(phraseAccidents(seveso), "2 accidents liés aux sites Seveso, à moins de 10 km.");
  const mixte = resumeAccidents([a(1794, 2), a(2001, 0), a(2004, 1), a(2005, 2)]);
  assert.equal(phraseAccidents(mixte), "2 accidents liés aux sites Seveso et 1 accident majeur survenu ailleurs, à moins de 10 km. 1 autre, avant 1950, n'est pas dessiné.");
  assert.equal(mixte.annees[0].annee, 2001, "l'axe ne remonte pas à 1794");
  assert.equal(mixte.annees.reduce((n, x) => n + x.g.length, 0), mixte.n);
  assert.equal(phraseAccidents(resumeAccidents([a(1997, 2), a(2001, 2)])), "2 accidents majeurs hors des sites Seveso actuels, à moins de 10 km.");
  assert.deepEqual(resumeAccidents([]), { annees: [], n: 0, ailleurs: 0, avant: 0 });
});

test("contrôle sanitaire : « aucune non-conformité » seulement quand les dérogations sont connues et nulles", () => {
  assert.equal(phraseControle(25, 0, 0), "aucune non-conformité sur 25 prélèvements.");
  assert.equal(phraseControle(25, 0, null), null);
  assert.equal(phraseControle(9, 0, 4), "4 au-dessus d'une limite, sous dérogation, sur 9 prélèvements.");
  assert.equal(phraseControle(96, 17, null), "17 non-conformités sur 96 prélèvements.");
  assert.equal(phraseControle(20, 1, 3), "1 non-conformité et 3 au-dessus d'une limite, sous dérogation, sur 20 prélèvements.");
  assert.equal(phraseControle(0, 0, 0), null);
});
