import { test, expect } from "./helpers/test.js";
import fs from "node:fs";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { TEST_ADMIN, TEST_OWNER, TEST_WAITER } from "./test-env";
import { staffLogin } from "./helpers/staffLogin";
import { dbAs } from "./helpers/emulatorApp";
import { createDeveloper, listRemotely, removeRemotely, writeRemotely } from "./helpers/appHealth";
import { removeNewStaff } from "./helpers/newStaff";
import { PHONE, sheet } from "./helpers/phone";
import { can } from "../src/core/permissions.js";
import { buildFeedback, demandByTopic, expiredAudio, votesByRoadmap } from "../src/core/feedback.js";
import { guessTopic } from "../src/core/topics.js";
import { buildErrorReport, createLimiter, errorsPerDay, errorState, isNoise } from "../src/core/errorReports.js";
import { roadmapByStage, roadmapProblems } from "../src/core/roadmap.js";
import { activeMinutes, daysToSave, invoiceText, proposedMinutes, readWorkFile, workByDay, workByMonth } from "../src/core/workLog.js";
import { devBrief } from "../src/core/devBrief.js";

// Segnalazioni, errori dell'app, cose da fare e ore (docs/segnalazioni.md).
// La cassa è in till-sala.spec.js.
const at = (iso) => ({ toMillis: () => Date.parse(iso) });
// Solo lettere: dagli errori i numeri si tolgono.
const TAG = () => `prova-${Array.from({ length: 12 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join("")}`;

test.describe("regole (logica)", () => {
  test("una segnalazione vuole un testo o una voce; l'argomento si capisce dalle parole o dalla schermata", () => {
    expect(buildFeedback({ kind: "error", text: "  " }).error).toMatch(/Scrivi qualcosa/);
    expect(buildFeedback({ kind: "boh", text: "x" }).error).toBeTruthy();
    expect(buildFeedback({ kind: "idea", text: "", audio: { size: 2_000_000, seconds: 50 } }).error).toMatch(/troppo lunga/);
    expect(buildFeedback({ kind: "idea", text: "", audio: { size: 9000, seconds: 3.4 } }).value).toMatchObject({ audioSeconds: 3, status: "new", topic: "app" });
    expect(guessTopic("La stampante non stampa lo scontrino")).toBe("printing");
    expect(guessTopic("non va", "reservations")).toBe("bookings");
  });

  test("cosa chiedono di più: contano le persone diverse, non chi insiste", () => {
    const f = (uid, topic, extra) => ({ createdBy: { uid }, topic, status: "new", createdAt: at("2026-12-29T10:00:00Z"), ...extra });
    const list = [f("a", "menu"), f("a", "menu"), f("a", "menu"), f("b", "bookings", { roadmapId: "x" }), f("c", "bookings", { roadmapId: "x", status: "done" })];
    const rows = demandByTopic(list, Date.parse("2026-12-30T10:00:00Z"));
    expect(rows.map((r) => [r.topic.key, r.total, r.people, r.open])).toEqual([["bookings", 2, 2, 1], ["menu", 3, 1, 3]]);
    expect(votesByRoadmap(list)).toEqual({ x: { total: 2, people: 2 } });
    const closed = { audioSeconds: 5, status: "done", updatedAt: at("2026-10-01T10:00:00Z") };
    expect(expiredAudio([closed, { ...closed, status: "new" }], Date.parse("2026-12-30T10:00:00Z"))).toEqual([closed]);
  });

  test("lo stesso errore ha la stessa impronta anche in un'altra versione, senza dati delle persone", () => {
    const error = (message, file, line) => Object.assign(new Error(message), { stack: `TypeError: ${message}\n    at save (https://sito.it/assets/${file}:1:${line})` });
    const context = { screen: "waiter", device: "Android · Chrome", version: "1", role: "waiter" };
    const one = buildErrorReport({ kind: "crash", error: error("Tavolo 12 non trovato", "Waiter-Ab3dE_9x.js", 100) }, context);
    const two = buildErrorReport({ kind: "crash", error: error("Tavolo 7 non trovato", "Waiter-Zz3dE-91.js", 999) }, context);
    expect(one.id).toBe(two.id);
    expect(one.id).toMatch(/^[0-9a-f]{16}$/);
    expect(buildErrorReport({ kind: "code", error: error("altro", "Waiter-Ab3dE_9x.js", 1) }, context).id).not.toBe(one.id);
    const personal = buildErrorReport({ kind: "code", error: error("Mario mario@posta.it 333 123 4567", "a.js", 1) }, context).fields;
    expect(`${personal.message} ${personal.stack}`).not.toMatch(/mario@posta|4567/);
    expect(isNoise({ message: "Failed to fetch" })).toBe(true);
    expect(buildErrorReport({ kind: "handled", error: Object.assign(new Error("offline"), { code: "unavailable" }) }, context)).toBeNull();
    expect(buildErrorReport({ kind: "handled", error: Object.assign(new Error("no"), { code: "permission-denied" }), where: "[ore]" }, context).fields.message).toBe("[ore] (permission-denied) no");
    const allowed = createLimiter({ every: 100, max: 2 });
    expect([allowed("a", 0), allowed("a", 50), allowed("a", 100), allowed("b", 0), allowed("c", 0)]).toEqual([true, false, true, true, false]);
  });

  test("un errore risolto che ricompare riapre da solo, uno che tace si mette da parte", () => {
    const now = Date.parse("2026-12-30T10:00:00Z");
    const e = (status, last, changed = null) => ({ status, lastSeenAt: at(last), statusAt: changed && at(changed), days: { "2026-12-30": 2 }, count: 2 });
    expect(errorState(e("new", "2026-12-30T09:00:00Z"), now)).toBe("new");
    expect(errorState(e("fixed", "2026-12-28T09:00:00Z", "2026-12-29T09:00:00Z"), now)).toBe("fixed");
    expect(errorState(e("fixed", "2026-12-30T09:00:00Z", "2026-12-29T09:00:00Z"), now)).toBe("back");
    expect(errorState(e("new", "2026-12-01T09:00:00Z"), now)).toBe("quiet");
    expect(errorsPerDay([e("new", "2026-12-30T09:00:00Z")], new Date(now), 2)).toEqual([{ day: "2026-12-29", count: 0 }, { day: "2026-12-30", count: 2 }]);
  });

  test("roadmap.json è scritto bene; prima le cose chieste da più persone", () => {
    const { items } = JSON.parse(fs.readFileSync(new URL("../roadmap.json", import.meta.url), "utf8"));
    expect(roadmapProblems(items)).toEqual([]);
    expect(roadmapProblems([{ ...items[0], topic: "boh" }, items[0]])).toHaveLength(2);
    const ideas = items.filter((i) => i.stage === "idea");
    const last = ideas.at(-1).id;
    expect(roadmapByStage(items, { [last]: { total: 3, people: 3 } }).find((c) => c.stage.key === "idea").items[0].id).toBe(last);
  });

  test("le ore: pause lunghe escluse, conversazioni insieme contate una volta, solo le confermate si fatturano", () => {
    const min = (n) => Date.parse("2026-12-30T09:00:00Z") + n * 60_000;
    expect(activeMinutes([min(0), min(20), min(90)], { gap: 30 * 60_000, alone: 10 * 60_000 })).toBe(30);
    const tokens = { input: 1, output: 2, cache: 3 };
    const [day] = workByDay([{ at: min(0), session: "a", person: true }, { at: min(20), session: "b", person: true }, { at: min(4), session: "a", tokens }], [{ at: min(5), title: "Fatto" }]);
    expect(day).toEqual({ day: "2026-12-30", minutes: 20, agentMinutes: 4, sessions: 2, tokens, done: ["Fatto"] });
    expect(proposedMinutes({ minutes: 100 })).toBe(105);
    expect(readWorkFile("ciao").error).toBeTruthy();
    expect(readWorkFile(JSON.stringify({ type: "ore-di-lavoro", days: [{ ...day, minutes: -1 }] })).error).toBeTruthy();
    expect(readWorkFile(JSON.stringify({ type: "ore-di-lavoro", days: [day] })).days).toEqual([day]);
    const confirmed = { ...day, day: "2026-12-29", confirmed: true, billedMinutes: 90, note: "Stampe" };
    expect(daysToSave([day, { ...day, day: "2026-12-29" }], [confirmed])).toEqual([day]);
    const [month] = workByMonth([day, confirmed]);
    expect([month.billed, month.waiting]).toEqual([90, 1]);
    expect(invoiceText(month, "app")).toContain("29/12/2026 · 1,50 ore · Stampe\n\nTotale: 1,50 ore");
  });

  test("lo sviluppatore può quello che può un amministratore; il riassunto non dice chi ha scritto", () => {
    expect(["menu.edit", "staff.accounts", "app.view", "staff.pay"].every((key) => can({ role: "developer" }, key))).toBe(true);
    expect(can({ role: "waiter" }, "app.view")).toBe(false);
    expect(can({ role: "waiter", allowed: ["menu.edit"] }, "menu.edit")).toBe(false);
    const text = devBrief({ errors: [], version: "1", feedback: [{ kind: "idea", topic: "menu", text: "Più foto", status: "new", createdBy: { uid: "u", name: "Segreta" } }] });
    expect(text).toContain("Più foto");
    expect(text).not.toContain("Segreta");
  });
});

test.describe("accessi (firestore.rules)", () => {
  let dev;
  test.beforeEach(async () => { dev = await createDeveloper(); });
  test.afterEach(async () => { await removeNewStaff(dev); });
  const denied = (promise) => expect(promise).rejects.toMatchObject({ code: "permission-denied" });
  const report = { kind: "code", message: "m", stack: "", place: "", screen: "", device: "", version: "", role: "", status: "new", statusAt: null, count: 1, days: { "2026-12-30": 1 } };

  test("solo il proprietario nomina uno sviluppatore; lo sviluppatore non tocca amministratori e proprietario", async () => {
    const admin = await dbAs(TEST_ADMIN), owner = await dbAs(TEST_OWNER), developer = await dbAs(dev);
    const id = TAG();
    await denied(setDoc(doc(admin, "staff", id), { name: "x", role: "developer" }));
    await denied(setDoc(doc(developer, "staff", id), { name: "x", role: "developer" }));
    await setDoc(doc(owner, "staff", id), { name: "x", role: "admin" });
    await denied(updateDoc(doc(developer, "staff", id), { role: "waiter" }));
    await removeRemotely(`staff/${id}`);
  });

  test("errori: un cameriere li aggiunge ma non li legge né li chiude; segnalazioni e voce le leggono solo i giusti; ore solo confermate", async () => {
    const waiter = await dbAs(TEST_WAITER), admin = await dbAs(TEST_ADMIN), developer = await dbAs(dev);
    const { serverTimestamp, increment } = await import("firebase/firestore");
    const id = Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
    const seen = { firstSeenAt: serverTimestamp(), lastSeenAt: serverTimestamp() };
    await denied(setDoc(doc(waiter, "errorReports", id), { ...report, ...seen, count: 50 }));
    await setDoc(doc(waiter, "errorReports", id), { ...report, ...seen });
    await updateDoc(doc(waiter, "errorReports", id), { count: increment(1), lastSeenAt: serverTimestamp(), "days.2026-12-30": increment(1) });
    await denied(updateDoc(doc(waiter, "errorReports", id), { count: increment(5), lastSeenAt: serverTimestamp(), "days.2026-12-30": increment(5) }));
    await denied(updateDoc(doc(waiter, "errorReports", id), { status: "fixed", statusAt: serverTimestamp() }));
    await denied(getDoc(doc(waiter, "errorReports", id)));
    expect((await getDoc(doc(admin, "errorReports", id))).data().count).toBe(2);
    await denied(updateDoc(doc(admin, "errorReports", id), { status: "fixed", statusAt: serverTimestamp() }));
    await updateDoc(doc(developer, "errorReports", id), { status: "fixed", statusAt: serverTimestamp() });

    const mine = TAG();
    await writeRemotely(`feedback/${mine}`, { text: "x", status: "new", reply: "", createdBy: { uid: "un-altro", name: "" } });
    await writeRemotely(`feedbackAudio/${mine}`, { uid: "un-altro", type: "audio/webm" });
    await denied(getDoc(doc(waiter, "feedback", mine)));
    await getDoc(doc(admin, "feedback", mine));
    await denied(updateDoc(doc(admin, "feedback", mine), { reply: "no" }));
    await denied(getDoc(doc(admin, "feedbackAudio", mine)));
    await getDoc(doc(developer, "feedbackAudio", mine));

    await writeRemotely("workLog/2020-01-01", { confirmed: false, billedMinutes: 0 });
    await denied(getDoc(doc(admin, "workLog", "2020-01-01")));
    await denied(setDoc(doc(admin, "workLog", "2020-01-01"), { confirmed: true }));
    await writeRemotely("workLog/2020-01-01", { confirmed: true, billedMinutes: 60 });
    await getDoc(doc(admin, "workLog", "2020-01-01"));
    await denied(getDoc(doc(waiter, "workLog", "2020-01-01")));
    await Promise.all([`errorReports/${id}`, `feedback/${mine}`, `feedbackAudio/${mine}`, "workLog/2020-01-01"].map(removeRemotely));
  });
});

test.describe("dal telefono", () => {
  test.use({ ...PHONE, permissions: ["clipboard-read", "clipboard-write"] });

  let dev;
  const texts = [];
  const paths = [];
  test.beforeEach(async () => { dev = await createDeveloper(); });
  test.afterEach(async () => {
    const wanted = texts.splice(0);
    for (const f of await listRemotely("feedback")) {
      if (wanted.includes(f.fields.text?.stringValue) || f.fields.createdBy?.mapValue.fields.uid?.stringValue === dev.uid) paths.push(`feedback/${f.id}`, `feedbackAudio/${f.id}`);
    }
    for (const e of await listRemotely("errorReports")) if (wanted.includes(e.fields.message?.stringValue)) paths.push(`errorReports/${e.id}`);
    await Promise.all(paths.splice(0).map(removeRemotely));
    await removeNewStaff(dev);
  });

  async function openProfile(page, account) {
    await page.goto("/?area=staff");
    await staffLogin(page, account);
    await page.getByRole("banner").getByRole("button", { name: /Profilo/ }).click();
    return sheet(page, "Profilo");
  }
  async function openHealth(page, account, tab) {
    await (await openProfile(page, account)).getByRole("button", { name: /^Come va l'app/ }).click();
    const health = sheet(page, "Come va l'app");
    if (tab) await health.getByRole("button", { name: tab, exact: true }).click();
    return health;
  }
  const noSideScroll = (page) => page.evaluate(() => [...globalThis.document.querySelectorAll("[role=dialog] *, html")].every((el) => el.tagName === "SELECT" || el.scrollWidth <= el.clientWidth + 1 || globalThis.getComputedStyle(el).overflowX === "visible" || globalThis.getComputedStyle(el).overflowX === "hidden"));

  test("un cameriere segnala, lo sviluppatore risponde e collega la cosa da fare; il cameriere legge la risposta", async ({ page, browser }) => {
    const text = `Vorrei le prenotazioni per settimana ${TAG()}`;
    texts.push(text);
    const profile = await openProfile(page, TEST_WAITER);
    await expect(profile.getByRole("button", { name: /^Come va l'app/ })).toHaveCount(0);
    await profile.getByRole("button", { name: /^Segnala/ }).click();
    const feedback = sheet(page, "Segnala");
    await expect(feedback.getByRole("button", { name: "Invia" })).toBeDisabled();
    await feedback.getByRole("button", { name: "Un'idea" }).click();
    await feedback.getByLabel("Oppure scrivi").fill(text);
    expect(await noSideScroll(page)).toBe(true);
    await feedback.getByRole("button", { name: "Invia" }).click();
    await expect(feedback.getByRole("status").filter({ hasText: "Inviata" })).toBeVisible();
    const mine = feedback.getByRole("article").filter({ hasText: text });
    await expect(mine).toContainText("Inviata");

    const other = await browser.newContext(PHONE);
    const devPage = await other.newPage();
    const health = await openHealth(devPage, dev, "Richieste");
    await expect(health.getByRole("list", { name: "Richieste per argomento" })).toContainText("Prenotazioni");
    await health.getByRole("button", { name: new RegExp(text) }).click();
    const request = sheet(devPage, "Richiesta");
    await expect(request.getByRole("button", { name: "Prenotazioni", exact: true })).toHaveAttribute("aria-pressed", "true");
    await request.getByLabel("Risposta").fill("Buona idea, arriva presto.");
    await request.getByRole("button", { name: "Ci stiamo lavorando" }).click();
    await request.getByLabel("Cosa da fare che la soddisfa").selectOption(JSON.parse(fs.readFileSync("roadmap.json", "utf8")).items.find((i) => i.stage === "next").id);
    await request.getByRole("button", { name: "Salva" }).click();
    await expect(request.getByText(/^Salvato/)).toBeVisible();
    await request.getByRole("button", { name: "Richieste" }).click();
    await health.getByRole("button", { name: "Da fare", exact: true }).click();
    await health.getByRole("button", { name: /^Prossime/ }).click();
    await expect(health.getByText(/La chied/).first()).toBeVisible();
    await other.close();

    await expect(mine).toContainText("Buona idea, arriva presto.");
    await expect(mine).toContainText("Ci stiamo lavorando");
  });

  test("a voce: si registra, si riascolta, si può rifare; chi sviluppa la sente", async ({ page, browser }) => {
    // Un microfono finto (un suono continuo): la registrazione è quella vera del browser.
    await page.addInitScript(() => {
      globalThis.navigator.mediaDevices.getUserMedia = async () => {
        const context = new globalThis.AudioContext(), tone = context.createOscillator(), out = context.createMediaStreamDestination();
        tone.connect(out);
        tone.start();
        globalThis.__tone = { context, tone }; // tenuto vivo: altrimenti il browser lo butta e il suono si ferma
        while (context.currentTime === 0) await new Promise((r) => { setTimeout(r, 20); }); // il suono è partito davvero
        return out.stream;
      };
    });
    await (await openProfile(page, dev)).getByRole("button", { name: /^Segnala/ }).click();
    const feedback = sheet(page, "Segnala");
    const speak = async () => {
      await feedback.getByRole("button", { name: "Dillo a voce" }).click();
      await expect(feedback.getByRole("button", { name: /^Ho finito · [1-9]/ })).toBeVisible();
      await expect(feedback.getByRole("button", { name: "Invia" })).toBeDisabled();
      await feedback.getByRole("button", { name: /^Ho finito/ }).click();
      await expect(feedback.getByLabel("La tua registrazione")).toBeVisible();
    };
    await speak();
    await feedback.getByRole("button", { name: "Cancella e rifai" }).click();
    await speak();
    await feedback.getByRole("button", { name: "Invia" }).click();
    await expect(feedback.getByRole("status").filter({ hasText: "Inviata" })).toBeVisible();

    const other = await browser.newContext(PHONE);
    const devPage = await other.newPage();
    const health = await openHealth(devPage, dev, "Richieste");
    await health.getByRole("button", { name: /Messaggio a voce.*Chi sviluppa/ }).first().click();
    await sheet(devPage, "Richiesta").getByRole("button", { name: /^Ascolta/ }).click();
    const player = sheet(devPage, "Richiesta").getByLabel("Registrazione");
    await expect(player).toBeVisible();
    await expect.poll(() => player.evaluate((el) => el.readyState)).toBeGreaterThan(0);
    await other.close();
  });

  test("l'app si accorge da sola di un errore: chi amministra lo vede, chi sviluppa lo risolve, e se torna riapre", async ({ page, browser }) => {
    const message = `Errore di ${TAG()}`;
    texts.push(message);
    const waiterContext = await browser.newContext(PHONE);
    const waiterPage = await waiterContext.newPage();
    await waiterPage.goto("/cameriere");
    await staffLogin(waiterPage, TEST_WAITER);
    await expect(waiterPage.getByRole("button", { name: "Nuovo tavolo" })).toBeVisible({ timeout: 15_000 });
    const breakIt = () => waiterPage.evaluate((m) => { setTimeout(() => { throw new Error(m); }, 0); }, message);
    await breakIt();
    const counted = async () => (await listRemotely("errorReports")).find((e) => e.fields.message.stringValue.includes(message))?.fields;
    await expect.poll(async () => (await counted())?.count.integerValue).toBe("1");
    expect((await counted()).role.stringValue).toBe("waiter");

    const health = await openHealth(page, dev);
    await expect(health.getByRole("status").filter({ hasText: /da sistemare/ })).toBeVisible();
    await health.getByRole("button", { name: "Errori", exact: true }).click();
    const row = health.getByRole("group", { name: "Errori", exact: true }).getByRole("button", { name: new RegExp(message) });
    await row.click();
    await sheet(page, "Errore").getByRole("button", { name: "Risolto" }).click();
    await expect(sheet(page, "Errore").getByText("Risolto").first()).toBeVisible();
    await sheet(page, "Errore").getByRole("button", { name: "Errori" }).click();
    await expect(row).toHaveCount(0);

    // Un'altra apertura dell'app, lo stesso errore: riapre da solo.
    await waiterPage.reload();
    await expect(waiterPage.getByRole("button", { name: "Nuovo tavolo" })).toBeVisible({ timeout: 15_000 });
    await breakIt();
    await expect(row).toContainText("È tornato");
    await waiterContext.close();

    const adminContext = await browser.newContext(PHONE);
    const adminPage = await adminContext.newPage();
    const seen = await openHealth(adminPage, TEST_ADMIN, "Errori");
    await seen.getByRole("group", { name: "Errori", exact: true }).getByRole("button", { name: new RegExp(message) }).click();
    await expect(sheet(adminPage, "Errore")).toContainText("2 volte");
    await expect(sheet(adminPage, "Errore").getByRole("button", { name: "Risolto" })).toHaveCount(0);
    await adminContext.close();
  });

  test("ore: chi sviluppa carica il file, corregge e conferma; l'amministratore vede solo le confermate", async ({ page, browser }) => {
    const days = ["2001-03-05", "2001-03-06"].map((day) => ({ day, minutes: 95, agentMinutes: 200, sessions: 2, tokens: { input: 1000, output: 2000, cache: 900_000 }, done: [`Lavoro del ${day}`] }));
    paths.push(...days.map((d) => `workLog/${d.day}`));
    const health = await openHealth(page, dev, "Ore");
    const file = health.getByLabel("File delle ore");
    await file.setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
    await expect(health.getByRole("alert")).toContainText("npm run ore");
    await file.setInputFiles({ name: "ore.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ type: "ore-di-lavoro", days })) });
    const month = health.getByRole("region", { name: "marzo 2001" });
    await expect(month).toContainText("2 da confermare");
    await month.getByRole("button", { name: /lunedì 5 marzo/i }).click();
    const day = sheet(page, /lunedì 5 marzo/i);
    await expect(day.getByRole("region", { name: "Ore da fatturare" }).getByRole("status")).toHaveText("1 h 30");
    await day.getByRole("button", { name: "Un quarto d'ora in più" }).click();
    await day.getByRole("button", { name: "Conferma 1 h 45" }).click();
    await expect(month).toContainText("1 da confermare");
    await month.getByRole("button", { name: "Copia il riepilogo del mese" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Totale: 1,75 ore");
    expect(await noSideScroll(page)).toBe(true);

    const other = await browser.newContext(PHONE);
    const adminPage = await other.newPage();
    const seen = (await openHealth(adminPage, TEST_ADMIN, "Ore")).getByRole("region", { name: "marzo 2001" });
    await expect(seen.getByRole("button", { name: /5 marzo/ })).toContainText("1 h 45");
    await expect(seen.getByRole("button", { name: /6 marzo/ })).toHaveCount(0);
    await other.close();
  });

  test("da fare: ogni cosa si apre su una scheda con i passi; tutto senza scorrere di lato", async ({ page }) => {
    const health = await openHealth(page, TEST_ADMIN, "Da fare");
    await health.getByRole("button", { name: /^Fatte/ }).click();
    await health.getByRole("button", { name: /Segnalazioni ed errori/ }).click();
    const item = sheet(page, "Segnalazioni ed errori");
    await expect(item.getByRole("list", { name: "I passi" }).getByRole("listitem")).toHaveCount(4);
    expect(await noSideScroll(page)).toBe(true);
  });
});
