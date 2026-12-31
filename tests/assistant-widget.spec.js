import { test, expect } from "./helpers/test.js";
import { TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, logout, navTo } from "./helpers/phone";
import { installAndroidMock, pressBack } from "./helpers/androidApp";

// Assistente a comparsa nell'area staff (src/assistantWidget.js): l'app carica
// widget.js dal bot (repo Automation-BOT, testato lì con la chat vera:
// e2e/widget.spec.js) e gli passa l'accesso. Qui il widget è simulato: si
// verifica il contratto con l'app — caricato solo dopo l'accesso, mount con
// app "menu" e il token dell'utente, posizione sopra "Nuovo tavolo" in Tavoli
// e «Nuova prenotazione» (mai sopra), sopra la barra in basso altrove, nascosto dentro un tavolo (barra d'azione
// a tutta larghezza), "Assistente" in alto che apre il riquadro, unmount
// all'uscita.
test.use(PHONE);

const ASSISTANT_ORIGIN = "https://automation-bot.automation-bot.workers.dev";

// Stesso contratto di public/widget.js (window.Assistente); registra le chiamate.
const FAKE_WIDGET = `
  window.__widget = { mounts: [], opens: 0, unmounts: 0, state: null };
  let mounted = null;
  window.Assistente = {
    version: 1,
    mount(o) {
      mounted = o;
      window.__widget.mounts.push(o.app);
      window.__widget.state = { basso: o.basso, nascosto: !!o.nascosto, tema: o.tema, aree: o.aree };
      o.getIdToken().then((t) => { window.__widget.token = t; });
    },
    open() { window.__widget.opens++; window.__widget.open = true; },
    close() { window.__widget.open = false; },
    isOpen: () => !!window.__widget.open,
    vaiA: (id) => mounted.vaiA(id),
    update(c) { Object.assign(window.__widget.state, { ...c, nascosto: !!c.nascosto }); },
    unmount() { mounted = null; window.__widget.unmounts++; },
    mounted: () => !!mounted,
  };
`;

const widgetState = (page) => page.evaluate(() => globalThis.__widget?.state);

test("dopo l'accesso: pulsante con l'accesso dell'app, posizione per sezione, nascosto nel tavolo", async ({ page }) => {
  const requests = [];
  await page.route("**/widget.js", (route) => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: "text/javascript", body: FAKE_WIDGET });
  });
  await page.goto("/?area=staff");
  await expect(page.getByRole("button", { name: /accedi/i })).toBeVisible({ timeout: 10_000 });
  expect(requests).toHaveLength(0); // prima dell'accesso non si carica

  await staffLogin(page, TEST_WAITER);
  await expect(page.getByRole("button", { name: "Nuovo tavolo" })).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => page.evaluate(() => globalThis.__widget?.mounts)).toEqual(["menu"]);
  // Tavoli: sopra "Nuovo tavolo" (barra in basso 68 + 16 + pulsante 60 + 12).
  expect(await widgetState(page)).toMatchObject({ basso: 156, nascosto: false, tema: "light" });
  await expect.poll(() => page.evaluate(() => globalThis.__widget.token)).toBeTruthy();
  const token = await page.evaluate(() => globalThis.__widget.token);
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  expect(claims.email).toBe(TEST_WAITER.email);

  // Prenotazioni: anche qui sopra il pulsante della sezione, senza coprirlo.
  await navTo(page, "Prenotazioni");
  const add = await page.getByRole("button", { name: "Nuova prenotazione" }).boundingBox();
  await expect.poll(async () => (await widgetState(page)).basso).toBeGreaterThanOrEqual(Math.floor(PHONE.viewport.height - add.y));
  // Una sezione senza pulsante suo: subito sopra la barra in basso.
  await navTo(page, "Storico");
  await expect.poll(() => widgetState(page)).toMatchObject({ basso: 84, nascosto: false });
  await navTo(page, "Tavoli");
  await expect.poll(() => widgetState(page)).toMatchObject({ basso: 156 });

  // Dentro un tavolo (schermata a tutta pagina con la barra d'azione): niente pulsante.
  await page.getByRole("button", { name: "Nuovo tavolo" }).click();
  await expect.poll(() => widgetState(page)).toMatchObject({ nascosto: true });
  await page.getByRole("button", { name: "Tavoli", exact: true }).first().click();
  await expect.poll(() => widgetState(page)).toMatchObject({ nascosto: false });

  // "Assistente" nella barra in alto apre il riquadro, non cambia pagina.
  const url = page.url();
  await page.getByRole("banner").getByRole("link", { name: "Assistente" }).click();
  expect(await page.evaluate(() => globalThis.__widget.opens)).toBe(1);
  expect(page.url()).toBe(url);
  expect(requests).toHaveLength(1);

  // Uscita: il widget si smonta.
  await logout(page);
  await expect(page.getByRole("button", { name: /accedi/i })).toBeVisible({ timeout: 10_000 });
  expect(await page.evaluate(() => globalThis.__widget.unmounts)).toBe(1);
});

test("se il widget arriva quando si è già dentro un tavolo, il pulsante nasce nascosto (non copre i piatti)", async ({ page }) => {
  let deliver;
  const held = new Promise((resolve) => { deliver = resolve; });
  await page.route("**/widget.js", async (route) => {
    await held;
    await route.fulfill({ contentType: "text/javascript", body: FAKE_WIDGET });
  });
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_WAITER);
  await page.getByRole("button", { name: "Nuovo tavolo" }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Assistente" })).toHaveCount(0);
  deliver();
  await expect.poll(() => widgetState(page)).toMatchObject({ nascosto: true });
});

test("bot non raggiungibile: 'Assistente' apre l'assistente a schermo intero", async ({ page }) => {
  await page.route("**/widget.js", (route) => route.abort("connectionrefused"));
  await page.route(`${ASSISTANT_ORIGIN}/**`, (route) => route.fulfill({ contentType: "text/html", body: "<title>Assistente</title>" }));
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_WAITER);
  const link = page.getByRole("banner").getByRole("link", { name: "Assistente" });
  await expect(link).toBeVisible({ timeout: 10_000 });
  await link.click();
  await expect(page).toHaveURL(new RegExp(`^${ASSISTANT_ORIGIN}/\\?utente=`));
});

test("in una pagina intera il pulsante sparisce (coprirebbe «Salva» in fondo) e poi torna", async ({ page }) => {
  await page.route("**/widget.js", (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_WIDGET }));
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_WAITER);
  await expect.poll(() => widgetState(page)).toMatchObject({ nascosto: false });
  await navTo(page, "Prenotazioni");
  await page.getByRole("button", { name: "Nuova prenotazione" }).click();
  await expect(page.getByRole("dialog", { name: "Nuova prenotazione" })).toBeVisible();
  await expect.poll(() => widgetState(page)).toMatchObject({ nascosto: true });
  await page.getByRole("dialog", { name: "Nuova prenotazione" }).getByRole("button", { name: /Prenotazioni|Annulla|Indietro|Calendario/ }).first().click();
  await expect.poll(() => widgetState(page)).toMatchObject({ nascosto: false });
});

test("la chat riceve le aree dell'app e porta in HACCP; il tasto indietro del telefono la chiude", async ({ page }) => {
  await installAndroidMock(page);
  await page.route("**/widget.js", (route) => route.fulfill({ contentType: "text/javascript", body: FAKE_WIDGET }));
  await page.route("**/haccp/", (r) => r.fulfill({ contentType: "text/html", body: "<title>HACCP</title>" }));
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_WAITER);
  await expect.poll(async () => (await widgetState(page))?.aree).toEqual(["menu", "haccp", "assistente"]);
  await page.getByRole("banner").getByRole("link", { name: "Assistente" }).click();
  expect(await pressBack(page)).toBe(true);
  expect(await page.evaluate(() => globalThis.__widget.open)).toBe(false);
  await page.evaluate(() => globalThis.Assistente.vaiA("haccp"));
  await expect(page).toHaveURL(/\/haccp\/$/);
});
