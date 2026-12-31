import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { CODE, customToken, fakeAccountService } from "./helpers/accountService.js";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, logout } from "./helpers/phone";
import { accessStep, isOurSite, linkedApp, readHash } from "../src/core/appAccess.js";
import { installDesktopBridgeMock } from "./helpers/desktopBridge.js";

// Passare tra menù, HACCP e assistente senza riscrivere la password
// (docs/accesso-unico.md). Il servizio è simulato; l'accesso è vero.
test("regole: cosa porta l'indirizzo, e quando si chiede prima di entrare", () => {
  expect(readHash(`#accesso=${CODE}`)).toEqual({ kind: "accesso", code: CODE });
  expect(readHash("#accesso=corto")).toBeNull();
  expect(readHash("#altro")).toBeNull();
  expect(linkedApp("haccp")).toBe("haccp");
  expect(linkedApp("https://altro.example")).toBeNull();
  expect(linkedApp("constructor")).toBeNull();
  expect(isOurSite("https://haccp.test/x", ["https://haccp.test/"])).toBe(true);
  expect(isOurSite("", ["https://haccp.test/"])).toBe(false);
  expect(isOurSite("https://haccp.test.altro.example/", ["https://haccp.test/"])).toBe(false);
  expect(accessStep({ currentUid: null, codeUid: null, trusted: true })).toBe("enter");
  expect(accessStep({ currentUid: null, codeUid: "a", trusted: false })).toBe("ask");
  expect(accessStep({ currentUid: "b", codeUid: "a", trusted: true })).toBe("ask");
  expect(accessStep({ currentUid: "a", codeUid: "a", trusted: false })).toBe("ignore");
});

test.describe("Dal telefono", () => {
  test.use(PHONE);
  const HACCP = "https://haccp.masseria-della-piana.it";
  const ASSISTANT = "https://automation-bot.automation-bot.workers.dev";
  const nav = (page) => page.getByRole("navigation", { name: "Sezioni" });
  const uidOf = async (page) => page.evaluate(() => new Promise((resolve, reject) => {
    const open = globalThis.indexedDB.open("firebaseLocalStorageDb");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const all = open.result.transaction("firebaseLocalStorage").objectStore("firebaseLocalStorage").getAll(); all.onsuccess = () => resolve(all.result[0]?.value.uid || null); };
  }));
  const signedIn = async (page, account) => { await page.goto("/?area=staff"); await staffLogin(page, account); await expect(nav(page)).toBeVisible(); return uidOf(page); };
  const fakeHaccp = (page) => page.route(`${HACCP}/**`, (r) => r.fulfill({ contentType: "text/html", body: "<title>HACCP</title>" }));
  const arrive = (who) => ({ "accesso/chi": { ok: true, ...who }, "accesso/scambio": () => ({ ok: true, uid: who.uid, nome: who.nome, sessione: "s1", token: customToken(who.uid) }) });

  test("l'assistente, che sta su un altro sito, si apre già dentro; se il servizio non risponde resta il collegamento con il nome utente", async ({ page }) => {
    const calls = await fakeAccountService(page, { "accesso/codice": (b) => (b.sessione ? { ok: false, error: { code: "UNAVAILABLE", message: "spento" } } : { ok: true, url: `${ASSISTANT}/#accesso=xyz`, sessione: "s1" }) });
    await page.route(`${ASSISTANT}/**`, (r) => r.fulfill({ contentType: "text/html", body: "<title>Assistente</title>" }));
    await signedIn(page, TEST_WAITER);
    await page.getByRole("banner").getByRole("link", { name: "Assistente" }).click();
    await expect(page).toHaveURL(`${ASSISTANT}/#accesso=xyz`);
    expect(calls.find((c) => c.path === "accesso/codice").body).toMatchObject({ per: "assistente", tokens: { menu: expect.any(String) } });
    await page.goto("/?area=staff");
    await page.getByRole("banner").getByRole("link", { name: "Assistente" }).click();
    await expect(page).toHaveURL(/workers\.dev\/\?utente=/);
  });

  test("l'HACCP sta sullo stesso sito: ci si va senza chiedere un codice", async ({ page }) => {
    const calls = await fakeAccountService(page, {});
    await page.route("**/haccp/", (r) => r.fulfill({ contentType: "text/html", body: "<title>HACCP</title>" }));
    await signedIn(page, TEST_WAITER);
    await page.getByRole("banner").getByRole("link", { name: "HACCP" }).click();
    await expect(page).toHaveURL(/\/haccp\/$/);
    expect(calls.map((c) => c.path)).not.toContain("accesso/codice");
  });

  test("arrivando dall'HACCP si entra da soli, senza login; il codice sparisce dall'indirizzo", async ({ page, browser, baseURL }) => {
    const other = await (await browser.newContext(PHONE)).newPage();
    const uid = await signedIn(other, TEST_WAITER);
    await other.context().close();
    const calls = await fakeAccountService(page, arrive({ uid, nome: "Marco" }));
    // Da https a http (i test) il browser tace da dove si arriva: tra i siti veri, tutti https, lo dice da solo.
    await page.route(`${HACCP}/**`, (r) => r.fulfill({ contentType: "text/html", body: `<a referrerpolicy="origin" href="${new URL(`/?area=staff#accesso=${CODE}`, baseURL)}">Sala</a>` }));
    await page.goto(HACCP);
    await page.getByRole("link", { name: "Sala" }).click();
    await expect(nav(page)).toBeVisible();
    expect(await uidOf(page)).toBe(uid);
    expect(page.url()).not.toContain("accesso");
    expect(calls.map((c) => c.path)).not.toContain("accesso/chi");
    expect(calls.find((c) => c.path === "accesso/scambio").body).toEqual({ codice: CODE, per: "menu" });
  });

  test("un collegamento ricevuto da fuori chiede prima chi sei; con «No» resta il login", async ({ page }) => {
    const calls = await fakeAccountService(page, arrive({ uid: "altro", nome: "Ada" }));
    await page.goto(`/?area=staff#accesso=${CODE}`);
    await expect(page.getByText("Vuoi entrare come Ada?")).toBeVisible();
    await page.getByRole("button", { name: "No", exact: true }).click();
    await expect(page.getByRole("button", { name: "Accedi", exact: true })).toBeVisible();
    expect(calls.map((c) => c.path)).not.toContain("accesso/scambio");
  });

  test("codice scaduto: chi è fuori lo legge e va al login, chi è già dentro non se ne accorge", async ({ page }) => {
    const expired = { ok: false, error: { code: "CODE_EXPIRED", message: "Collegamento scaduto: torna indietro e riprova." } };
    await fakeAccountService(page, { "accesso/chi": expired });
    await page.goto(`/?area=staff#accesso=${CODE}`);
    await expect(page.getByText("Collegamento scaduto")).toBeVisible();
    await page.getByRole("button", { name: "Entra con la password" }).click();
    await staffLogin(page, TEST_WAITER);
    await expect(nav(page)).toBeVisible();
    await page.goto(`/?area=staff&x=1#accesso=${CODE}`);
    await expect(nav(page)).toBeVisible();
    await expect(page.getByText("Collegamento scaduto")).toHaveCount(0);
  });

  test("«Entra con l'account del menù» dall'HACCP: login qui, poi si torna di là già dentro", async ({ page }) => {
    await fakeAccountService(page, { "accesso/codice": { ok: true, url: `${HACCP}/#accesso=xyz`, sessione: "s1" } });
    await fakeHaccp(page);
    await page.goto("/?area=staff&collega=haccp");
    await expect(page.getByRole("button", { name: "Accedi", exact: true })).toBeVisible();
    expect(page.url()).not.toContain("collega");
    await staffLogin(page, TEST_WAITER);
    await expect(page).toHaveURL(`${HACCP}/#accesso=xyz`);
  });

  test("«Esci» lo dice alle altre app; usciti da un'altra app, si esce anche qui", async ({ page }) => {
    let open = true;
    const calls = await fakeAccountService(page, { "accesso/codice": { ok: true, url: "/?area=staff&tornato=1", sessione: "s1" }, "accesso/aperta": () => ({ ok: true, aperta: open }) });
    await signedIn(page, TEST_ADMIN);
    await page.getByRole("banner").getByRole("link", { name: "Assistente" }).click();
    await expect.poll(() => calls.filter((c) => c.path === "accesso/aperta").length).toBeGreaterThan(0);
    await logout(page);
    await expect(page.getByRole("button", { name: "Accedi", exact: true })).toBeVisible();
    await expect.poll(() => calls.find((c) => c.path === "accesso/esci")?.body.sessione).toBe("s1");

    await signedIn(page, TEST_ADMIN);
    await page.getByRole("banner").getByRole("link", { name: "Assistente" }).click();
    await expect(page).toHaveURL(/tornato=1/);
    await expect(nav(page)).toBeVisible();
    open = false;
    await page.reload();
    await expect(page.getByRole("button", { name: "Accedi", exact: true })).toBeVisible();
  });
});

test("alla cassa un codice non vale: il suo account è di tutti", async ({ page }) => {
  const calls = await fakeAccountService(page, {});
  await installDesktopBridgeMock(page);
  await page.goto(`/?area=staff#accesso=${CODE}`);
  await expect(page.getByRole("button", { name: "Accedi", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Password dimenticata?" })).toHaveCount(0);
  expect(page.url()).not.toContain("accesso");
  expect(calls).toEqual([]);
});
