import assert from "node:assert/strict";
import { test } from "node:test";
import { barre, grossissement, metresParPixel } from "../src/lib/echelle.ts";

test("échelle : distance ronde, barre à sa vraie longueur", () => {
  // à l'équateur, au zoom 0, le tour de la Terre tient dans 512 px
  assert.ok(Math.abs(metresParPixel(0, 0) * 512 - 40075016.686) < 1);
  for (let z = 3.5; z <= 13; z += 0.25) {
    const mpp = metresParPixel(46.5, z);
    const { px, texte } = barre(mpp);
    const [n, unite] = texte.split(" ");
    assert.ok(px <= 96 && px > 96 * 0.49, `${z} : ${px}`);
    assert.ok(Math.abs(px * mpp - Number(n.replace(/\s/g, "")) * (unite === "km" ? 1000 : 1)) < 1e-3);
  }
  assert.equal(barre(1500).texte, "100 km");
  assert.equal(barre(6).texte, "500 m");
});

test("niveau de zoom : ×1 pour la France entière, doublé à chaque niveau", () => {
  assert.equal(grossissement(5.3, 5.3), "×1");
  assert.equal(grossissement(6.3, 5.3), "×2");
  assert.equal(grossissement(5.8, 5.3), "×1,4");
  assert.equal(grossissement(4.3, 5.3), "×0,5");
  assert.equal(grossissement(10.3, 5.3), "×32");
});
