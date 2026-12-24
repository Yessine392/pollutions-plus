import assert from "node:assert/strict";
import { test } from "node:test";
import { fondPourTheme, themeDePage } from "../src/lib/theme.ts";

test("thème : le fond suit le mode choisi, les images restent", () => {
  assert.equal(fondPourTheme("papier", "sombre"), "sombre");
  assert.equal(fondPourTheme("clair", "sombre"), "sombre");
  assert.equal(fondPourTheme("sombre", "papier"), "papier");
  assert.equal(fondPourTheme("plan-nuit", "papier"), "plan");
  assert.equal(fondPourTheme("nuit", "sombre"), "nuit");
  for (const t of ["papier", "sombre"] as const) assert.equal(fondPourTheme("satellite", t), "satellite");
});

test("thème : récits, visite guidée et cartes intégrées restent foncés", () => {
  for (const p of ["/recits/nitrates", "/visualisations/visite", "/integrer/carte", "/integrer/commune/69123"]) assert.equal(themeDePage(p, "papier"), "sombre");
  for (const p of ["/", "/recits", "/recits/niveau-de-vie", "/integrer", "/tendances", "/visualisations/tuiles", "/commune/69123"]) assert.equal(themeDePage(p, "papier"), "papier");
});
