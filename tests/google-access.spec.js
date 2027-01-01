import { test, expect } from "./helpers/test.js";
import { createNewStaff, markWelcomedRemotely, removeNewStaff, writeAcceptances } from "./helpers/newStaff.js";
import { doc, updateDoc } from "firebase/firestore";
import { ownerDb } from "./helpers/emulatorApp.js";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, sheet } from "./helpers/phone";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import { accessMethods, googleErrorText, shouldInviteGoogle, signedInJustNow } from "../src/core/googleAccess.js";

// Entrare con Google (docs/accesso-unico.md): la finestra è quella finta dell'emulatore.
test("regole: cosa ha collegato una persona e cosa si dice quando non va", () => {
  expect(accessMethods([{ providerId: "password", email: "a@b.it" }])).toEqual({ google: null, password: true });
  expect(accessMethods([{ providerId: "google.com", email: "io@gmail.com" }])).toEqual({ google: "io@gmail.com", password: false });
  expect(accessMethods()).toEqual({ google: null, password: false });
  expect(googleErrorText("auth/popup-closed-by-user")).toBe("");
  expect(googleErrorText("auth/credential-already-in-use")).toContain("un'altra persona");
  const methods = { google: null, password: true };
  const member = { inviteGoogle: true };
  expect(shouldInviteGoogle({ member, methods, answered: false })).toBe(true);
  expect(shouldInviteGoogle({ member, methods, answered: true })).toBe(false);
  expect(shouldInviteGoogle({ member: {}, methods, answered: false })).toBe(false); // il personale di prima
  expect(shouldInviteGoogle({ member, methods: { google: "io@gmail.com", password: true }, answered: false })).toBe(false);
  const now = Date.parse("2026-12-31T12:00:00Z");
  expect([signedInJustNow("2026-12-31T11:55:00Z", now), signedInJustNow("2026-12-30T11:55:00Z", now), signedInJustNow(undefined, now)]).toEqual([true, false, false]);
  expect(googleErrorText("boh")).toContain("nome utente e password");
});

test.describe("Dal telefono", () => {
  test.use(PHONE);
  let made = [];
  // La finestra finta prende stile e caratteri da internet: con la rete lenta non finisce di caricarsi.
  test.beforeEach(({ context }) => context.route(/^https:\/\/(unpkg\.com|fonts\.(googleapis|gstatic)\.com)\//, (route) => route.abort()));
  test.afterEach(async () => { await Promise.all(made.map(removeNewStaff)); made = []; });
  const person = async () => {
    const account = await createNewStaff({ name: `Google ${Date.now()}` });
    made.push(account);
    await writeAcceptances(account.uid);
    await markWelcomedRemotely(account.uid);
    return account;
  };
  const gmail = () => `g${Date.now()}${Math.floor(Math.random() * 1e6)}@gmail.com`;
  const nav = (page) => page.getByRole("navigation", { name: "Sezioni" });
  const enter = async (page, account) => { await page.goto("/?area=staff"); await staffLogin(page, account); await expect(nav(page)).toBeVisible(); };
  const openAccount = async (page) => { await page.getByRole("banner").getByRole("button", { name: "Profilo" }).click(); await sheet(page, "Profilo").getByRole("button", { name: /^Il mio account/ }).click(); return sheet(page, "Il mio account").getByRole("region", { name: "Entrare con Google" }); };
  const logout = async (page) => { await page.reload(); await page.getByRole("banner").getByRole("button", { name: "Profilo" }).click(); await sheet(page, "Profilo").getByRole("button", { name: "Esci", exact: true }).click(); await expect(page.getByLabel("Nome utente")).toBeVisible(); };
  /** Sceglie `email` nella finestra di Google aperta da `button`. */
  const choose = async (page, button, email, { known = false } = {}) => {
    const opening = page.waitForEvent("popup");
    await button.click();
    const popup = await opening;
    await popup.waitForLoadState("load"); // prima, i pulsanti si vedono ma non rispondono
    // La finestra dell'emulatore risponde una volta sola, e la risposta si perde se
    // l'app non è ancora in ascolto: si tocca di nuovo finché non si chiude.
    const until = (target) => expect(async () => {
      if (!popup.isClosed()) await target.click({ timeout: 1000 }).catch(() => {});
      await expect.poll(() => popup.isClosed(), { timeout: 1500 }).toBe(true);
    }).toPass({ timeout: 15_000 });
    if (known) { await until(popup.getByText(email)); return; }
    await popup.getByRole("button", { name: /add new account/i }).click();
    await popup.locator("#email-input").fill(email);
    await until(popup.getByRole("button", { name: /sign in with google/i }));
  };
  const link = async (page, region, account, email) => {
    await region.getByRole("button", { name: "Collega il tuo account Google" }).click();
    await region.getByLabel("La tua password").fill(account.password);
    await region.getByRole("button", { name: "Continua" }).click();
    await choose(page, region.getByRole("button", { name: "Scegli l'account Google" }), email);
  };

  test("si collega con la password, si entra con un tocco come la stessa persona, si scollega", async ({ page }) => {
    const a = await person();
    const email = gmail();
    await enter(page, a);
    let region = await openAccount(page);
    await region.getByRole("button", { name: "Collega il tuo account Google" }).click();
    await region.getByLabel("La tua password").fill("sbagliata");
    await region.getByRole("button", { name: "Continua" }).click();
    await expect(region.getByRole("alert")).toHaveText("La password di adesso non è giusta.");
    await region.getByLabel("La tua password").fill(a.password);
    await region.getByRole("button", { name: "Continua" }).click();
    await choose(page, region.getByRole("button", { name: "Scegli l'account Google" }), email);
    await expect(region.getByText(email)).toBeVisible();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);

    await logout(page);
    const button = page.getByRole("button", { name: "Entra con Google" });
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(48);
    await choose(page, button, email, { known: true });
    await expect(nav(page)).toBeVisible();
    region = await openAccount(page);
    await expect(sheet(page, "Il mio account").getByText(a.name)).toBeVisible();
    await region.getByRole("button", { name: "Scollega Google" }).click();
    await page.getByRole("button", { name: "Scollega", exact: true }).click();
    await expect(region.getByRole("button", { name: "Collega il tuo account Google" })).toBeVisible();
    await logout(page);
    await staffLogin(page, a); // la password vale ancora
    await expect(nav(page)).toBeVisible();
  });

  test("una persona nuova è invitata: collega Google senza riscrivere la password e poi entra così", async ({ page }) => {
    const a = await person();
    await updateDoc(doc(await ownerDb(), "staff", a.uid), { inviteGoogle: true });
    const email = gmail();
    await page.goto("/?area=staff");
    await staffLogin(page, a);
    await expect(page.getByText("Vuoi entrare con Google?")).toBeVisible();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    await choose(page, page.getByRole("button", { name: "Scegli l'account Google" }), email);
    await expect(nav(page)).toBeVisible();
    await logout(page);
    await choose(page, page.getByRole("button", { name: "Entra con Google" }), email, { known: true });
    await expect(nav(page)).toBeVisible();
  });

  test("«Non ora»: si entra e l'invito non torna", async ({ page }) => {
    const a = await person();
    await updateDoc(doc(await ownerDb(), "staff", a.uid), { inviteGoogle: true });
    await page.goto("/?area=staff");
    await staffLogin(page, a);
    await page.getByRole("button", { name: "Non ora" }).click();
    await expect(nav(page)).toBeVisible();
    await page.reload();
    await expect(nav(page)).toBeVisible();
    await expect(page.getByText("Vuoi entrare con Google?")).toHaveCount(0);
  });

  test("un account Google mai collegato non entra, e resta fuori anche riprovando", async ({ page }) => {
    await page.goto("/?area=staff");
    const email = gmail();
    for (let i = 0; i < 2; i += 1) {
      await choose(page, page.getByRole("button", { name: "Entra con Google" }), email);
      await expect(page.getByRole("alert")).toContainText("non è collegato a nessuno");
      await expect(page.getByLabel("Nome utente")).toBeVisible();
    }
  });

  test("lo stesso account Google non si collega a due persone", async ({ page }) => {
    const [a, b] = [await person(), await person()];
    const email = gmail();
    await enter(page, a);
    let region = await openAccount(page);
    await link(page, region, a, email);
    await expect(region.getByText(email)).toBeVisible();
    await logout(page);
    await staffLogin(page, b);
    await expect(nav(page)).toBeVisible();
    region = await openAccount(page);
    await region.getByRole("button", { name: "Collega il tuo account Google" }).click();
    await region.getByLabel("La tua password").fill(b.password);
    await region.getByRole("button", { name: "Continua" }).click();
    await choose(page, region.getByRole("button", { name: "Scegli l'account Google" }), email, { known: true });
    await expect(region.getByRole("alert")).toContainText("un'altra persona");
  });

  test("spento in site.config.js: nessun pulsante", async ({ page }) => {
    await page.addInitScript(() => globalThis.localStorage.setItem("mdp.features", "none"));
    await page.goto("/?area=staff");
    await expect(page.getByLabel("Nome utente")).toBeVisible();
    await expect(page.getByRole("button", { name: "Entra con Google" })).toHaveCount(0);
  });
});

test("alla cassa non c'è: l'account è di tutti", async ({ page }) => {
  await installDesktopBridgeMock(page);
  await page.goto("/?area=staff");
  await expect(page.getByLabel("Nome utente")).toBeVisible();
  await expect(page.getByRole("button", { name: "Entra con Google" })).toHaveCount(0);
});
