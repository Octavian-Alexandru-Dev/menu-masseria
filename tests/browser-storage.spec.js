import { test, expect } from "@playwright/test";
import { TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE } from "./helpers/phone";

// IndexedDB che non risponde (src/browserStorage.js): né successo né errore.
// Firebase la aspetta prima di contattare il server: senza il ripiego l'app
// resta su "Caricamento…" per sempre.
const hangIndexedDB = (page) => page.addInitScript(() => {
  globalThis.IDBFactory.prototype.open = () => new globalThis.EventTarget();
});
const flag = (page) => page.evaluate(() => globalThis.sessionStorage.getItem("mdp.noIndexedDB"));

test("menù pubblico: con l'archivio del browser bloccato si carica lo stesso", async ({ page }) => {
  await hangIndexedDB(page);
  await page.goto("/");
  await expect(page.getByRole("navigation")).toBeVisible({ timeout: 15_000 });
  expect(await flag(page)).not.toBeNull();
});

test("in un browser sano l'archivio si usa e la pagina non si ricarica", async ({ page }) => {
  let loads = 0;
  page.on("load", () => { loads += 1; });
  await page.goto("/");
  await expect(page.getByRole("navigation")).toBeVisible();
  expect(await flag(page)).toBeNull();
  expect(loads).toBe(1);
  expect(await page.evaluate(async () => (await globalThis.indexedDB.databases()).some((d) => d.name.startsWith("firestore/")))).toBe(true);
});

test.describe("area staff dal telefono", () => {
  test.use(PHONE);
  test("con l'archivio bloccato si accede, si vedono i tavoli e l'accesso resta dopo un ricaricamento", async ({ page }) => {
    test.setTimeout(60_000);
    await hangIndexedDB(page);
    await page.goto("/?area=staff");
    // Prima la ricarica senza archivio, poi la schermata di accesso.
    await expect.poll(() => flag(page).catch(() => null), { timeout: 15_000 }).not.toBeNull();
    await staffLogin(page, TEST_WAITER);
    await expect(page.getByRole("button", { name: /nuovo tavolo/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("region", { name: "Note per la sala" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: /nuovo tavolo/i })).toBeVisible({ timeout: 15_000 });
  });
});
