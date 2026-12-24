import { expect, test, type Page } from "@playwright/test";
import { expectDrawn, open } from "./helpers";

// Un clic sur un point de mesure ouvre la fiche de ses relevés ; les cartes en volume ont aussi leur version à plat.
const visible = (page: Page, l: string) => page.evaluate((x) => (window.__carte?.getLayer(x) ? window.__carte.getLayoutProperty(x, "visibility") : null), l);
const aller = async (page: Page, center: [number, number], zoom: number) => {
  await expect.poll(() => page.evaluate(() => !!window.__carte?.getLayer("volumes-pres")), { timeout: 30_000 }).toBe(true);
  await page.evaluate(([c, z]) => window.__carte!.jumpTo({ center: c as [number, number], zoom: z as number }), [center, zoom]);
};
/** Clique `haut` pixels au-dessus d'un lieu, jusqu'à ce que la fiche s'ouvre (la carte finit peut-être de se dessiner). */
async function cliquer(page: Page, lieu: [number, number], haut = 0) {
  const fiche = page.locator("aside[aria-labelledby=pp-place-title]");
  await expect(async () => {
    if (await fiche.count()) return;
    const c = await page.evaluate((l) => window.__carte!.project(l), lieu);
    await page.mouse.click(c.x, c.y - haut);
    await expect(fiche).toBeVisible({ timeout: 1500 });
  }).toPass();
  return fiche;
}
type Points = { columns: string[]; rows: (string | number)[][] };

test("pesticides : à plat au choix, gardé d'une visite à l'autre, et retour en volume", async ({ page }) => {
  const errors = await open(page, "/?vue=territoire&p=pesticides");
  await expect.poll(() => visible(page, "rendu-pesticides"), { timeout: 30_000 }).toBe("visible");
  const choix = page.getByRole("group", { name: "Représentation de la carte" });
  await choix.getByRole("button", { name: "À plat" }).click();
  await expect.poll(() => visible(page, "rendu-pesticides")).toBe("none");
  await expectDrawn(page, ["tc-fill-fr"]);
  await expect(page).toHaveURL(/plat=1/);
  await expect(page.locator("aside[aria-label='Ce que montre la carte'] h2")).toHaveText("Où l'on achète les pesticides");
  await page.goto("/?vue=territoire&p=radon");
  await expect(page.getByRole("switch", { name: "À plat" })).toBeChecked({ timeout: 30_000 });
  await expect.poll(() => visible(page, "rendu-radon")).toBe("none");
  await choix.getByRole("button", { name: "En volume" }).click();
  await expect.poll(() => visible(page, "rendu-radon")).toBe("visible");
  await expect(page).not.toHaveURL(/plat=1/);
  expect(errors).toEqual([]);
});

for (const plat of [false, true])
  test(`baignade : un clic ouvre les prélèvements du site${plat ? ", à plat aussi" : ""}`, async ({ page, request }) => {
    const b: Points = await (await request.get("/data/baignade.json")).json();
    const [n, x, y] = ["nom", "lon", "lat"].map((c) => b.columns.indexOf(c));
    const site = b.rows.find((r) => r[n] === "LAC D'AYDAT") ?? b.rows[0];
    const errors = await open(page, `/?vue=territoire&p=baignade${plat ? "&plat=1" : ""}`);
    const lieu: [number, number] = [Number(site[x]), Number(site[y])];
    await aller(page, lieu, 9);
    const fiche = await cliquer(page, lieu, plat ? 0 : 4);
    await expect(fiche.getByRole("heading", { level: 2 })).toHaveText(/lac d'aydat/i);
    await expect(fiche).toContainText("Escherichia coli");
    await expect(fiche.getByRole("link", { name: "Page officielle de ce site" })).toHaveAttribute("href", /consultSite\.do\?dptddass=063&site=063\d{6}/);
    await fiche.getByRole("button", { name: /^2023/ }).click();
    await expect(fiche.locator("tbody tr").first()).toBeVisible();
    await expect(page).toHaveURL(/releve=baignade/);
    await page.keyboard.press("Escape");
    await expect(fiche).toHaveCount(0);
    expect(errors).toEqual([]);
  });

test("littoral : le haut de l'éprouvette ouvre la fiche, et le lien la rouvre", async ({ page, request }) => {
  const d: Points = await (await request.get("/data/rocch.json")).json();
  const errors = await open(page, "/?vue=territoire&p=littoral");
  const r = d.rows.find((l) => l[0] === "001-P-022") ?? d.rows[0];
  const lieu: [number, number] = [Number(r[2]), Number(r[3])];
  await aller(page, lieu, 9.4);
  const fiche = await cliquer(page, lieu, 60);
  await expect(fiche.getByRole("heading", { level: 2 })).toHaveText(String(r[1]));
  await expect(fiche).toContainText("Cadmium");
  await expect(page).toHaveURL(/releve=littoral/);
  await page.reload();
  await expect(fiche.getByRole("heading", { level: 2 })).toHaveText(String(r[1]), { timeout: 30_000 });
  await fiche.getByRole("button", { name: "Voir la commune" }).click();
  await expect(fiche).toContainText("Mon environnement");
  expect(errors).toEqual([]);
});

test("nappes : un point de mesure ouvre ses trois polluants", async ({ page, request }) => {
  const d: Points = await (await request.get("/data/nappes.json")).json();
  const errors = await open(page, "/?vue=nappes&echelle=points");
  const r = d.rows.find((l) => l[0] === "BSS002NAAA") ?? d.rows[0];
  const lieu: [number, number] = [Number(r[2]), Number(r[3])];
  await aller(page, lieu, 11);
  const fiche = await cliquer(page, lieu);
  await expect(fiche).toContainText("Atrazine déséthyl");
  // plusieurs points d'eau partagent souvent la même position : la liste les donne tous
  await fiche.getByRole("combobox").selectOption(String(r[0]));
  await expect(fiche).toContainText(`avec son code : ${r[0]}`);
  expect(errors).toEqual([]);
});

for (const plat of [false, true])
  test(`stations d'épuration : un clic ouvre l'avis de l'État${plat ? ", à plat aussi" : ""}`, async ({ page, request }) => {
    const d: Points = await (await request.get("/data/steu.json")).json();
    const errors = await open(page, `/?vue=territoire&p=steu${plat ? "&plat=1" : ""}`);
    const r = d.rows.find((l) => l[0] === "0515012V006")!;
    const [x, y] = ["lon", "lat"].map((c) => Number(r[d.columns.indexOf(c)]));
    await aller(page, [x, y], 10);
    const fiche = await cliquer(page, [x, y], plat ? 0 : 3);
    await expect(fiche.getByRole("heading", { level: 2 })).toHaveText(/aurillac/i);
    await expect(fiche).toContainText("non conforme deux années de suite");
    await expect(fiche).toContainText("Phosphore");
    await expect(page).toHaveURL(/releve=steu/);
    await page.reload();
    await expect(fiche.getByRole("heading", { level: 2 })).toHaveText(/aurillac/i, { timeout: 30_000 });
    expect(errors).toEqual([]);
  });

for (const plat of [false, true])
  test(`ondes des antennes : un clic ouvre les mesures du secteur${plat ? ", à plat aussi" : ""}`, async ({ page, request }) => {
    const d: Points = await (await request.get("/data/ondes.json")).json();
    const errors = await open(page, `/?vue=territoire&p=ondes${plat ? "&plat=1" : ""}`);
    const [lon, lat] = d.rows.find((l) => Math.hypot(Number(l[0]) - 4.85, Number(l[1]) - 45.75) < 0.02)!.map(Number);
    await aller(page, [lon, lat], 10);
    if (plat) await expectDrawn(page, ["ondes"]);
    else expect(await visible(page, "ondes")).toBe("none");
    const fiche = await cliquer(page, [lon, lat]);
    await expect(fiche).toContainText("Ondes des antennes");
    await expect(fiche).toContainText("la plus basse des limites légales");
    await expect(page).toHaveURL(/releve=ondes/);
    const titre = await fiche.getByRole("heading", { level: 2 }).innerText();
    await page.reload();
    await expect(fiche.getByRole("heading", { level: 2 })).toHaveText(titre, { timeout: 30_000 });
    expect(errors).toEqual([]);
  });

for (const theme of ["papier", "sombre"])
  test(`ondes des antennes : les cordes se dessinent, fond ${theme}, de loin comme de près`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("pp-theme", t), theme);
    const errors = await open(page, "/?vue=territoire&p=ondes");
    const dessinees = () =>
      page.evaluate(() => {
        const c = (window.__carte?.getLayer("cordes") as unknown as { implementation?: { visible: boolean; drawn: boolean; state: string } } | undefined)?.implementation;
        return c ? `${c.visible} ${c.drawn} ${c.state}` : null;
      });
    await expect.poll(dessinees, { timeout: 30_000 }).toBe("true true ok");
    for (const z of [8, 12]) {
      await aller(page, [2.35, 48.85], z);
      await expect.poll(dessinees).toBe("true true ok");
    }
    expect(errors).toEqual([]);
  });
