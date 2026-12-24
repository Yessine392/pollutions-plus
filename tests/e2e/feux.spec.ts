import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers";

// Trente jours de fumée et deux feux : le fichier du site change chaque jour
const jours = Array.from({ length: 30 }, (_, i) => `2026-07-${String(i + 1).padStart(2, "0")}`);
const g = { lat0: 52.4, lon0: -8, pas: 0.1, nl: 130, nc: 200 };
const carre = (lon: number, lat: number, d: number) => [[Math.round(lon * 1e5 - d), Math.round(lat * 1e5 - d), 2 * d, 0, 0, 2 * d, -2 * d, 0, 0, -2 * d]];
const feu = (id: number, date: string, commune: string, ha: number, lon: number, lat: number, d: number) => ({ id, date, commune, dep: "Gironde", ha, bois: 80, landes: 15, agri: 5, lon, lat, contour: carre(lon, lat, d) });
const index = {
  source: "test",
  updated: jours[29],
  seuil_ha: 100,
  limite: 50,
  grille: g,
  stations: [["FR1", "Station test", 2.35, 47, "Fond"]],
  jours: jours.map((d, i) => [d, i === 24 ? 4 : 0.5, 1, i === 24 ? 1 : 0]),
  feux: [feu(7, "2026-07-22", "Le Porge", 37000, -1.05, 44.85, 9000), feu(8, "2026-07-02", "Corte", 400, 9.15, 42.3, 900)],
};
const fumee = Buffer.alloc(g.nl * g.nc, 120).toString("base64");
const mois = { jours: Object.fromEntries(jours.map((d, i) => [d, { fumee, france: 1, pm10: { FR1: i === 24 ? 89 : 12 } }])) };
const etat = (page: Page) =>
  page.evaluate(() => {
    const l = (id: string) => (window.__carte?.getLayer(id) as { implementation?: { visible: boolean; drawn: boolean } } | undefined)?.implementation;
    const ok = (id: string) => !!l(id)?.visible && l(id)!.drawn;
    return `${ok("feux-fumee") ? "fumée" : "-"} ${ok("feux-allumettes") ? "allumettes" : "-"}`;
  });
async function servir(page: Page) {
  await page.route("**/data/feux.json", (r) => r.fulfill({ json: index }));
  await page.route("**/data/feux/*.json", (r) => r.fulfill({ json: mois }));
}
const curseur = (page: Page) => page.getByRole("slider", { name: "Jour affiché" });

test("feux et fumée : jour le plus enfumé, curseur, version à plat, retour aux concentrations", async ({ page }) => {
  await servir(page);
  const errors = await open(page, "/?vue=air");
  await page.getByRole("button", { name: /Feux de forêt et leur fumée/ }).click();
  await expect.poll(() => etat(page), { timeout: 30_000 }).toBe("fumée allumettes");
  await expect(page).toHaveURL(/feux=1&jour=2026-07-25/);
  const cartouche = page.getByRole("complementary", { name: "Ce que montre la carte" });
  await expect(cartouche.getByRole("heading", { name: "Un feu, une allumette" })).toBeVisible();
  await expect(cartouche.getByText(/37\s400 ha/)).toBeVisible();
  // un jour plus tôt dans le mois, le grand feu n'est pas encore parti
  await curseur(page).fill("9");
  await expect(page).toHaveURL(/jour=2026-07-10/);
  await expect(cartouche.getByText(/^400 ha/)).toBeVisible();
  const panneau = page.getByTestId("feux-panneau");
  await panneau.getByRole("button", { name: "À plat" }).click();
  await expect.poll(() => etat(page)).toBe("fumée -");
  await expect(page).toHaveURL(/plat=1/);
  await page.getByRole("button", { name: "O₃", exact: true }).click();
  await expect(panneau).toBeHidden();
  await expect(page).not.toHaveURL(/feux=1/);
  await expect.poll(() => etat(page)).toBe("- -");
  expect(errors).toEqual([]);
});

test("feux et fumée : la lecture avance jour par jour et s'arrête au dernier", async ({ page }) => {
  await servir(page);
  await open(page, "/?vue=air&feux=1&jour=2026-07-28");
  await expect.poll(() => etat(page), { timeout: 30_000 }).toBe("fumée allumettes");
  await page.getByRole("button", { name: /Lire|Lecture|Animer la frise|Lancer/ }).first().click();
  await expect(page).toHaveURL(/jour=2026-07-30/);
});

test("feux et fumée : cliquer une allumette ouvre la fiche du feu, le lien la rouvre", async ({ page }) => {
  await servir(page);
  await open(page, "/?vue=air&feux=1");
  await expect.poll(() => etat(page), { timeout: 30_000 }).toBe("fumée allumettes");
  const p = await page.evaluate(() => window.__carte!.project([-1.05, 44.85]));
  await page.mouse.click(p.x, p.y - 30);
  const fiche = page.getByRole("complementary", { name: "Le Porge" });
  await expect(fiche.getByText(/37\s000 ha brûlés/)).toBeVisible();
  await expect(fiche.getByText("89 µg/m³")).toBeVisible();
  await expect(page).toHaveURL(/releve=feu%3A7/);
  await page.reload();
  await expect(fiche.getByText(/37\s000 ha brûlés/)).toBeVisible();
});

test("feux et fumée : au survol, la mesure et le calcul sont distingués", async ({ page }) => {
  await servir(page);
  await open(page, "/?vue=air&feux=1");
  await expect.poll(() => etat(page), { timeout: 30_000 }).toBe("fumée allumettes");
  await expect.poll(() => page.evaluate(() => window.__carte!.queryRenderedFeatures({ layers: ["feux-mesures"] }).length)).toBeGreaterThan(0);
  const p = await page.evaluate(() => window.__carte!.project([2.35, 47]));
  await page.mouse.move(p.x + 40, p.y);
  await expect(page.getByText("de fumée, calculé")).toBeVisible();
  await page.mouse.move(p.x, p.y);
  await expect(page.getByText("PM10 mesurées : 89 µg/m³")).toBeVisible();
});

test("feux et fumée : sans fichier, le site le dit et garde la carte des concentrations", async ({ page }) => {
  await page.route("**/data/feux.json", (r) => r.fulfill({ status: 404, body: "" }));
  await open(page, "/?vue=air&feux=1");
  await expect(page.getByText("Les données des feux ne sont pas disponibles")).toBeVisible();
  expect(await etat(page)).toBe("- -");
});
