import { test, expect } from "./helpers/test.js";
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

test("menù pubblico: con il solo archivio di Firestore bloccato da un'altra scheda si carica lo stesso", async ({ page, context }) => {
  // Una transazione che non finisce mai: gli altri archivi rispondono, quello di Firestore no.
  await page.goto("/");
  await expect(page.getByRole("navigation")).toBeVisible();
  await page.goto("/logo.jpg");
  await page.evaluate(async () => {
    const { indexedDB } = globalThis;
    const name = (await indexedDB.databases()).map((d) => d.name).find((n) => n.startsWith("firestore/"));
    const db = await new Promise((resolve) => { const q = indexedDB.open(name); q.onsuccess = () => resolve(q.result); });
    const stores = [...db.objectStoreNames];
    const store = db.transaction(stores, "readwrite").objectStore(stores[0]);
    const keepBusy = () => { store.count().onsuccess = keepBusy; };
    keepBusy();
  });
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("navigation")).toBeVisible({ timeout: 15_000 });
  expect(await flag(other)).not.toBeNull();
});

test("menù pubblico: server irraggiungibile e niente in memoria → messaggio con «Ricarica pagina»; se torna, il menù compare da solo", async ({ page }) => {
  test.setTimeout(90_000);
  const server = /google\.firestore/;
  await page.route(server, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("status")).toContainText("Connessione lenta", { timeout: 25_000 });
  await expect(page.getByRole("button", { name: "Ricarica pagina" })).toBeVisible();
  await page.unroute(server);
  await expect(page.getByRole("navigation")).toBeVisible({ timeout: 45_000 });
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
  test("con molti cookie di altri progetti su localhost si accede e si vedono i tavoli", async ({ page, context }) => {
    // Oltre gli 8 KB l'emulatore risponde senza l'intestazione CORS (src/firebase-db.js).
    await context.addCookies([1, 2, 3, 4].map((n) => (
      { name: `altro-progetto-${n}`, value: "a".repeat(3000), domain: "localhost", path: "/" })));
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_WAITER);
    await expect(page.getByRole("button", { name: /nuovo tavolo/i })).toBeVisible({ timeout: 15_000 });
    expect(await flag(page)).toBeNull();
  });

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
