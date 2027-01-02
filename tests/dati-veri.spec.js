import { execFileSync } from "node:child_process";
import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE } from "./helpers/phone";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import { DOCUMENTS_URL, FIRESTORE_PORT, PROJECT_ID } from "./helpers/emulatorPorts.js";

// L'app con una copia dei dati del locale, senza nomi di persone: nomi lunghi,
// campi mancanti e quantità che i dati di prova fissi non hanno. Si lancia solo
// dove la copia esiste (mai su GitHub: questo repository è pubblico):
//   MDP_DATI_VERI=../coordinamento/copia-dati.mjs npx playwright test dati-veri
const TOOL = process.env.MDP_DATI_VERI;
test.skip(!TOOL, "Copia dei dati del locale non indicata (MDP_DATI_VERI).");
test.describe.configure({ mode: "serial", timeout: 90_000 });

// In beforeEach, non in beforeAll: il ritorno ai dati di partenza (helpers/test.js)
// avviene subito prima del primo test e cancellerebbe la copia.
test.beforeEach(async () => {
  execFileSync(process.execPath, [TOOL, "carica", "menu"], { env: { ...process.env, COPIA_PROGETTO: PROJECT_ID, COPIA_PORTA: String(FIRESTORE_PORT) }, stdio: "inherit" });
  const orders = await ownerGet("orders?pageSize=300");
  expect(JSON.stringify(orders), "nell'emulatore c'è la copia, non i dati finti").toMatch(/Persona \d+/);
  expect(JSON.stringify(orders)).not.toContain("Cameriere di test");
});

const ownerGet = async (path) => (await fetch(`${DOCUMENTS_URL}/${path}`, { headers: { Authorization: "Bearer owner" } })).json();

// Ciò che si vede quando un dato manca o ha una forma inattesa.
const BROKEN = /\bundefined\b|\bNaN\b|Invalid Date|\[object Object\]/;

function collectErrors(page) {
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

async function visitSections(page) {
  const nav = page.getByRole("navigation", { name: "Sezioni" });
  await expect(nav).toBeVisible({ timeout: 20_000 });
  const names = await nav.getByRole("button").evaluateAll((all) => all.map((b) => b.getAttribute("aria-label") || b.textContent.trim()));
  expect(names.length).toBeGreaterThan(2);
  for (const [i, name] of names.entries()) {
    await test.step(name, async () => {
      await nav.getByRole("button").nth(i).click();
      await expect(page.getByText(/^Caricamento/)).toHaveCount(0, { timeout: 15_000 });
      expect(await page.locator("body").innerText(), name).not.toMatch(BROKEN);
      const overflow = await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.document.documentElement.clientWidth);
      expect(overflow, `${name}: niente scorrimento di lato`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: test.info().outputPath(`${i}-${name.replace(/[^\p{L}]+/gu, "-")}.png`) });
      await page.keyboard.press("Escape");
    });
  }
}

test.describe("Telefono", () => {
  test.use(PHONE);

  test("il menù dei clienti mostra i piatti del locale", async ({ page }) => {
    const errors = collectErrors(page);
    const menu = await ownerGet("menu/data");
    const dishes = menu.fields.categories.arrayValue.values.flatMap((c) => c.mapValue.fields.items.arrayValue.values || []).map((i) => i.mapValue.fields).filter((i) => i.visible?.booleanValue !== false);
    await page.goto("/");
    await expect(page.getByText(dishes[0].name.stringValue, { exact: true }).first()).toBeVisible({ timeout: 20_000 });
    expect(await page.locator("body").innerText()).not.toMatch(BROKEN);
    await page.screenshot({ path: test.info().outputPath("menu.png") });
    expect(errors).toEqual([]);
  });

  test("ogni sezione dell'area riservata si apre", async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_ADMIN);
    await visitSections(page);
    expect(errors).toEqual([]);
  });
});

test("Cassa: ogni sezione si apre", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errors = collectErrors(page);
  await installDesktopBridgeMock(page);
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_ADMIN);
  await visitSections(page);
  expect(errors).toEqual([]);
});
