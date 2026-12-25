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

test("nappes nommées : un clic ouvre la fiche de la nappe, puis celle d'un de ses points", async ({ page }) => {
  const errors = await open(page, "/?vue=nappes");
  const lieu: [number, number] = [4.3, 49.05]; // Craie de Champagne
  await aller(page, lieu, 6.5);
  await expectDrawn(page, ["masses-eau"]); // avant leur dessin, un clic ouvre la fiche du lieu
  const fiche = await cliquer(page, lieu);
  await expect(fiche).toContainText("Nappe d'eau souterraine");
  await expect(fiche.getByRole("heading", { level: 2 })).toContainText("Champagne");
  await expect(fiche).toContainText("points de mesure");
  await expect(fiche).toContainText("plus profonde");
  await expect(page).toHaveURL(/releve=masse/);
  await fiche.getByRole("listitem").first().getByRole("button").click();
  await expect(fiche).toContainText("Point d'eau souterraine");
  expect(errors).toEqual([]);
});

test("puits : de loin, un clic ouvre la fiche du point médian", async ({ page, request }) => {
  const d = (await (await request.get("/data/rendus/puits-no3.json")).json()) as Points;
  const [nom, lon, lat, , , , code] = d.rows.find((r) => Number(r[4]) > 3)!;
  const errors = await open(page, "/?vue=nappes&echelle=puits");
  await aller(page, [Number(lon), Number(lat)], 7);
  const fiche = await cliquer(page, [Number(lon), Number(lat)]);
  await expect(fiche, String(nom)).toContainText(`avec son code : ${code}`);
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
  test(`déchets des plages : un clic ouvre les relevés de la plage${plat ? ", à plat aussi" : ", de loin comme de près"}`, async ({ page, request }) => {
    const d: Points = await (await request.get("/data/plages.json")).json();
    const { plages, rows } = (await (await request.get("/data/rendus/plages.json")).json()) as { plages: string[][]; rows: number[][] };
    const k = plages.findIndex((p) => p[0] === "FR510");
    const objet = rows.find((r) => r[0] === k)!;
    const r = d.rows.find((l) => l[0] === "FR510")!;
    const lieu = ["lon", "lat"].map((c) => Number(r[d.columns.indexOf(c)])) as [number, number];
    const errors = await open(page, `/?vue=territoire&p=plages${plat ? "&plat=1" : ""}`);
    await expect.poll(() => visible(page, "rendu-plages"), { timeout: 30_000 }).toBe(plat ? "none" : "visible");
    // de loin, un objet au large désigne sa plage ; à plat, le disque est à sa place exacte
    const ici: [number, number] = plat ? lieu : [objet[3], objet[4]];
    await aller(page, ici, 7);
    const fiche = await cliquer(page, ici);
    await expect(fiche.getByRole("heading", { level: 2 })).toHaveText("Anse Pointe Garoupe");
    await expect(fiche).toContainText("Antibes");
    await expect(fiche).toContainText("fois la valeur seuil");
    await expect(page).toHaveURL(/releve=plages/);
    if (!plat) {
      await fiche.getByRole("button", { name: /fermer/i }).click();
      await aller(page, lieu, 12);
      // les objets se serrent juste devant la plage, vers le large
      const large = (Number(plages[k][4]) * Math.PI) / 180;
      await expect(async () => {
        if (await fiche.count()) return;
        const c = await page.evaluate(
          ([l, a]) => {
            const m = window.__carte!;
            const p = m.project(l as [number, number]);
            type Couche = { implementation: { toucher(x: number, y: number): { pied: { x: number; y: number } } | null } };
            const v = m.getLayer("volumes-pres") as unknown as Couche;
            for (let d = 40; d < 160; d += 4) {
              const o = v.implementation.toucher(p.x + Math.cos(a as number) * d, p.y - Math.sin(a as number) * d);
              if (o) return o.pied;
            }
            return null;
          },
          [lieu, large] as const,
        );
        expect(c).not.toBeNull();
        await page.mouse.click(c!.x, c!.y);
        await expect(fiche).toBeVisible({ timeout: 1500 });
      }).toPass();
      await expect(fiche.getByRole("heading", { level: 2 })).toHaveText("Anse Pointe Garoupe");
    }
    await page.reload();
    await expect(fiche.getByRole("heading", { level: 2 })).toHaveText("Anse Pointe Garoupe", { timeout: 30_000 });
    expect(errors).toEqual([]);
  });

for (const plat of [false, true])
  test(`médicaments : un clic ouvre les huit molécules du point${plat ? ", à plat aussi" : ""}`, async ({ page, request }) => {
    const d: { columns: string[]; rows: [string, string, number, number, ...unknown[]][] } = await (await request.get("/data/medicaments.json")).json();
    // le point comparable le plus isolé des autres
    const loin = (r: (typeof d.rows)[number]) => Math.min(...d.rows.filter((o) => o !== r).map((o) => Math.hypot(o[2] - r[2], o[3] - r[3])));
    const r = d.rows.filter((l) => l[4] != null && (l[4] as number) >= 1 && l[2] > -5 && l[3] > 41).sort((a, b) => loin(b) - loin(a))[0];
    const errors = await open(page, `/?vue=territoire&p=medicaments${plat ? "&plat=1" : ""}`);
    await aller(page, [r[2], r[3]], 10.5);
    const fiche = await cliquer(page, [r[2], r[3]], plat ? 0 : 4);
    await expect(fiche).toContainText("sur 8 en moyenne par prélèvement");
    await expect(fiche.locator("li").filter({ hasText: "Metformine" })).toContainText("diabète");
    await expect(fiche).toContainText(r[0]);
    await expect(page).toHaveURL(/releve=medicaments/);
    await page.reload();
    await expect(fiche).toContainText(r[0], { timeout: 30_000 });
    expect(errors).toEqual([]);
  });

for (const plat of [false, true])
  test(`décharges : un clic ouvre la fiche du site${plat ? ", à plat aussi" : ""}`, async ({ page, request }) => {
    const d: Points = await (await request.get("/data/dechets.json")).json();
    const errors = await open(page, `/?vue=industrie&dechets=1${plat ? "&plat=1" : ""}`);
    const v = (r: Points["rows"][number], c: string) => r[d.columns.indexOf(c)];
    const r = d.rows.find((l) => v(l, "commune") === "Fresnes-sur-Marne")!;
    const place: [number, number] = [Number(v(r, "lon")), Number(v(r, "lat"))];
    await aller(page, place, 10);
    const fiche = await cliquer(page, place, plat ? 0 : 3);
    await expect(fiche).toContainText("Fresnes-sur-Marne");
    await expect(fiche).toContainText("de méthane depuis 2006");
    await expect(page).toHaveURL(/dechets=1.*releve=dechets/);
    expect(errors).toEqual([]);
  });

test("décharges et incinérateurs : le bouton remplace les autres sites, un polluant les ramène", async ({ page }) => {
  const errors = await open(page, "/?vue=industrie&p=co2");
  const visible = (l: string) => page.evaluate((id) => window.__carte?.getLayer(id) && window.__carte.getLayoutProperty(id, "visibility"), l);
  await page.getByTestId("dechets-toggle").click();
  await expect(page.getByRole("heading", { name: "Enterrer ou brûler nos déchets" })).toBeVisible();
  await expect.poll(() => visible("rendu-dechets")).toBe("visible");
  await expect.poll(() => visible("industrie")).toBe("none");
  await page.getByRole("button", { name: "NOx", exact: true }).click();
  await expect.poll(() => visible("rendu-dechets")).toBe("none");
  await expect.poll(() => visible("industrie")).toBe("visible");
  expect(errors).toEqual([]);
});

for (const vue of ["vannes", "poids"])
  for (const plat of [false, true])
    test(`usines, ${vue} : un clic ouvre la fiche${plat ? ", à plat aussi" : ""}`, async ({ page }) => {
      const errors = await open(page, `/?vue=industrie&usines=${vue}${plat ? "&plat=1" : ""}`);
      // papeterie de Saillat : le plus gros rejet dans la Vienne, et un seul poids, l'azote
      const place: [number, number] = [0.8226, 45.8713];
      await aller(page, place, 10);
      const fiche = await cliquer(page, place, plat ? 0 : 4);
      await expect(fiche).toContainText("4 600 t de matières polluantes".replace("4 600", (4600).toLocaleString("fr-FR")));
      await expect(fiche).toContainText("Oxydes d'azote");
      await expect(page).toHaveURL(new RegExp(`usines=${vue}.*releve=usine`));
      expect(errors).toEqual([]);
    });

test("vannes et poids : l'un remplace l'autre, un polluant ramène tous les sites", async ({ page }) => {
  const errors = await open(page, "/?vue=industrie&p=co2");
  const visible = (l: string) => page.evaluate((id) => window.__carte?.getLayer(id) && window.__carte.getLayoutProperty(id, "visibility"), l);
  await page.getByTestId("usines-vannes").click();
  await expect(page.getByRole("heading", { name: "Ce que les usines versent à la rivière" })).toBeVisible();
  await expect.poll(() => visible("tuyaux")).toBe("visible");
  await expect.poll(() => visible("industrie")).toBe("none");
  await page.getByTestId("usines-poids").click();
  await expect(page.getByRole("heading", { name: "Le poids des usines dans l'air" })).toBeVisible();
  await expect.poll(() => visible("tuyaux")).toBe("none");
  await page.getByRole("button", { name: "NOx", exact: true }).click();
  await expect.poll(() => visible("usines")).toBe("none");
  await expect.poll(() => visible("industrie")).toBe("visible");
  expect(errors).toEqual([]);
});

for (const [mode, zoom, plat] of [["en cristaux, de près", 10, false], ["de loin, sur l'image", 7, false], ["à plat", 10, true]] as const)
  test(`anciennes mines : un clic ouvre la fiche du secteur, ${mode}`, async ({ page, request }) => {
    const { secteurs } = (await (await request.get("/data/mines.json")).json()) as { secteurs: Points };
    const errors = await open(page, `/?vue=territoire&p=mines${plat ? "&plat=1" : ""}`);
    const r = secteurs.rows.find((l) => l[0] === "abbaretz")!;
    const ici: [number, number] = [Number(r[2]), Number(r[3])];
    await aller(page, ici, zoom);
    const fiche = await cliquer(page, ici, 0);
    await expect(fiche.getByRole("heading", { level: 2 })).toHaveText("Abbaretz");
    await expect(fiche).toContainText("Classe E");
    await expect(fiche).toContainText("pas une pollution mesurée");
    await expect(page).toHaveURL(/releve=mines/);
    // le titre minier au même endroit a sa propre fiche
    await fiche.getByRole("button", { name: /abbaretz/i }).first().click();
    await expect(fiche).toContainText("Titre minier expiré");
    expect(errors).toEqual([]);
  });

for (const plat of [false, true])
  test(`algues vertes : un clic ouvre la fiche du secteur${plat ? ", à plat aussi" : ""}`, async ({ page, request }) => {
    const d: Points = await (await request.get("/data/algues.json")).json();
    const errors = await open(page, `/?vue=territoire&p=algues${plat ? "&plat=1" : ""}`);
    const r = d.rows.find((l) => l[0] === "saint-brieuc")!;
    const [x, y] = ["lon", "lat"].map((c) => Number(r[d.columns.indexOf(c)]));
    await aller(page, [x, y], 9.5);
    // en volume, la feuille est au large : au zoom 9,5, une soixantaine de pixels au nord de l'embouchure
    const fiche = await cliquer(page, [x, y], plat ? 0 : 75);
    await expect(fiche.getByRole("heading", { level: 2 })).toHaveText("Baie de Saint-Brieuc");
    await expect(fiche).toContainText("217 hectares");
    await expect(fiche).toContainText("32,8 mg/L");
    await expect(page).toHaveURL(/releve=algues/);
    expect(errors).toEqual([]);
  });

for (const plat of [false, true])
  test(`radioactivité : un clic ouvre la balise et sa mesure en direct${plat ? ", à plat aussi" : ""}`, async ({ page }) => {
    await page.route("**/api/radioactivite/1103", (r) => r.fulfill({ json: { mesures: [["2026-12-24T09:50:23+00:00", 96, true], ["2026-12-24T09:40:23+00:00", 104, true]] } }));
    const errors = await open(page, `/?vue=territoire&p=radio${plat ? "&plat=1" : ""}`);
    const lieu: [number, number] = [-4.256, 48.455];
    await aller(page, lieu, 10);
    const fiche = await cliquer(page, lieu, plat ? 0 : 3);
    await expect(fiche.getByRole("heading", { level: 2 })).toHaveText(/landerneau/i);
    await expect(fiche).toContainText("Niveau habituel");
    await expect(fiche).toContainText("Relevée jeudi");
    await expect(fiche).toContainText("de 96 à 104 nSv/h");
    await expect(fiche).toContainText("Rayons cosmiques");
    await expect(page).toHaveURL(/releve=radio/);
    expect(errors).toEqual([]);
  });
