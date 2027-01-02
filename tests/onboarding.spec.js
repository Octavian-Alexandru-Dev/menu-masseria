import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { test, expect } from "./helpers/test.js";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, logout, navTo, sheet } from "./helpers/phone";
import { pickSettingSheet, pickSettingInTill } from "./helpers/openSetting";
import { openPhoneTable } from "./helpers/phoneTable";
import { freshTableNumber } from "./helpers/tableNumber";
import { deleteTestOrderByTableNumber } from "./firestore-cleanup";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import { acceptancesOf, createNewStaff, markWelcomedRemotely, progressOf, removeNewStaff, writeAcceptances } from "./helpers/newStaff";
import { GUIDE_FEATURE, featureOn } from "../src/core/features.js";
import { LEGAL_DOCUMENTS } from "../src/core/legalTexts.js";
import { legalReady, missingLegalData, pendingDocuments } from "../src/core/legal.js";
import { VIDEOS_BY_FILE, videosOf, videosTouchedBy } from "../demo/tutorials/sources.js";
import { DEVICES, TUTORIALS, nextTutorial, suggestedTutorial, tutorialFiles, tutorialsFor, videoSources } from "../src/core/tutorials.js";
import site from "../site.config.js";

// Il primo accesso di una persona nuova: documenti da confermare, poi la video
// guida (LegalScreens.jsx, TutorialGuide.jsx). Gli account di test li hanno
// già alle spalle (scripts/seed-emulator.js): qui se ne creano di nuovi.
test.use(PHONE);

const created = [];
const opened = [];
test.afterEach(async () => {
  await Promise.all(created.splice(0).map(removeNewStaff));
  await Promise.all(opened.splice(0).map((n) => deleteTestOrderByTableNumber(n)));
});
async function newStaff(options) {
  const account = await createNewStaff(options);
  created.push(account);
  return account;
}
const enter = async (page, account) => { await page.goto("/?area=staff"); await staffLogin(page, account); };
const gate = (page) => page.getByRole("heading", { name: "Prima di iniziare" });
const app = (page) => page.getByRole("button", { name: /nuovo tavolo/i });
const terms = (page) => page.getByRole("checkbox", { name: /accetto le condizioni d'uso/i });
const privacy = (page) => page.getByRole("checkbox", { name: /ho letto l'informativa privacy/i });
const confirm = (page) => page.getByRole("button", { name: "Conferma e continua" });

test("primo accesso: due conferme separate e mai già spuntate, testo leggibile per intero, poi la guida; al rientro non si richiede più", async ({ page }) => {
  const account = await newStaff({ name: "Sofia" });
  await enter(page, account);
  await expect(gate(page)).toBeVisible();
  await expect(app(page)).toHaveCount(0);

  await expect(terms(page)).not.toBeChecked();
  await expect(privacy(page)).not.toBeChecked();
  await expect(confirm(page)).toBeDisabled();
  await terms(page).check();
  await expect(confirm(page)).toBeDisabled(); // una sola non basta

  // Il testo intero, prima di confermare.
  await page.getByRole("button", { name: /^Informativa privacy per il personale/ }).click();
  await expect(sheet(page).getByRole("heading", { name: "I tuoi diritti" })).toBeVisible();
  await expect(sheet(page)).toContainText("Garante per la protezione dei dati personali");
  await sheet(page).getByRole("button", { name: "Conferma" }).click();

  await privacy(page).check();
  const box = await confirm(page).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(48);
  expect(box.y + box.height).toBeGreaterThan(851 * 0.8); // nella zona del pollice
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth)).toBeLessThanOrEqual(0);
  await confirm(page).click();

  // La prova salvata: chi, quale testo, quando.
  const guide = page.getByRole("dialog", { name: "Video guida" });
  await expect(guide).toContainText("Ciao, Sofia");
  const saved = await acceptancesOf(account.uid);
  expect(saved.map((a) => a.document).sort()).toEqual(LEGAL_DOCUMENTS.map((d) => d.key).sort());
  for (const a of saved) {
    expect(a.textHash).toMatch(/^[0-9a-f]{64}$/);
    expect(Math.abs(a.acceptedAt.toMillis() - Date.now())).toBeLessThan(60_000);
  }

  await guide.getByRole("button", { name: "Più tardi" }).click();
  await expect(guide).toHaveCount(0);
  await expect(app(page)).toBeVisible();
  await page.reload();
  await expect(app(page)).toBeVisible();
  await expect(gate(page)).toHaveCount(0);
  await expect(guide).toHaveCount(0);
});

test("chi non vuole confermare può uscire, e al rientro la richiesta c'è ancora", async ({ page }) => {
  const account = await newStaff();
  await enter(page, account);
  await expect(gate(page)).toBeVisible();
  await page.reload();
  await expect(gate(page)).toBeVisible(); // ricaricare non la fa saltare
  await page.getByRole("button", { name: "Esci" }).click();
  await expect(page.getByRole("textbox", { name: "Nome utente", exact: true })).toBeVisible();
  expect(await acceptancesOf(account.uid)).toEqual([]);
});

test("un testo cambiato si ripropone da solo: si conferma quello, non l'altro", async ({ page }) => {
  const account = await newStaff();
  const [first, second] = LEGAL_DOCUMENTS;
  await writeAcceptances(account.uid, { [first.key]: "0", [second.key]: second.version });
  await markWelcomedRemotely(account.uid);
  await enter(page, account);
  await expect(page.getByText(/questi testi sono cambiati/i)).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await terms(page).check();
  await confirm(page).click();
  await expect(app(page)).toBeVisible();
  // La conferma di prima resta: è la prova di allora.
  expect((await acceptancesOf(account.uid)).filter((a) => a.document === first.key).map((a) => a.version).sort()).toEqual(["0", first.version].sort());
});

test("da Profilo si riaprono zoom e documenti; un amministratore vede chi ha confermato, un cameriere no", async ({ page }) => {
  const missing = await newStaff({ name: "Persona senza conferma" });
  await enter(page, TEST_WAITER);
  await expect(app(page)).toBeVisible();
  const more = page.getByRole("dialog", { name: "Profilo" });
  await page.getByRole("banner").getByRole("button", { name: "Profilo" }).click();
  for (const name of [/^Zoom/, /^Condizioni e privacy/, /^Esci$/]) {
    expect((await more.getByRole("button", { name }).boundingBox()).height).toBeGreaterThanOrEqual(48);
  }
  await more.getByRole("button", { name: /^Condizioni e privacy/ }).click();
  const legal = page.getByRole("dialog", { name: "Condizioni e privacy" });
  await expect(legal.getByRole("button", { name: /^Condizioni d'uso/ })).toBeVisible();
  await expect(legal.getByRole("region", { name: "Chi ha confermato" })).toHaveCount(0);
  await legal.getByRole("button", { name: "Profilo" }).click();
  await more.getByRole("button", { name: "Tavoli" }).click();
  await logout(page);

  await page.getByRole("button", { name: "Non sei tu?" }).click();
  await staffLogin(page, TEST_ADMIN);
  await navTo(page, "Menù");
  await page.getByRole("button", { name: "Impostazioni" }).click();
  await pickSettingSheet(page, "Condizioni e privacy");
  const list = legal.getByRole("region", { name: "Chi ha confermato" });
  await expect(list.locator("div", { hasText: missing.name }).last()).toContainText("Da confermare");
  await expect(list.locator("div", { hasText: "Cameriere di test" }).last()).toContainText("Confermati");
});

// Il browser dei test non legge l'MP4: al suo posto un WebM di 5 secondi.
const playableVideos = (page) => page.route("**/tutorial/**/*.mp4", (route) => route.fulfill({ path: "tests/fixtures/tutorial.webm", contentType: "video/webm" }));
// I video si scaricano da qui (playwright.config.js > VITE_TUTORIAL_VIDEO_URL), non dal sito del menù.
const elsewhere = (file) => `http://video.test/media${file}`;
const guideOf = (page) => page.getByRole("dialog", { name: "Video guida" });
const guideButton = (page) => page.getByRole("button", { name: "Guida", exact: true });
const tile = (page, video) => guideOf(page).getByRole("button", { name: video.title }).first();

test("video guida: si parte dal primo, i video da amministratore non si vedono, quello guardato risulta visto anche dopo un ricaricamento", async ({ page }) => {
  await playableVideos(page);
  const account = await newStaff({ name: "Luca" });
  await writeAcceptances(account.uid);
  await enter(page, account);
  const videos = tutorialsFor({ isAdmin: false });
  await expect(tile(page, videos[0])).toBeVisible();
  for (const v of TUTORIALS.filter((x) => x.audience === "admin")) await expect(tile(page, v)).toHaveCount(0);

  await guideOf(page).getByRole("button", { name: `Guarda: ${videos[0].title}` }).click();
  const player = page.getByRole("dialog", { name: videos[0].title });
  await expect(player.locator("video")).toHaveAttribute("src", elsewhere(tutorialFiles(videos[0], "phone").video));
  // I sottotitoli stanno sotto il video, per non coprire quello che mostra.
  await expect(player.getByTestId("tutorial-caption")).toBeVisible();
  await expect.poll(() => player.locator("video").evaluate((v) => v.ended), { timeout: 15_000 }).toBe(true);
  await player.getByRole("button", { name: "Rivedi" }).click();
  await expect.poll(() => player.locator("video").evaluate((v) => v.ended)).toBe(false);

  await player.getByRole("button", { name: "Prossimo" }).click();
  await expect(page.getByRole("dialog", { name: videos[1].title }).locator("video")).toBeVisible();
  await page.getByRole("dialog", { name: videos[1].title }).getByRole("button", { name: "Video", exact: true }).click();
  await expect(tile(page, videos[0])).toContainText("Visto");

  await page.reload();
  await expect(app(page)).toBeVisible();
  await expect(guideOf(page)).toHaveCount(0); // il benvenuto è una volta sola
  await guideButton(page).click();
  await expect(tile(page, videos[0])).toContainText("Visto");
});

test("«Guida» è a un tocco da ogni sezione e da dentro un tavolo, propone il video di quella schermata e chiudendola si torna dov'eravamo", async ({ page }) => {
  await enter(page, TEST_WAITER);
  const byScreen = (screen) => TUTORIALS.find((v) => v.screen === screen);
  const suggests = (video) => expect(guideOf(page).getByRole("button", { name: `Guarda: ${video.title}` })).toBeVisible();
  for (const [section, screen] of [["Tavoli", "floor"], ["Prenotazioni", "reservations"]]) {
    await navTo(page, section);
    const box = await guideButton(page).boundingBox();
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48);
    await guideButton(page).click();
    await suggests(byScreen(screen));
    await guideOf(page).getByRole("button", { name: "Indietro", exact: true }).click();
    await expect(page.getByRole("heading", { name: section })).toBeVisible();
  }
  await navTo(page, "Storico");
  await expect(guideButton(page)).toBeVisible();

  await navTo(page, "Tavoli");
  const n = freshTableNumber();
  opened.push(n);
  await openPhoneTable(page, n);
  await page.getByRole("button", { name: /^Aggiungi Bruschetta/ }).click();
  await guideButton(page).click();
  await suggests(byScreen("order"));
  await expect.poll(() => page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth)).toBeLessThanOrEqual(0);
  await guideOf(page).getByRole("button", { name: "Indietro", exact: true }).click();
  await expect(page.getByRole("button", { name: "Invia comanda (1)" })).toBeVisible(); // il piatto scelto è ancora lì
});

// Impostazioni > Formazione (settings/TrainingPanel.jsx).
const openTraining = async (page) => {
  await page.getByRole("button", { name: "Impostazioni" }).click();
  await pickSettingSheet(page, "Formazione");
  return page.getByRole("dialog", { name: "Formazione" }).or(page.getByRole("complementary", { name: "Formazione" }));
};
const personIn = (training, name) => training.getByRole("listitem").filter({ hasText: name });

test("formazione: chi amministra vede a che punto è ognuno e quali video mancano; di chi non ha letto l'informativa non si vede nulla", async ({ page }) => {
  const staff = tutorialsFor({ isAdmin: false });
  const tag = Date.now();
  const [halfway, done, notInformed] = [await newStaff({ name: `Metà ${tag}` }), await newStaff({ name: `Finito ${tag}` }), await newStaff({ name: `Nuovo ${tag}` })];
  await Promise.all([writeAcceptances(halfway.uid), writeAcceptances(done.uid)]);
  await markWelcomedRemotely(halfway.uid, { [staff[0].id]: staff[0].version, [staff[1].id]: staff[1].version - 1 });
  await markWelcomedRemotely(done.uid, Object.fromEntries(staff.map((v) => [v.id, v.version])));
  await markWelcomedRemotely(notInformed.uid, { [staff[0].id]: staff[0].version });

  await enter(page, TEST_ADMIN);
  await navTo(page, "Menù");
  const training = await openTraining(page);
  await expect(personIn(training, halfway.name)).toContainText(`1 di ${staff.length} visti`);
  await expect(personIn(training, done.name)).toContainText("Tutti visti");
  await expect(personIn(training, notInformed.name)).toContainText("Informativa da confermare");
  await expect(personIn(training, notInformed.name)).not.toContainText("visti");
  await expect(personIn(training, notInformed.name).getByRole("button")).toHaveCount(0);

  const row = personIn(training, halfway.name).getByRole("button");
  expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(48);
  await row.click();
  const detail = page.getByRole("dialog", { name: `Formazione di ${halfway.name}` });
  await expect(detail.getByRole("listitem")).toHaveCount(staff.length); // i video da amministratore non contano per un cameriere
  await expect(detail.getByRole("listitem").nth(0)).toContainText("Visto");
  await expect(detail.getByRole("listitem").nth(1)).toContainText("È cambiato, da rivedere");
  await expect(detail.getByRole("listitem").nth(2)).toContainText("Da vedere");
  expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth - globalThis.innerWidth)).toBeLessThanOrEqual(0);

  // Appena guarda un altro video, si vede senza ricaricare.
  await markWelcomedRemotely(halfway.uid, { [staff[0].id]: staff[0].version, [staff[2].id]: staff[2].version });
  await expect(detail.getByRole("listitem").nth(2)).toContainText("Visto");
});

test("tolto l'accesso, si cancella anche l'elenco dei video visti", async ({ page }) => {
  const account = await newStaff({ name: `Uscente ${Date.now()}` });
  await markWelcomedRemotely(account.uid, { giro: 1 });
  await enter(page, TEST_ADMIN);
  await navTo(page, "Personale");
  await page.getByRole("button", { name: "Persone", exact: true }).click();
  await page.getByRole("button", { name: "Aggiungi o togli una persona" }).click();
  await page.getByRole("button", { name: `Togli accesso a ${account.name}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Togli accesso" }).click();
  await expect(page.getByRole("button", { name: `Togli accesso a ${account.name}` })).toHaveCount(0);
  await expect.poll(() => progressOf(account.uid)).toBeNull();
});

test("un video che non si carica lo dice, e si può tornare all'elenco", async ({ page }) => {
  await page.route("**/tutorial/**/*.mp4", (route) => route.abort());
  await enter(page, TEST_WAITER);
  await guideButton(page).click();
  await tile(page, TUTORIALS[0]).click();
  await expect(page.getByRole("alert")).toContainText("Video non disponibile");
  await sheet(page).getByRole("button", { name: "Video", exact: true }).click();
  await expect(guideOf(page)).toBeVisible();
});

test("se l'indirizzo dei video non risponde, il video parte dalla copia sul sito del menù", async ({ page }) => {
  await playableVideos(page);
  await page.route("http://video.test/**", (route) => route.abort());
  await enter(page, TEST_WAITER);
  await guideButton(page).click();
  await tile(page, TUTORIALS[0]).click();
  const video = page.locator("video");
  await expect(video).toHaveAttribute("src", tutorialFiles(TUTORIALS[0], "phone").video);
  await expect.poll(() => video.evaluate((v) => v.currentTime)).toBeGreaterThan(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("indirizzi di un video: prima la copia altrove, poi questo sito; senza copia solo questo sito", () => {
  const here = tutorialFiles(TUTORIALS[0], "till").video;
  expect(videoSources(TUTORIALS[0], "till", "https://altrove.it/media/")).toEqual([`https://altrove.it/media${here}`, here]);
  expect(videoSources(TUTORIALS[0], "till", "")).toEqual([here]);
});

// Interruttori (site.config.js > features): nei test i video sono accesi, qui si
// guarda l'app com'è quando sono spenti o accesi da una parte sola.
const withFeatures = (page, names) => page.addInitScript((value) => localStorage.setItem("mdp.features", value), names);

test("video spenti sul telefono: niente benvenuto al primo accesso, niente «Guida» nelle sezioni né dentro un tavolo", async ({ page }) => {
  await withFeatures(page, "guideTill");
  const account = await newStaff({ role: "admin" });
  await writeAcceptances(account.uid);
  await enter(page, account);
  await expect(app(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Profilo" })).toBeVisible();
  await expect(guideOf(page)).toHaveCount(0);
  await expect(guideButton(page)).toHaveCount(0);
  const table = freshTableNumber();
  opened.push(table);
  await openPhoneTable(page, table);
  await expect(guideButton(page)).toHaveCount(0);
});

test.describe("cassa", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test("l'account condiviso della cassa entra senza conferme né benvenuto; «Guida» sta nella barra in alto, con i video della cassa", async ({ page }) => {
    const account = await newStaff({ role: "admin" });
    await installDesktopBridgeMock(page, { savedLogin: account });
    await page.goto("/?area=staff");
    const sections = page.getByRole("navigation", { name: "Sezioni della sala" });
    await expect(sections).toBeVisible();
    await expect(gate(page)).toHaveCount(0);
    await expect(guideOf(page)).toHaveCount(0);
    await playableVideos(page);
    await sections.getByRole("button", { name: /^prenotazioni$/i }).click();
    const button = await guideButton(page).boundingBox();
    expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(48);
    await guideButton(page).click();
    await guideOf(page).getByRole("button", { name: "Guarda: Le prenotazioni" }).click();
    const video = page.locator("video");
    await expect(video).toHaveAttribute("src", elsewhere("/tutorial/till/05-prenotazioni.mp4"));
    await expect.poll(() => video.evaluate((v) => v.currentTime)).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Video", exact: true }).click();
    await guideOf(page).getByRole("button", { name: "Indietro", exact: true }).click();
    await expect(sections.getByRole("button", { name: /^prenotazioni$/i })).toHaveAttribute("aria-current", "page");
    await sections.getByRole("button", { name: /^menù$/i }).click();
    await page.getByRole("button", { name: "Impostazioni" }).click();
    await pickSettingInTill(page, "Condizioni e privacy");
    await expect(page.getByRole("region", { name: "Chi ha confermato" })).toBeVisible();
    await page.getByRole("button", { name: "Impostazioni", exact: true }).last().click();
    await page.getByRole("region", { name: "Personale e Accessi" }).getByRole("button", { name: /^Formazione/ }).click();
    await expect(page.getByRole("list", { name: "A che punto sono" }).getByRole("listitem").filter({ hasText: "Cameriere di test" })).toContainText(/visti/i);
  });
});

test.describe("cassa, video spenti", () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test("con i video spenti la cassa non ha «Guida» né Formazione, e il resto della barra c'è", async ({ page }) => {
    await withFeatures(page, "none");
    const account = await newStaff({ role: "admin" });
    await installDesktopBridgeMock(page, { savedLogin: account });
    await page.goto("/?area=staff");
    const sections = page.getByRole("navigation", { name: "Sezioni della sala" });
    await sections.getByRole("button", { name: /^menù$/i }).click();
    await expect(guideButton(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Impostazioni" }).click();
    await page.getByRole("region", { name: "Impostazioni del menù" }).getByRole("button", { name: /^Personale e Accessi/ }).click();
    await expect(page.getByRole("button", { name: /^Condizioni e privacy/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Formazione/ })).toHaveCount(0);
  });
});

/* ------------------------------ senza browser ------------------------------ */

test("i documenti si chiedono solo con testi approvati e dati completi", () => {
  const complete = { approvedOn: "2027-01-01", controller: { name: "A", vatID: "1", address: "B", email: "c@d.it" }, provider: { name: "E", email: "f@g.it" }, dataRegion: "UE" };
  expect(missingLegalData(complete)).toEqual([]);
  expect(missingLegalData({ ...complete, dataRegion: null })).toEqual(["dataRegion"]);
  expect(legalReady({ ...complete, approvedOn: null })).toBe(false);
  expect(legalReady({ ...complete, provider: { name: null, email: null } })).toBe(false);
  // Finché nei testi c'è un punto [DA DECIDERE] non si pubblicano, qualunque cosa dica la configurazione.
  const open = LEGAL_DOCUMENTS.some((d) => JSON.stringify(d.sections(complete)).includes("[DA DECIDERE"));
  expect(legalReady(complete)).toBe(!open);
  if (open) expect(legalReady(site.legal)).toBe(false);
  const [first, second] = LEGAL_DOCUMENTS;
  expect(pendingDocuments(LEGAL_DOCUMENTS, [{ document: first.key, version: first.version }])).toEqual([second]);
});

test("una funzione è accesa solo se è scritto nella configurazione, o se la si forza per provarla", () => {
  expect(featureOn({ guidePhone: true }, "guidePhone")).toBe(true);
  expect(featureOn({ guidePhone: false }, "guidePhone")).toBe(false);
  expect(featureOn({}, "guidePhone")).toBe(false);
  expect(featureOn(undefined, "guidePhone")).toBe(false);
  expect(featureOn({ guidePhone: false }, "guidePhone", "guideTill, guidePhone")).toBe(true);
  expect(featureOn({ guidePhone: true }, "guidePhone", "guideTill")).toBe(false);
  expect(featureOn({}, "guidePhone", "all")).toBe(true);
  expect(featureOn({ guidePhone: true }, "guidePhone", "none")).toBe(false);
});

test("ogni video ha file, copertina e sottotitoli, e pesa poco per la rete del telefono", () => {
  expect(new Set(TUTORIALS.map((v) => v.id)).size).toBe(TUTORIALS.length);
  // Solo i dispositivi con la guida accesa: gli altri video possono mancare.
  for (const v of DEVICES.filter((d) => featureOn(site.features, GUIDE_FEATURE[d])).flatMap((device) => TUTORIALS.map((video) => ({ video, device })))) {
    const files = Object.values(tutorialFiles(v.video, v.device)).map((f) => `public${f}`);
    for (const file of files) expect(existsSync(file), file).toBe(true);
    expect(statSync(files[0]).size, files[0]).toBeLessThan(6 * 1024 * 1024);
    expect(readFileSync(files[1], "utf8")).toMatch(/^WEBVTT/);
  }
  expect(nextTutorial(TUTORIALS, { [TUTORIALS[0].id]: 1 }).id).toBe(TUTORIALS[1].id);
  expect(nextTutorial(TUTORIALS, Object.fromEntries(TUTORIALS.map((v) => [v.id, v.version])))).toBeNull();
  // Un video che mostra una strada superata non si propone a nessuno.
  expect(tutorialsFor({ isAdmin: true })).toEqual(TUTORIALS.filter((v) => !v.paused));
  expect(suggestedTutorial(TUTORIALS, {}, "reservations").screen).toBe("reservations");
  expect(suggestedTutorial(TUTORIALS, {}, "stats").id).toBe(TUTORIALS[0].id);
});

test("ogni schermata dice in quali video della guida si vede, così cambiandola si sa cosa rigirare", () => {
  const screens = readdirSync("src", { recursive: true }).map((f) => `src/${f.replaceAll("\\", "/")}`).filter((f) => f.endsWith(".jsx"));
  expect(screens.filter((f) => !videosOf(f))).toEqual([]);
  for (const key of Object.keys(VIDEOS_BY_FILE)) expect(existsSync(key), key).toBe(true);
  const shown = new Set(Object.values(VIDEOS_BY_FILE).flat());
  expect(TUTORIALS.filter((v) => !shown.has(v.id))).toEqual([]);
  expect(videosTouchedBy(["src/StaffNotes.jsx", "README.md"]).map((v) => v.id)).toEqual(["note-sala"]);
  expect(videosTouchedBy(["src/settings/StaffPanel.jsx"]).map((v) => v.id)).toEqual(["personale"]);
  expect(videosTouchedBy(["src/settings/LinksPanel.jsx"])).toEqual([]);
});
