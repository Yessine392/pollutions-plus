import assert from "node:assert/strict";
import test from "node:test";
import { dessinerCercle, mentionPosition, positionHTML } from "../src/lib/positions.ts";
import { sevesoGeoJSON } from "../src/lib/seveso.ts";
import { autourDe } from "../src/lib/autour.ts";
import { casesAutour } from "../scripts/autour.mjs";

test("seule une position douteuse est signalée, le niveau 0 compris", () => {
  for (const p of [1, "1", null, undefined, "", 9]) assert.equal(mentionPosition(p), null);
  assert.match(mentionPosition(0)!, /centre de la commune/);
  for (const p of [2, 3, 4, 5]) assert.ok(mentionPosition(p));
  assert.equal(positionHTML(1), "");
});

test("la bulle d'un site Seveso dit que la position est incertaine", () => {
  const d = { columns: ["nom", "commune", "seuil", "lon", "lat", "precis"], rows: [["A", "Lyon", "haut", 4.8, 45.7, 5], ["B", "Lyon", "haut", 4.8, 45.7, 1]] };
  const [a, b] = sevesoGeoJSON(d).features.map((f) => positionHTML(f.properties!.precis));
  assert.match(a, /Position incertaine/);
  assert.equal(b, "");
});

test("« Autour de chez moi » reprend la mention pour les sols et la baignade", () => {
  const cases = Object.values(
    casesAutour({
      sols: { columns: ["code", "nom", "commune", "statut", "lon", "lat", "polluants", "precis"], rows: [["S1", "Garage", "Lyon", "En cours", 4.83, 45.76, [], 0], ["S2", "Forge", "Lyon", "En cours", 4.84, 45.76, [], 1]] },
      baignade: { columns: ["nom", "commune", "insee", "eau", "qualite", "lon", "lat", "precis"], rows: [["LAC", "Lyon", "69123", "douce", 4, 4.835, 45.77, 3]] },
    }) as Record<string, object>,
  );
  const lignes = Object.fromEntries(autourDe({ lat: 45.758, lon: 4.835 }, 5, cases).points.map((p) => [p.nom, p.lignes.join(" ")]));
  assert.match(lignes.Garage, /centre de la commune/);
  assert.doesNotMatch(lignes.Forge, /Position/);
  assert.match(lignes.LAC, /hors de la commune/);
});

test("le cercle dessiné est creux et en pointillés", () => {
  const { width: n, data } = dessinerCercle();
  const plein = (x: number, y: number) => data[(Math.round(y) * n + Math.round(x)) * 4 + 3] >= 191;
  assert.ok(!plein(n / 2, n / 2));
  const tour = Array.from({ length: 360 }, (_, a) => plein((n - 1) / 2 + n * 0.38 * Math.cos((a * Math.PI) / 180), (n - 1) / 2 + n * 0.38 * Math.sin((a * Math.PI) / 180)));
  const changements = tour.filter((v, i) => v !== tour.at(i - 1)).length;
  assert.equal(changements, 20);
});
