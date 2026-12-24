// Raccourcis de dessin de la carte : ils vont plus vite, ils ne doivent rien changer. npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createExpression, latest } from "@maplibre/maplibre-gl-style-spec";
import { COTE_BLOC, faireBlocs, niveauBlocs, resumer } from "../src/lib/blocs.ts";
import { tropLent } from "../src/lib/finesse.ts";
import { couleurCommune, numeroCommune } from "../src/lib/tableCommunes.ts";

test("couleurs des communes : la table rend celle du groupe, pour chaque commune et les deux jeux de tuiles", () => {
  const radon = JSON.parse(readFileSync(new URL("../public/data/radon.json", import.meta.url), "utf8")).v as Record<string, number>;
  const codes = Object.keys(radon);
  assert.ok(codes.length > 30_000 && codes.some((c) => c.startsWith("2A")) && codes.some((c) => c.startsWith("2B")) && codes.some((c) => c.startsWith("97")));
  const groupes = [1, 2, 3].map((k) => codes.filter((c) => radon[c] === k));
  const teintes = ["#ff0000", "#00ff00", "#0000ff"];
  for (const cle of ["id", "code_insee"] as const) {
    const e = createExpression(couleurCommune(groupes, teintes, "#000000", cle), "layers[0].paint.fill-color", latest.paint_fill["fill-color"] as never);
    assert.equal(e.result, "success", JSON.stringify(e.value));
    if (e.result !== "success") return;
    const lire = (code: string) => {
      const f = { type: "Polygon", id: numeroCommune(code), properties: { code_insee: code } };
      const { r, g, b } = e.value.evaluate({ zoom: 8 } as never, f as never) as { r: number; g: number; b: number };
      return r ? 1 : g ? 2 : b ? 3 : 0;
    };
    for (const c of codes) if (lire(c) !== radon[c]) assert.fail(`${cle} ${c} : ${lire(c)} au lieu de ${radon[c]}`);
    assert.equal(lire("99999"), 0);
  }
  assert.equal(couleurCommune([[], []], ["#fff", "#000"], "#123456", "id"), "#123456");
});

test("strates : aucun palier, aucune côte à portée d'ombre n'échappe au repérage par blocs", () => {
  const [nx, ny, t] = [150, 97, 256];
  const rect: [number, number, number, number] = [0.48, 0.34, 0.48 + nx * 1e-4, 0.34 + ny * 1e-4];
  const onde = (s: number) => Float32Array.from({ length: nx * ny }, (_, i) => 3 + 3 * Math.sin((i % nx) / 40 + s) * Math.cos(Math.floor(i / nx) / 45 - s));
  const [a, b] = [onde(0), onde(0.4)];
  const paliers = [0.5, 1.5, 2.5, 4, 5.5];
  // un pays rond et un îlot, dans une emprise plus petite que le champ
  const px = new Uint8Array(t * t * 4);
  for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) if (Math.hypot(x - 120, y - 130) < 80 || Math.hypot(x - 240, y - 20) < 2) px[(y * t + x) * 4] = 255;
  const pays: typeof rect = [rect[0] + 1e-3, rect[1] + 5e-4, rect[2] - 1e-3, rect[3] - 1e-3];
  const blocs = faireBlocs(a, b, nx, ny, paliers, rect, { etats: resumer(px, t, t / 8), rect: pays });
  const borne = (v: number, n: number) => Math.max(0, Math.min(n - 1, v));
  const champ = (v: Float32Array, x: number, y: number) => {
    const [fx, fy] = [((x - rect[0]) / (rect[2] - rect[0])) * nx - 0.5, ((y - rect[1]) / (rect[3] - rect[1])) * ny - 0.5];
    const [i, j] = [Math.floor(fx), Math.floor(fy)];
    const l = (p: number, q: number) => v[borne(q, ny) * nx + borne(p, nx)];
    return (l(i, j) * (i + 1 - fx) + l(i + 1, j) * (fx - i)) * (j + 1 - fy) + (l(i, j + 1) * (i + 1 - fx) + l(i + 1, j + 1) * (fx - i)) * (fy - j);
  };
  const terre = (x: number, y: number) => {
    const [i, j] = [((x - pays[0]) / (pays[2] - pays[0])) * t, ((y - pays[1]) / (pays[3] - pays[1])) * t].map(Math.floor);
    return i >= 0 && j >= 0 && i < t && j < t && px[(j * t + i) * 4] > 0;
  };
  let plats = 0;
  for (const portee of [2e-4, 9e-4, 4e-3]) {
    const k = niveauBlocs(blocs, nx, ny, rect, portee);
    assert.ok(1e-4 * COTE_BLOC * 2 ** k >= portee);
    for (let e = 0; e < 4000; e++) {
      const h = (n: number) => (((Math.sin(e * n + portee * 1e5) * 43758.5453) % 1) + 1) % 1;
      const [x, y] = [rect[0] + h(12.9898) * (rect[2] - rect[0]), rect[1] + h(78.233) * (rect[3] - rect[1])];
      const cote = COTE_BLOC * 2 ** k;
      const o = (Math.floor((((y - rect[1]) / (rect[3] - rect[1])) * ny) / cote) * Math.max(1, blocs.l >> k) + Math.floor((((x - rect[0]) / (rect[2] - rect[0])) * nx) / cote)) * 4;
      const [n0, n1, t1, m1] = blocs.niveaux[k].subarray(o, o + 4);
      if (n0 === n1) plats++;
      const [r, g] = [h(39.425) * portee, h(7.17) * 2 * Math.PI];
      const [u, v] = [x + r * Math.cos(g), y + r * Math.sin(g)];
      const mel = h(3.33);
      const val = champ(a, u, v) * (1 - mel) + champ(b, u, v) * mel;
      const n = paliers.filter((p) => val >= p).length;
      assert.ok(n >= n0 && n <= n1, `palier ${n} hors de ${n0}–${n1}`);
      assert.ok(terre(u, v) ? t1 : m1, "côte oubliée");
    }
  }
  assert.ok(plats > 200, "le repérage doit écarter des blocs");
});

test("finesse : seule une lenteur durable la réduit", () => {
  assert.equal(tropLent(Array(40).fill(50)), true);
  assert.equal(tropLent(Array(40).fill(17)), false);
  assert.equal(tropLent([...Array(30).fill(17), ...Array(8).fill(400)]), false);
  assert.equal(tropLent(Array(5).fill(90)), false);
});
