// Verdict et « Que faire ? » de la fiche commune
import assert from "node:assert/strict";
import { test } from "node:test";
import { prefectureUrl, queFaire, type QueFaireInput } from "../src/lib/que-faire.ts";

const vide: QueFaireInput["s"] = { eau: { pfas: null, no3: null, pest: null }, riviere: null, industrie: [], industrieN: 0, seveso: [], sevesoN: { haut: 0, bas: 0 }, sols: [], solsN: 0, accidentsN: 0 };
const base = (s: Partial<QueFaireInput["s"]> = {}, extra: QueFaireInput["extra"] = null): QueFaireInput => ({
  nom: "Testville",
  s: { ...vide, ...s },
  extra,
  dep: { code: "69", nom: "Rhône" },
  reg: { code: "84", nom: "Auvergne-Rhône-Alpes" },
});
const stat = (max: number) => ({ max, last: max, date: "2026-11-01", n: 12 });

test("eau conforme : bonne nouvelle, verdict sans alerte", () => {
  const r = queFaire(base({ eau: { pfas: stat(0.02), no3: stat(20), pest: null } }));
  assert.equal(r.ton, "ok");
  assert.equal(r.constats[0].ton, "ok");
  assert.match(r.constats[0].titre, /respecte les limites/);
  assert.match(r.phrase, /Rien d'anormal/);
});

test("PFAS et nitrates au-dessus : alertes en tête, consignes nourrissons et lien ARS", () => {
  const r = queFaire(base({ eau: { pfas: stat(0.3), no3: stat(62), pest: stat(0.1) } }));
  assert.equal(r.ton, "alerte");
  assert.deepEqual(r.constats.slice(0, 2).map((c) => c.ton), ["alerte", "alerte"]);
  assert.match(r.phrase, /2 points demandent/);
  const eau = r.blocs.find((b) => b.id === "eau")!;
  assert.equal(r.blocs[0].id, "eau");
  assert.ok(eau.gestes.some((g) => /nourrissons/.test(g.texte)));
  assert.ok(eau.gestes.some((g) => g.lien?.href === "https://www.auvergne-rhone-alpes.ars.sante.fr"));
});

test("Seveso, sols et radon : vigilance et blocs dédiés", () => {
  const r = queFaire(
    base(
      {
        seveso: [{ nom: "Usine", seuil: "haut", commune: "X", d: 3.2, accidents: 0 }],
        sevesoN: { haut: 14, bas: 3 },
        industrie: [{ nom: "Usine", activite: "", d: 3.2, co2: 0, top: [] }],
        industrieN: 1,
        sols: [{ nom: "Friche", statut: "En cours", d: 1, polluants: [] }],
        solsN: 23,
      },
      { radon: 3, casias: null, chlordecone: null, pesticides: null },
    ),
  );
  assert.equal(r.ton, "vigilance");
  // le compte entier, pas la longueur de la liste coupée pour l'affichage
  assert.ok(r.constats.some((c) => c.titre.startsWith("14 sites Seveso seuil haut")));
  assert.ok(r.constats.some((c) => c.titre.startsWith("23 sols pollués recensés")));
  assert.deepEqual(r.blocs.map((b) => b.id).sort(), ["air", "eau", "industrie", "radon", "sols"]);
  assert.ok(r.blocs.find((b) => b.id === "industrie")!.gestes.some((g) => /sirène/.test(g.texte)));
});

test("contacts : mairie, ARS, association de l'air, préfecture", () => {
  const r = queFaire(base());
  assert.deepEqual(r.contacts.map((c) => c.role), ["Mairie", "Santé", "Air", "État"]);
  assert.equal(r.contacts[2].nom, "Atmo Auvergne-Rhône-Alpes");
  assert.equal(r.contacts[3].href, "https://www.rhone.gouv.fr");
});

test("adresse des préfectures", () => {
  assert.equal(prefectureUrl("21", "Côte-d'Or"), "https://www.cote-dor.gouv.fr");
  assert.equal(prefectureUrl("95", "Val-d'Oise"), "https://www.val-doise.gouv.fr");
  assert.equal(prefectureUrl("90", "Territoire de Belfort"), "https://www.territoire-de-belfort.gouv.fr");
  assert.equal(prefectureUrl("75", "Paris"), "https://www.prefecturedepolice.interieur.gouv.fr");
});

test("accords : pluriel des groupes de mots et article des communes", async () => {
  const { aCommune } = await import("../src/lib/que-faire.ts");
  assert.equal(aCommune("Le Lamentin"), "au Lamentin");
  assert.equal(aCommune("Les Abymes"), "aux Abymes");
  assert.equal(aCommune("La Rochelle"), "à la Rochelle");
  assert.equal(aCommune("Paris"), "à Paris");
  const r = queFaire(base({ solsN: 2, sols: [1, 2].map((i) => ({ nom: `F${i}`, statut: "", d: i, polluants: [] })) }));
  assert.match(r.constats.find((c) => c.ancre === "sols")!.titre, /^2 sols pollués recensés/);
});

const sise = (o: Partial<NonNullable<QueFaireInput["s"]["sise"]>>) => ({
  n: 100, ncBact: 0, ncPc: 0, derog: 0, derniere: "2026-10-01", derniereNc: null, tfa: null, tfaRepere: 2.2,
  paramsNc: [] as [string, number][], depasse: { pfas: 0, no3: 0, pest: 0 }, period: { from: "2025-11-01", to: "2026-10-31" }, updated: "2026-12-24", url: "", ...o,
});
const bonne = { pfas: null, no3: stat(20), pest: null };

test("nitrates bons mais eau déclarée non conforme par l'ARS : pas de bonne nouvelle", () => {
  const r = queFaire(base({ eau: bonne, sise: sise({ ncPc: 7, paramsNc: [["CHLORIDAZONE DESPHÉNYL", 7]] }) }));
  assert.equal(r.ton, "vigilance");
  assert.ok(!r.constats.some((c) => c.ton === "ok"));
  assert.match(r.constats[0].titre, /7 non-conformités sur 100 prélèvements/);
  assert.match(r.constats[0].detail, /7 en chimie \(Chloridazone desphényl\)/);
});

test("un écart isolé sur des centaines de prélèvements reste une information", () => {
  const r = queFaire(base({ eau: bonne, sise: sise({ n: 880, ncPc: 1, paramsNc: [["PLOMB", 1]] }) }));
  assert.ok(!r.constats.some((c) => c.ton === "ok" || c.ton === "vigilance"));
  assert.match(r.constats[0].titre, /1 non-conformité sur 880/);
});

test("eau sous dérogation : signalée, jamais présentée comme conforme", () => {
  const r = queFaire(base({ eau: bonne, sise: sise({ derog: 3 }) }));
  assert.equal(r.constats[0].ton, "vigilance");
  assert.match(r.constats[0].titre, /dérogation/);
});

test("eau conforme : le constat dit ce qui n'a pas été analysé", () => {
  const r = queFaire(base({ eau: bonne, sise: sise({}) }));
  assert.equal(r.constats[0].ton, "ok");
  assert.match(r.constats[0].detail, /Pas d'analyse de PFAS ni de pesticides publiée/);
});

test("sols pollués loin du centre d'une grande commune : annoncés", () => {
  const r = queFaire(base({ solsLoin: [{ nom: "Friche", statut: "En cours", d: 9 }] }));
  assert.ok(r.constats.some((c) => /loin du centre/.test(c.titre)));
});
