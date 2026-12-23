// Tests de la protection contre la copie : robots reconnus, débit de l'API, signature des images
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { depasse, MAX_PAR_MINUTE } from "../src/lib/debit.ts";
import { ASPIRATEURS, motif, ROBOTS_IA } from "../src/lib/protection.ts";
import { signer } from "../scripts/signer_images.mjs";

const ia = new RegExp(`^${motif(ROBOTS_IA)}$`);
const outils = new RegExp(`^${motif(ASPIRATEURS)}$`);

test("robots d'IA reconnus, navigateurs, moteurs et aperçus de liens laissés passer", () => {
  for (const ua of ["Mozilla/5.0 (compatible; GPTBot/1.3; +https://openai.com/gptbot)", "Mozilla/5.0; compatible; ChatGPT-User/1.0", "claudebot/1.0", "Mozilla/5.0 (compatible; Claude-User/1.0)"])
    assert.ok(ia.test(ua), ua);
  for (const ua of [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "facebookexternalhit/1.1",
    "Twitterbot/1.0",
    "LinkedInBot/1.0",
    "WhatsApp/2.23",
    "pollutions-plus-veille",
  ])
    assert.ok(!ia.test(ua) && !outils.test(ua), ua);
  for (const ua of ["Mozilla/4.5 (compatible; HTTrack 3.0x; Windows 98)", "Wget/1.21", "Mozilla/5.0 HeadlessChrome/143.0"]) assert.ok(outils.test(ua), ua);
});

test("débit : la limite s'applique par adresse et repart à la minute suivante", () => {
  const t = 1_000_000;
  for (let i = 0; i < MAX_PAR_MINUTE; i++) assert.equal(depasse("a", t), false);
  assert.equal(depasse("a", t), true);
  assert.equal(depasse("b", t), false);
  assert.equal(depasse("a", t + 60_000), false);
});

test("signature : droits ajoutés une seule fois, image intacte", () => {
  // VP8X (transparence) et VP8 simple
  for (const f of ["rendus/rivieres-no3/6/32/22.webp", "rendus/papier/6/32/22.webp", "geo/socle.webp"]) {
    const img = readFileSync(new URL(`../public/data/${f}`, import.meta.url));
    const s = signer(img);
    if (!s) {
      assert.ok(img.includes("© Pollutions+"), f); // déjà signée par le build
      continue;
    }
    assert.equal(s.readUInt32LE(4), s.length - 8);
    assert.ok(s.includes("© Pollutions+"));
    const donnees = img.subarray(img.toString("latin1", 12, 16) === "VP8X" ? 30 : 12);
    assert.ok(s.includes(donnees), f);
    assert.equal(signer(s), null);
  }
});
