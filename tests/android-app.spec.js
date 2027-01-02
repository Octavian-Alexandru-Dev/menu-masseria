import fs from "node:fs";
import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { deleteTestOrderByTableNumber } from "./firestore-cleanup";
import { staffLogin } from "./helpers/staffLogin";
import { freshTableNumber } from "./helpers/tableNumber";
import { openPhoneTable } from "./helpers/phoneTable";
import { deletePrintJobsByTableLabel } from "./helpers/printJobs";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { pickSettingSheet } from "./helpers/openSetting";
import { talkButton, voiceCard } from "./helpers/speech";
import { fakeAndroidRelease, installAndroidMock, pressBack, tellPage, toldPhone } from "./helpers/androidApp";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import { androidOffer, isNewer, releaseInfo, releaseUrl } from "../src/core/androidApp.js";
import site from "../site.config.js";

// L'app Android del personale (android/, docs/app-android.md) vista dalla
// pagina: il telefono è simulato. Il guscio vero ha i suoi test in Kotlin
// (android/app/src/test) e la prova nell'emulatore descritta nel documento.
test.use(PHONE);

const ANDROID = PHONE.userAgent;
const tables = [];
test.afterEach(async () => {
  for (const n of tables.splice(0)) { await deleteTestOrderByTableNumber(n); await deletePrintJobsByTableLabel(`Tavolo ${n}`); }
});
async function enter(page, account = TEST_WAITER) {
  await page.goto("/?area=staff");
  await staffLogin(page, account);
  await expect(page.getByRole("button", { name: "Nuovo tavolo" })).toBeVisible({ timeout: 10_000 });
}
async function openTable(page) {
  const n = freshTableNumber();
  tables.push(n);
  await openPhoneTable(page, n);
  await expect(page.getByRole("button", { name: "Tavoli", exact: true })).toBeVisible();
  return n;
}
const openProfile = (page) => page.getByRole("banner").getByRole("button", { name: "Profilo" }).click();

test.describe("Quale versione (logica)", () => {
  test("si propone solo dove serve, e solo se c'è davvero qualcosa di nuovo", () => {
    const release = { version: "1.0.12", url: "https://esempio.it/sala.apk" };
    expect(androidOffer({ userAgent: ANDROID, installed: null, release })).toBe("install");
    expect(androidOffer({ userAgent: ANDROID, installed: "1.0.9", release })).toBe("update");
    for (const installed of ["1.0.12", "1.1.0", "", "prova"]) expect(androidOffer({ userAgent: ANDROID, installed, release }), installed).toBeNull();
    expect(androidOffer({ userAgent: ANDROID, installed: null, release: null })).toBeNull();
    expect(androidOffer({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", installed: null, release })).toBeNull();
    expect([isNewer("1.0.10", "1.0.9"), isNewer("1.0.9", "1.0.10"), isNewer("2.0.0", "1.9.9")]).toEqual([true, false, true]);
  });

  test("una release a metà (senza file, o ancora in caricamento) non si propone", () => {
    const asset = { name: "sala.apk", state: "uploaded", browser_download_url: "u" };
    expect(releaseInfo({ name: "App Android 1.0.4", assets: [asset] }, "sala.apk")).toEqual({ version: "1.0.4", url: "u" });
    for (const broken of [null, {}, { name: "App Android 1.0.4", assets: [] }, { name: "App Android", assets: [asset] }, { name: "App Android 1.0.4", assets: [{ ...asset, state: "starter" }] }]) {
      expect(releaseInfo(broken, "sala.apk")).toBeNull();
    }
  });

  test("la pubblicazione usa la stessa release dell'app, e non tocca mai l'ultima versione della cassa", () => {
    const workflow = fs.readFileSync(".github/workflows/android.yml", "utf8");
    expect(workflow).toContain(`TAG: ${site.androidApp.releaseTag}\n`);
    expect(workflow).toContain(`FILE: ${site.androidApp.fileName}\n`);
    expect(workflow).toContain("--latest=false");
    expect(workflow).toContain("--prerelease");
    expect(workflow).not.toMatch(/--latest(?!=false)/);
    expect(releaseUrl(site.androidApp)).toBe(`https://api.github.com/repos/${site.androidApp.repo}/releases/tags/${site.androidApp.releaseTag}`);
    expect(site.androidApp.releaseTag.startsWith("cassa-v")).toBe(false);
  });
});

test("su un telefono Android: «Installa l'app Android» con i tre passi e il file giusto", async ({ page }) => {
  const calls = await fakeAndroidRelease(page, "1.0.12");
  await enter(page);
  await openProfile(page);
  await sheet(page, "Profilo").getByRole("button", { name: /Installa l'app Android/ }).click();
  const steps = sheet(page, "Installa l'app Android");
  await expect(steps).toContainText("versione 1.0.12");
  await expect(steps.getByRole("listitem")).toHaveCount(3);
  const download = steps.getByRole("link", { name: "Scarica l'app" });
  await expect(download).toHaveAttribute("href", "https://esempio.it/sala.apk");
  expect((await download.boundingBox()).height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth)).toBeLessThanOrEqual(0);
  // La versione si ricorda per qualche ora: riaprendo non si richiede.
  await page.reload();
  await openProfile(page);
  await expect(sheet(page, "Profilo").getByRole("button", { name: /Installa l'app Android/ })).toBeVisible();
  expect(calls).toHaveLength(1);
});

test("finché l'app non è pubblicata non si propone niente", async ({ page }) => {
  const calls = await fakeAndroidRelease(page, null);
  await enter(page);
  await openProfile(page);
  await expect.poll(() => calls.length).toBe(1);
  await expect(sheet(page, "Profilo").getByRole("button", { name: /Riassunti/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /app Android|Aggiorna l'app/ })).toHaveCount(0);
});

test.describe("Su un iPhone", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
  test("l'app Android non si nomina e non si chiede niente a GitHub", async ({ page }) => {
    const calls = await fakeAndroidRelease(page, "1.0.12");
    await enter(page);
    await openProfile(page);
    await expect(sheet(page, "Profilo").getByRole("button", { name: /Riassunti/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /app Android/ })).toHaveCount(0);
    expect(calls).toEqual([]);
  });
});

test("alla cassa (programma Windows) il ponte Android non c'entra: resta la cassa", async ({ page }) => {
  const calls = await fakeAndroidRelease(page, "1.0.12");
  await installDesktopBridgeMock(page);
  await page.goto("/?area=staff");
  await staffLogin(page, TEST_WAITER);
  await expect(page.getByRole("button", { name: "Segnala" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("button", { name: "Profilo" })).toHaveCount(0);
  expect(calls).toEqual([]);
});

test.describe("Dentro l'app", () => {
  test("è l'app del telefono, non la cassa; versione vecchia → «Aggiorna l'app», aggiornata → niente", async ({ page }) => {
    await fakeAndroidRelease(page, "1.0.12");
    await installAndroidMock(page, { version: "1.0.11" });
    await enter(page);
    await expect(page.getByRole("navigation", { name: "Sezioni" })).toBeVisible();
    expect(await page.evaluate(() => globalThis.mdpDesktop)).toBeUndefined();
    expect((await toldPhone(page, "bars")).at(-1).color).toMatch(/^#[0-9a-f]{6}$/i);
    await openProfile(page);
    await expect(page.getByRole("button", { name: /Installa l'app Android/ })).toHaveCount(0);
    await sheet(page, "Profilo").getByRole("button", { name: /Aggiorna l'app.*Nuova/ }).click();
    await expect(sheet(page, "Aggiorna l'app").getByRole("link", { name: "Scarica l'aggiornamento" })).toHaveAttribute("href", "https://esempio.it/sala.apk");

    const updated = await page.context().newPage();
    await fakeAndroidRelease(updated, "1.0.12");
    await installAndroidMock(updated, { version: "1.0.12" });
    await updated.goto("/?area=staff");
    await openProfile(updated);
    await expect(sheet(updated, "Profilo").getByRole("button", { name: /Riassunti/ })).toBeVisible();
    await expect(updated.getByRole("button", { name: /Aggiorna l'app|Installa l'app/ })).toHaveCount(0);
  });

  test("il tasto indietro chiude una pagina alla volta, poi la conferma, poi il tavolo; in fondo lascia fare al telefono", async ({ page }) => {
    await installAndroidMock(page);
    await enter(page);
    await openProfile(page);
    await sheet(page, "Profilo").getByRole("button", { name: /Zoom/ }).click();
    await expect(sheet(page, "Zoom")).toBeVisible();
    expect(await pressBack(page)).toBe(true);
    await expect(sheet(page, "Zoom")).toHaveCount(0);
    await expect(sheet(page, "Profilo")).toBeVisible();
    expect(await pressBack(page)).toBe(true);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await openTable(page);
    await page.getByRole("button", { name: "Apri la comanda del tavolo" }).click();
    await sheet(page, "Comanda del tavolo").getByRole("button", { name: "Chiudi tavolo" }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    expect(await pressBack(page)).toBe(true); // = Annulla, mai Conferma
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(sheet(page, "Comanda del tavolo")).toBeVisible();
    expect(await pressBack(page)).toBe(true);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await pressBack(page)).toBe(true);
    await expect(page.getByRole("button", { name: "Nuovo tavolo" })).toBeVisible();
    expect(await pressBack(page)).toBe(false);
  });

  test("schermo acceso dentro la comanda, un colpetto quando la comanda è partita", async ({ page }) => {
    await page.addInitScript(() => { globalThis.__buzz = []; Object.defineProperty(navigator, "vibrate", { value: (p) => { globalThis.__buzz.push(p); return true; } }); });
    await installAndroidMock(page);
    await enter(page);
    expect(await toldPhone(page, "keepAwake")).toEqual([]);
    await openTable(page);
    await expect.poll(async () => (await toldPhone(page, "keepAwake")).at(-1)?.on).toBe(true);
    await page.getByRole("button", { name: /^Aggiungi Bruschetta/ }).first().click();
    await page.getByRole("button", { name: "Invia comanda (1)" }).click();
    await expect.poll(() => page.evaluate(() => globalThis.__buzz.length)).toBe(1);
    await page.getByRole("button", { name: "Tavoli", exact: true }).click();
    await expect.poll(async () => (await toldPhone(page, "keepAwake")).at(-1)?.on).toBe(false);
  });

  const hold = (page) => talkButton(page).dispatchEvent("pointerdown", { pointerId: 1, button: 0, isPrimary: true });
  const letGo = (page) => page.getByRole("button", { name: "Ti ascolto: lascia per finire" }).dispatchEvent("pointerup", { pointerId: 1, button: 0, isPrimary: true });

  test("la voce passa dal telefono: ascolta solo tenendo premuto, e il testo diventa piatti", async ({ page }) => {
    await installAndroidMock(page);
    await enter(page);
    await openTable(page);
    expect(await toldPhone(page, "speech.start")).toEqual([]);
    await page.clock.install();
    await hold(page);
    // Con i nomi dei piatti da riconoscere e più ipotesi.
    await expect.poll(() => toldPhone(page, "speech.start")).toEqual([{ type: "speech.start", lang: "it-IT", max: 5, phrases: expect.arrayContaining(["Bruschetta"]) }]);
    await tellPage(page, { type: "speech.partial", text: "due brus" });
    await expect(voiceCard(page)).toContainText("due brus");
    await page.clock.fastForward(1000); // una pressione, non un tocco
    // Una pausa con il dito ancora premuto: si riprende, una volta sola.
    await tellPage(page, { type: "speech.result", text: "due" });
    await tellPage(page, { type: "speech.end" });
    await expect.poll(async () => (await toldPhone(page, "speech.start")).length).toBe(2);
    await letGo(page);
    await expect.poll(async () => (await toldPhone(page, "speech.stop")).length).toBe(1);
    await tellPage(page, { type: "speech.result", text: "bruschette" });
    await tellPage(page, { type: "speech.end" });
    await expect(voiceCard(page)).toContainText("Aggiunto: 2 Bruschetta");
    expect(await toldPhone(page, "speech.start")).toHaveLength(2);
    // Un messaggio in ritardo dopo la fine non aggiunge niente.
    await tellPage(page, { type: "speech.result", text: "dieci bruschette" });
    await tellPage(page, { type: "speech.end" });
    await expect(voiceCard(page)).toContainText("Aggiunto: 2 Bruschetta");
  });

  test("permesso del microfono: appena dato si riprova, negato dice dove si cambia nel telefono", async ({ page }) => {
    await installAndroidMock(page);
    await enter(page);
    await openTable(page);
    const answer = async (error) => {
      await hold(page);
      await expect(page.getByRole("button", { name: "Ti ascolto: lascia per finire" })).toBeVisible();
      await tellPage(page, { type: "speech.error", error });
      await tellPage(page, { type: "speech.end" });
    };
    await answer("permission-granted");
    await expect(voiceCard(page)).toContainText("Ora puoi parlare");
    await answer("not-allowed");
    await expect(voiceCard(page)).toContainText(`App › ${site.androidApp.name} › Autorizzazioni`);
    await expect(voiceCard(page)).not.toContainText("browser");
  });

  test("copia del menù: il file va al telefono, che chiede dove metterlo", async ({ page }) => {
    await installAndroidMock(page);
    await enter(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni", exact: true }).click();
    await pickSettingSheet(page, "Backup");
    await page.getByRole("button", { name: "Scarica backup (JSON)" }).click();
    await expect.poll(async () => (await toldPhone(page, "save")).length).toBe(1);
    const [file] = await toldPhone(page, "save");
    expect(file).toMatchObject({ mime: "application/json" });
    expect(file.name).toMatch(/^menu-\d{4}-\d\d-\d\d\.json$/);
    expect(JSON.parse(Buffer.from(file.data, "base64").toString("utf8")).categories.length).toBeGreaterThan(0);
  });

  test("condividere e stampare passano dal telefono", async ({ page }) => {
    await installAndroidMock(page);
    await page.goto("/?area=staff");
    await expect(page.getByRole("button", { name: /accedi/i })).toBeVisible({ timeout: 10_000 });
    await page.evaluate(async () => { await navigator.share({ text: "Oggi: 3 prenotazioni" }); globalThis.print(); });
    expect(await toldPhone(page, "share")).toEqual([{ type: "share", text: "Oggi: 3 prenotazioni" }]);
    expect(await toldPhone(page, "print")).toHaveLength(1);
  });

  test("se il telefono non risponde al saluto la pagina si apre lo stesso", async ({ page }) => {
    await page.addInitScript(() => { globalThis.mdpAndroid = { addEventListener() {}, postMessage() {} }; });
    await page.goto("/?area=staff");
    await expect(page.getByRole("button", { name: /accedi/i })).toBeVisible({ timeout: 10_000 });
  });
});
