import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { openMeteo } from "../src/lib/openMeteo.ts";

const vrai = globalThis.fetch;
afterEach(() => void (globalThis.fetch = vrai));

/** Simule une suite de réponses ; la dernière se répète. */
function reponses(...suite: [number, unknown][]) {
  let n = 0;
  globalThis.fetch = async () => {
    const [status, corps] = suite[Math.min(n++, suite.length - 1)];
    return new Response(JSON.stringify(corps), { status });
  };
  return () => n;
}
const MINUTE = { error: true, reason: "Minutely API request limit exceeded. Please try again in one minute." };

test("Open-Meteo : le quota de la minute se patiente", async () => {
  const appels = reponses([429, MINUTE], [429, MINUTE], [200, { ok: 1 }]);
  const attentes: number[] = [];
  assert.deepEqual(await openMeteo("https://exemple.test", async (s) => void attentes.push(s)), { ok: 1 });
  assert.equal(appels(), 3);
  assert.equal(attentes.length, 2);
});

test("Open-Meteo : plus d'une minute d'attente au total, puis l'erreur remonte", async () => {
  reponses([429, MINUTE]);
  let total = 0;
  await assert.rejects(openMeteo("https://exemple.test", async (s) => void (total += s)), /429/);
  assert.ok(total > 60 && total < 100, `${total} s`);
});

test("Open-Meteo : quota du jour ou panne, aucun nouvel essai", async () => {
  for (const r of [[429, { reason: "Daily API request limit exceeded." }], [500, {}]] as [number, unknown][]) {
    const appels = reponses(r);
    await assert.rejects(openMeteo("https://exemple.test", async () => assert.fail("attente inutile")));
    assert.equal(appels(), 1);
  }
});
