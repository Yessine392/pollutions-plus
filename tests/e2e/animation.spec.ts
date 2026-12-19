import { expect, test } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

const SHOTS = process.env.ANIM_SHOTS; // dossier des captures (facultatif)

// état de la couche WebGL du champ (cf. carte.spec.ts)
async function champ(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const m = window.__carte as unknown as { style?: { _layers?: Record<string, { implementation?: Record<string, unknown> }> } } | undefined;
    const l = m?.style?._layers?.["anim-champ"]?.implementation;
    return l ? { visible: l.visible as boolean, count: l.count as number, drawn: l.drawn as boolean } : null;
  });
}

async function etat(page: import("@playwright/test").Page, source: string, id: string | number, sourceLayer?: string) {
  return page.evaluate(
    ([s, i, sl]) => (window.__carte as unknown as { getFeatureState(f: object): Record<string, unknown> }).getFeatureState({ source: s, id: i, ...(sl ? { sourceLayer: sl } : {}) }),
    [source, id, sourceLayer] as const,
  );
}

test("mode animation : France par département, plusieurs pollutions, période réglable", async ({ page }) => {
  const errors = await open(page, "/");
  await page.getByRole("button", { name: /Animer dans le temps/ }).click();
  const panneau = page.getByRole("region", { name: "Animer dans le temps" });
  await expect(panneau).toBeVisible();
  await expectDrawn(page, ["anim-dep-fill"]);
  // une deuxième et une troisième pollution
  await panneau.getByTitle(/^Nitrates dans les nappes/).click();
  await panneau.getByTitle(/^Glyphosate/).click();
  await expect(panneau.getByRole("button", { name: /Glyphosate/, pressed: true })).toHaveCount(2); // la puce et la ligne de série
  // période : 2008 → 2024
  await panneau.getByLabel("Année de début").selectOption("2008");
  await panneau.getByLabel("Année de fin").selectOption("2024");
  await expect(page).toHaveURL(/anim=1.*pol=air_no2%2Cnap_no3%2Criv_gly_part.*de=2008.*a=2024/);
  const curseur = page.getByLabel("Année affichée");
  await expect(curseur).toHaveAttribute("min", "2008");
  await expect(curseur).toHaveAttribute("max", "2024");
  // par défaut, le champ continu de la pollution choisie (ici le glyphosate des rivières)
  await expect.poll(async () => (await champ(page))?.drawn, { timeout: 30_000 }).toBe(true);
  expect((await champ(page))?.count).toBeGreaterThan(500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/champ-france.png` });
  // aplats par département
  await page.getByRole("button", { name: "Départements", exact: true }).click();
  await expect.poll(async () => (await champ(page))?.visible).toBe(false);
  // le Morbihan prend une couleur l'année affichée
  await expect.poll(async () => (await etat(page, "anim-dep", "56")).on).toBe(true);
  const t0 = (await etat(page, "anim-dep", "56")).t;
  // lecture : l'année avance
  await page.getByRole("button", { name: /Lire de 2008 à 2024/ }).click();
  await expect.poll(async () => Number(await curseur.inputValue()), { timeout: 10_000 }).toBeGreaterThan(2009);
  await page.getByRole("button", { name: "Pause" }).click();
  expect((await etat(page, "anim-dep", "56")).t).not.toBe(t0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/france.png` });
  // côte à côte
  await panneau.getByRole("button", { name: "Voir côte à côte" }).click();
  const mosaique = page.getByRole("dialog", { name: "Pollutions côte à côte" });
  await expect(mosaique.locator("figure")).toHaveCount(3);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/cote-a-cote.png` });
  await page.keyboard.press("Escape");
  await expect(mosaique).toHaveCount(0);
  // quitter : les couches disparaissent, l'adresse est nettoyée
  await panneau.getByRole("button", { name: "Quitter le mode animation" }).click();
  await expect.poll(() => page.evaluate(() => !!window.__carte?.getLayer("anim-dep-fill"))).toBe(false);
  await expect(page).not.toHaveURL(/anim=1/);
  expect(errors).toEqual([]);
});

test("mode animation : un département, communes, stations et usines ensemble (lien partagé)", async ({ page }) => {
  const errors = await open(page, "/?anim=1&zone=d35&pol=robinet_no3,riv_no3,ind_co2&de=2016&a=2025");
  const panneau = page.getByRole("region", { name: "Animer dans le temps" });
  await expect(panneau.getByLabel("Territoire")).toHaveValue("d35");
  await expect(panneau).toContainText(/stations et sites/);
  await expectDrawn(page, ["anim-pts-c"]);
  // en champ, les nitrates du robinet sont lissés ; « Points » colore chaque commune
  await expect.poll(async () => (await champ(page))?.drawn, { timeout: 30_000 }).toBe(true);
  if (SHOTS) {
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}/champ-departement.png` });
  }
  await page.getByRole("button", { name: "Points", exact: true }).click();
  // Rennes (35238) colorée par ses nitrates au robinet
  await expect.poll(async () => (await etat(page, "communes-fr", 35238, "commune")).aon, { timeout: 30_000 }).toBe(true);
  await page.getByLabel("Année affichée").fill("2020");
  if (SHOTS) {
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SHOTS}/departement.png` });
  }
  expect(errors).toEqual([]);
});

test("mode animation : nappes en champ continu, de 2000 à 2025", async ({ page }) => {
  const errors = await open(page, "/?anim=1&zone=FR&pol=nap_no3&de=2000&a=2025");
  await expect.poll(async () => (await champ(page))?.drawn, { timeout: 30_000 }).toBe(true);
  await expect(page.getByRole("button", { name: "Champ", exact: true })).toHaveAttribute("aria-pressed", "true");
  const curseur = page.getByLabel("Année affichée");
  await curseur.fill("2000");
  await expect.poll(async () => (await champ(page))?.count).toBeGreaterThan(1000);
  const n2000 = (await champ(page))!.count;
  await curseur.fill("2020");
  await expect.poll(async () => (await champ(page))?.count).not.toBe(n2000);
  if (SHOTS) {
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}/champ-nappes.png` });
  }
  expect(errors).toEqual([]);
});
