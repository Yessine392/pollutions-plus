import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { dateAria, dateTerritoire, derniereMesure, periodeAnalyses } from "../src/lib/fraicheur.ts";
import { TERR, type TerrFile, type TerrKey } from "../src/lib/territoire.ts";
import { robinet, splitByKey } from "../scripts/build_carte.mjs";

const lire = (f: string) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), "utf8"));

test("la fin de période est la dernière analyse, pas la collecte", () => {
  const eau = {
    updated: "2026-12-23",
    period: { from: "2025-12-23", to: "2026-12-23" },
    columns: ["code", "nom", "lon", "lat", "no3_max", "no3_n", "no3_date", "pfas_max", "pfas_n", "pfas_date"],
    rows: [
      ["01001", "A", 5, 46, 1, 1, "2026-10-30", null, 0, null],
      ["01002", "B", 5, 46, 1, 1, "2026-02-01", 0.1, 1, "2026-06-12"],
    ],
  };
  assert.equal(periodeAnalyses(eau, "no3"), "Analyses de déc. 2025 à oct. 2026");
  assert.equal(periodeAnalyses(eau, "pfas"), "Analyses de déc. 2025 à juin 2026");
  assert.equal(derniereMesure(eau), "2026-10-30");
  // les fichiers allégés n'ont plus la colonne des dates, mais gardent la dernière
  const leger = (splitByKey(eau) as Record<string, { columns: string[]; derniere: string }>).pfas;
  assert.ok(!leger.columns.includes("pfas_date"));
  assert.equal(periodeAnalyses(leger, "pfas"), "Analyses de déc. 2025 à juin 2026");
  assert.equal(robinet(eau, null).derniere, "2026-10-30");
  assert.equal(periodeAnalyses(null), null);
});

test("date de l'export ARIA", () => {
  assert.equal(dateAria(lire("accidents"))?.startsWith("Base ARIA au "), true);
  assert.equal(dateAria({ source: "sans date" }), null);
});

test("chaque carte du territoire dit de quand datent ses données", () => {
  const dansLaLigne = ["pesticides", "artif", "littoral", "lumiere", "steu"]; // l'année est dans la ligne du cartouche
  for (const k of Object.keys(TERR) as TerrKey[]) {
    if (dansLaLigne.includes(k) || k.startsWith("bruit")) continue; // bruit : images d'un serveur, sans date fournie
    const d = Object.fromEntries(TERR[k].files.filter((f: TerrFile) => existsSync(new URL(`../public/data/${f}.json`, import.meta.url))).map((f: TerrFile) => [f, lire(f)]));
    assert.match(dateTerritoire(k, d) ?? "", /20\d\d/, k);
    assert.equal(dateTerritoire(k, {}), null, k);
  }
});
