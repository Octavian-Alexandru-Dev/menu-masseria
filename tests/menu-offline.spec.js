/* global document, innerWidth, caches */
// Il menù dei clienti da tenere: il PDF fatto sul telefono e la pagina che si apre senza rete.
import { readFileSync } from "node:fs";
import { test, expect } from "./helpers/test.js";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import { PHONE } from "./helpers/phone";
import { readPdf } from "./helpers/pdfText";
import { resetMenus, saveMenu } from "./helpers/menus";
import { menuPdf } from "../src/menuPdf.js";
import { THEMES, UI_STRINGS } from "../src/shared.jsx";

test.use({ ...PHONE, serviceWorkers: "allow" });

const pdfButton = (page) => page.getByRole("button", { name: "Scarica il menù in PDF" });
async function download(page, button = pdfButton(page)) {
  const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
  return { name: file.suggestedFilename(), ...await readPdf(readFileSync(await file.path())) };
}

/* ------------------------------------ PDF ------------------------------------ */

const payload = (more) => ({ restaurantName: "Locale", tagline: "", location: "Qui", variant: null, footerNote: "", lang: "it", generatedDate: "31/12/2026", categories: [], ...more });
const dish = (n, more) => ({ id: `d${n}`, name: `Piatto ${n}`, price: "8,00", included: false, tag: "", description: "", ...more });
const make = async (more, theme = "minimal") => readPdf(await menuPdf({ payload: payload(more), theme: THEMES[theme], ui: UI_STRINGS.it, address: "menu.example.it" }));

test("un menù lungo va su più pagine: ogni piatto una volta sola, mai staccato dal prezzo né il titolo dai piatti", async () => {
  const items = Array.from({ length: 60 }, (_, i) => dish(i, { price: `${i + 1},00`, description: i % 3 ? "" : "con olio nuovo e pane di casa ".repeat(5) }));
  const { pages, lines } = await make({ categories: [{ id: "a", name: "Primi", subtitle: "", items: items.slice(0, 31) }, { id: "b", name: "Secondi", subtitle: "Dalla brace", items: items.slice(31) }] });
  expect(pages.length).toBeGreaterThan(3);
  for (const item of items) {
    expect(lines.filter((l) => l === item.name)).toHaveLength(1);
    expect(pages.find((p) => p.includes(item.name))).toContain(`€ ${item.price}`);
  }
  expect(pages.find((p) => p.includes("Secondi"))).toContain("Piatto 31");
  pages.forEach((p, i) => expect(p.at(-1)).toBe(`Aggiornato al 31/12/2026 · menu.example.it · ${i + 1}/${pages.length}`));
});

test("prezzi particolari, etichette, menù a prezzo fisso e caratteri che il PDF non ha", async () => {
  const items = [dish(1, { price: "SU RICHIESTA" }), dish(2, { included: true, price: "0,00" }), dish(3, { price: "", tag: "Rosso" }), dish(4, { name: "Ţuică 🍷 perché però «così»", price: "3,00" }), dish(5, { name: "Parolalunghissima".repeat(8) })];
  for (const theme of Object.keys(THEMES)) {
    const { title, lines } = await make({ variant: { name: "Domenica", fixedPrice: "30,00", included: "antipasto e primo" }, footerNote: "Coperto 2 €", categories: [{ id: "a", name: "Tutto", subtitle: "", items }] }, theme);
    expect(title).toBe("Locale — Domenica");
    for (const text of ["€ 30,00 a persona", "antipasto e primo", "Su richiesta", "Incluso", "ROSSO", "Tuica perché però «così»", "Coperto 2 €"]) expect(lines).toContain(text);
    expect(lines).not.toContain("€ "); // senza prezzo, niente simbolo da solo
  }
});

test("dal telefono si scarica il PDF con i piatti della pagina, nella lingua scelta", async ({ page }) => {
  await page.goto("/");
  await expect(pdfButton(page)).toBeVisible();
  expect((await pdfButton(page).boundingBox()).height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const italian = await download(page);
  expect(italian.name).toBe("menu-masseria-demo.pdf");
  expect(italian.lines).toEqual(expect.arrayContaining(["Masseria Demo", "Antipasti", "Bruschetta"]));
  expect(italian.lines.at(-1)).toMatch(/^Aggiornato al \d+\/\d+\/\d{4} · /);
  await page.getByRole("button", { name: "EN", exact: true }).click();
  const english = await download(page, page.getByRole("button", { name: "Download the menu as PDF" }));
  expect(english.name).toBe("menu-masseria-demo-en.pdf");
  expect(english.lines.at(-1)).toMatch(/^Updated on /);
});

test.describe("Un altro menù", () => {
  test.beforeEach(resetMenus);
  test.afterEach(resetMenus);

  test("dal suo indirizzo si scarica quello, senza i piatti nascosti o solo del personale", async ({ page }) => {
    await saveMenu("domenica", { name: "Domenica", fixedPrice: "30,00", included: "antipasto e primo", categories: [{ id: "c", name: "Portate", visible: true, items: [
      { id: "1", name: "Agnello", price: "4,00", visible: true }, { id: "2", name: "Nascosto", price: "1,00", visible: false }, { id: "3", name: "Interno", price: "1,00", visible: true, staffOnly: true },
    ] }] });
    await page.goto("/m/domenica");
    const { name, lines } = await download(page);
    expect(name).toBe("menu-masseria-demo-domenica.pdf");
    expect(lines).toEqual(expect.arrayContaining(["Domenica", "€ 30,00 a persona", "Agnello", "€ 4,00"]));
    expect(lines).not.toContain("Nascosto");
    expect(lines).not.toContain("Interno");
    expect(lines.at(-1)).toContain("/m/domenica");
  });
});

test("se il PDF non si può preparare lo dice, e si può riprovare", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, "serviceWorker", { value: undefined }); });
  let broken = true;
  await page.route("**/assets/menuPdf-*.js", (route) => (broken ? route.abort() : route.continue()));
  await page.goto("/");
  await pdfButton(page).click();
  await expect(page.getByRole("alert")).toHaveText("PDF non riuscito: controlla la rete e riprova.");
  await expect(pdfButton(page)).toBeEnabled();
  broken = false;
  await page.reload();
  expect((await download(page)).lines).toContain("Bruschetta");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

/* --------------------------------- senza rete --------------------------------- */

const ready = (page) => expect(page.getByRole("status")).toHaveText("Il menù si apre anche senza rete.");

test("visto una volta, il menù si riapre senza rete: ricerca, PDF e avviso con la data; con la rete l'avviso sparisce", async ({ page, context }) => {
  await page.goto("/");
  await ready(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("mdp.menuSeenOn"))).toBeTruthy();
  await context.setOffline(true);
  await page.goto("/?da=qr"); // un'altra apertura, non la pagina che era già lì
  await expect(page.getByText("Bruschetta", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText(/^Sei senza rete: questo è il menù salvato sul telefono\. Aggiornato al \d+\/\d+\/\d{4}\.$/);
  await expect(page.getByRole("img", { name: /Fattoria/ })).toHaveJSProperty("complete", true);
  expect(await page.getByRole("img", { name: /Fattoria/ }).evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  expect((await download(page)).lines).toContain("Bruschetta");
  await page.getByRole("textbox", { name: /cerca un piatto/i }).fill("tiramisù");
  await expect(page.getByText("Tiramisù", { exact: true })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole("status")).not.toContainText("senza rete:");
});

test("la copia per i clienti non tocca l'area del personale né l'HACCP", async ({ page, context }) => {
  await page.goto("/");
  await ready(page);
  const kept = await page.evaluate(async () => (await Promise.all((await caches.keys()).filter((k) => k.startsWith("menu-shell-")).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  expect(kept).toContain("/");
  expect(kept.filter((f) => /StaffHome|Till|firebase-auth/.test(f))).toEqual([]);
  await page.goto("/?area=staff"); // con la rete, come sempre
  await expect(page.getByRole("textbox", { name: "Nome utente", exact: true })).toBeVisible();
  await context.setOffline(true);
  for (const path of ["/?area=staff", "/cameriere", "/haccp/"]) await expect(page.goto(path), path).rejects.toThrow(/ERR_INTERNET_DISCONNECTED/);
});

test("alla cassa non si installa niente", async ({ page }) => {
  await installDesktopBridgeMock(page);
  await page.goto("/");
  await expect(pdfButton(page)).toBeVisible();
  await page.waitForLoadState("load");
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});
