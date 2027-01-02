// Gerarchia delle Impostazioni in stile macOS (src/core/settingsTree.js,
// src/settings/SettingsHub.jsx, src/MenuSettings.jsx):
//  - regole permanenti (max 7 categorie, max 6 voci/categoria, parole chiave obbligatorie);
//  - ricerca istantanea insensibile a maiuscole e accenti;
//  - navigazione a 2 livelli + ricerca sia sul telefono (393px) sia alla cassa.
import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, sheet, navTo } from "./helpers/phone";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import {
  MAX_ITEMS_PER_CATEGORY, MAX_SETTINGS_CATEGORIES, SETTINGS_CATEGORIES,
  categoryOfSetting, searchSettings, settingsByCategory, settingsTreeProblems,
} from "../src/core/settingsTree.js";

test.describe("Regole permanenti della gerarchia Impostazioni (logica)", () => {
  test("il catalogo rispetta tutti i limiti di categorie, voci e parole chiave", () => {
    expect(settingsTreeProblems()).toEqual([]);
    expect(SETTINGS_CATEGORIES.length).toBeLessThanOrEqual(MAX_SETTINGS_CATEGORIES);
    for (const g of settingsByCategory()) {
      expect(g.items.length).toBeLessThanOrEqual(MAX_ITEMS_PER_CATEGORY);
    }

    // Guardia: se qualcuno supera i limiti o dimentica le parole chiave, il controllo fallisce.
    const tooManyCats = Array.from({ length: MAX_SETTINGS_CATEGORIES + 1 }, (_, i) => ({ id: `c${i}`, label: `Cat ${i}`, description: "d" }));
    expect(settingsTreeProblems(tooManyCats, tooManyCats.map((c) => ({ key: c.id, category: c.id, label: c.label, description: "d", keywords: ["a", "b"] })))[0])
      .toMatch(/troppe categorie/);

    const overflowItems = Array.from({ length: MAX_ITEMS_PER_CATEGORY + 1 }, (_, i) => ({
      key: `k${i}`, category: "locale_menu", label: `Voce ${i}`, description: "d", keywords: ["uno", "due"],
    }));
    expect(settingsTreeProblems([SETTINGS_CATEGORIES[0]], overflowItems)[0]).toMatch(/troppe voci/);
    expect(settingsTreeProblems([SETTINGS_CATEGORIES[0]], [{ key: "x", category: "locale_menu", label: "X", description: "d", keywords: ["solo"] }])[0])
      .toMatch(/parole chiave/);
  });

  test("la ricerca trova le impostazioni per parola chiave, nome, categoria e senza accenti", () => {
    expect(searchSettings("pin").map((i) => i.key)).toContain("tillLock");
    expect(searchSettings("mucca").map((i) => i.key)).toContain("haccpPrint");
    expect(searchSettings("celiaci").map((i) => i.key)).toContain("seatKinds");
    expect(searchSettings("novita sito").map((i) => i.key)).toContain("news");
    expect(searchSettings("qr").map((i) => i.key)).toEqual(expect.arrayContaining(["print", "receiptStyle"]));
    expect(searchSettings("zzzz-inesistente")).toEqual([]);
    expect(categoryOfSetting("receiptStyle")?.label).toBe("Stampe e Cassa");
  });
});

test.describe("Telefono (393px) — navigazione a categorie e ricerca istantanea", () => {
  test.use(PHONE);

  test("mostra le 6 categorie, entra in una categoria, torna indietro e filtra con la ricerca", async ({ page }) => {
    await page.goto("/cameriere");
    await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();

    const hub = sheet(page, "Impostazioni del menù");
    await expect(hub.getByRole("list", { name: "Categorie impostazioni" }).getByRole("listitem")).toHaveCount(6);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);

    // Livello 1 → Livello 2 (Stampe e Cassa) → Livello 3 (Blocco cassa) → Indietro → Livello 2 → Indietro → Livello 1
    await hub.getByRole("button", { name: /^Stampe e Cassa/ }).click();
    const cat = sheet(page, "Stampe e Cassa");
    await expect(cat.getByRole("button", { name: /^Blocco cassa/ })).toBeVisible();
    await expect(cat.getByRole("button", { name: /^Scontrino del conto/ })).toBeVisible();
    expect((await cat.getByRole("button", { name: /^Blocco cassa/ }).boundingBox()).height).toBeGreaterThanOrEqual(48);

    await cat.getByRole("button", { name: /^Blocco cassa/ }).click();
    const panel = sheet(page, "Blocco cassa");
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Impostazioni", exact: true }).click();
    await expect(cat).toBeVisible();
    await cat.getByRole("button", { name: "Impostazioni", exact: true }).click();
    await expect(hub.getByRole("list", { name: "Categorie impostazioni" })).toBeVisible();

    // Ricerca istantanea per parola chiave + stato vuoto + svuota
    const search = hub.getByRole("searchbox", { name: "Cerca un'impostazione" });
    await search.fill("mucca");
    await expect(hub.getByRole("button", { name: /^Stampa stato HACCP/ })).toBeVisible();
    await search.fill("non-esiste-proprio");
    await expect(hub.getByText(/Nessuna impostazione trovata/)).toBeVisible();
    await hub.getByRole("button", { name: "Svuota ricerca impostazioni" }).click();
    await expect(hub.getByRole("list", { name: "Categorie impostazioni" })).toBeVisible();
  });
});

test.describe("Cassa — Impostazioni gerarchiche nella barra laterale", () => {
  test("dalla cassa si naviga per categorie e si trova subito un'impostazione con la ricerca", async ({ page }) => {
    await installDesktopBridgeMock(page);
    await page.goto("/cameriere");
    await staffLogin(page, TEST_ADMIN);
    await page.getByRole("navigation", { name: "Sezioni" }).getByRole("button", { name: "Menù", exact: true }).click();
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();

    const hub = page.getByRole("region", { name: "Impostazioni del menù" });
    await expect(hub.getByRole("list", { name: "Categorie impostazioni" }).getByRole("listitem")).toHaveCount(6);
    await hub.getByRole("searchbox", { name: "Cerca un'impostazione" }).fill("automazioni");
    await hub.getByRole("button", { name: /^Automazioni/ }).click();
    await expect(page.getByRole("region", { name: "Automazioni" })).toBeVisible();
  });
});
