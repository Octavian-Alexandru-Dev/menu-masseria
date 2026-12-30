import { test, expect } from "./helpers/test.js";
import { fakeAccountService, resetCode } from "./helpers/accountService.js";
import { createNewStaff, markWelcomedRemotely, removeNewStaff, writeAcceptances } from "./helpers/newStaff.js";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, sheet } from "./helpers/phone";
import { morningReport, reportText, weekRanges, weekReport } from "../src/core/emailReports.js";

// Password, email personale e riassunti (docs/personale.md, docs/accesso-unico.md).
test.describe("Riassunti: regole", () => {
  const booking = (time, adults, more = {}) => ({ date: "2026-11-27", time, name: "Rossi", phone: "333", notes: "allergica", covers: { adults, children: 0 }, status: "confirmed", tables: [1], ...more });
  const order = (day, price, names, adults = 2) => ({ id: `${day}-${names}`, status: "closed", closedAt: new Date(`${day}T20:00:00Z`), openedAt: new Date(`${day}T19:00:00Z`), covers: { adults, children: 0 }, items: names.map((name) => ({ name, price, quantity: 1, categoryName: "Primi" })) });

  test("il mattino: persone per turno e cose da guardare, mai nomi, telefoni o note", () => {
    const r = morningReport({ today: "2026-11-27", waiting: 1, reservations: [booking("13:00", 4), booking("20:00", 10, { tables: [] }), booking("20:30", 2, { status: "cancelled" }), booking("21:00", 2, { date: "2026-11-28" })] });
    expect(r).toEqual({ title: "Oggi, venerdì 27 novembre", lines: ["Pranzo: 4 persone, 1 prenotazione.", "Cena: 10 persone, 1 prenotazione.", "Il gruppo più grande è di 10 persone.", "1 prenotazione è ancora senza tavolo.", "1 cliente aspetta una risposta."] });
    expect(reportText(r)).not.toMatch(/Rossi|333|allergica/);
    expect(morningReport({ today: "2026-11-27", waiting: 0, reservations: [] }).lines).toEqual(["Nessuna prenotazione per oggi."]);
  });

  test("la settimana: confronto con quella prima e consigli solo quando i numeri lo dicono", () => {
    expect(weekRanges("2026-11-30")).toEqual({ now: { from: "2026-11-23", to: "2026-11-29" }, before: { from: "2026-11-16", to: "2026-11-22" } });
    const many = (day, n, name) => Array.from({ length: n }, (_, i) => ({ ...order(day, "10", [name]), id: `${day}-${i}` }));
    const text = reportText(weekReport({ today: "2026-11-30", before: many("2026-11-18", 10, "Lasagne"), now: [...many("2026-11-25", 4, "Lasagne"), ...many("2026-11-28", 7, "Gnocchi")] }, { timeZone: "Europe/Rome" }));
    expect(text).toContain("La settimana dal 23 novembre al 29 novembre");
    expect(text).toContain("Incasso: 110,00 €, 10% in più della settimana prima.");
    expect(text).toContain("Il giorno migliore: sabato 28 novembre");
    expect(text).toContain("I più ordinati: Gnocchi (7), Lasagne (4).");
    expect(text).toContain("«Lasagne» è passato da 10 a 4");
    expect(weekReport({ today: "2026-11-30", now: [], before: [] }).lines).toEqual(["Nessun conto chiuso in questi giorni."]);
    expect(reportText(weekReport({ today: "2026-11-30", now: many("2026-11-25", 3, "Lasagne"), before: [] }))).not.toMatch(/settimana prima|consiglio/);
  });
});

test.describe("Dal telefono", () => {
  test.use(PHONE);
  let made = [];
  const person = async () => {
    const account = await createNewStaff({ name: `Conto ${Date.now()}` });
    made.push(account);
    await writeAcceptances(account.uid);
    await markWelcomedRemotely(account.uid);
    return account;
  };
  test.afterEach(async () => { await Promise.all(made.map(removeNewStaff)); made = []; });
  const nav = (page) => page.getByRole("navigation", { name: "Sezioni" });
  const enter = async (page, account) => { await page.goto("/?area=staff"); await staffLogin(page, account); await expect(nav(page)).toBeVisible(); };
  const profile = async (page, row) => { await page.getByRole("banner").getByRole("button", { name: "Profilo" }).click(); await sheet(page, "Profilo").getByRole("button", { name: new RegExp(`^${row}`) }).click(); };
  const fitsPhone = (page) => page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth);

  test("password dimenticata: si chiede dal login, dal collegamento se ne sceglie una nuova e si è dentro", async ({ page }) => {
    const a = await person();
    const calls = await fakeAccountService(page, { "password/richiedi": { ok: true } });
    await page.goto("/?area=staff");
    await page.getByRole("button", { name: "Password dimenticata?" }).click();
    await page.getByLabel("Nome utente").fill("marco");
    await page.getByRole("button", { name: "Mandami come cambiarla" }).click();
    await expect(page.getByText("tra poco arriva un messaggio")).toBeVisible();
    expect(calls.find((c) => c.path === "password/richiedi").body).toEqual({ utente: "marco" });
    expect(await fitsPhone(page)).toBe(true);

    const code = await resetCode(a.email);
    await page.goto(`/?area=staff&da=email#reimposta=${code}`);
    await expect(page.getByText("Scegli una password nuova")).toBeVisible();
    expect(page.url()).not.toContain("reimposta");
    await page.getByLabel("Password nuova").fill("Nuova456!");
    await page.getByRole("button", { name: "Salva ed entra" }).click();
    await expect(nav(page)).toBeVisible();

    // Lo stesso collegamento non vale due volte.
    await page.goto(`/?area=staff&da=ancora#reimposta=${code}`);
    await page.getByLabel("Password nuova").fill("Altra789!");
    await page.getByRole("button", { name: "Salva ed entra" }).click();
    await expect(page.getByText("scaduto o già usato")).toBeVisible();
  });

  test("servizio spento: dice a chi chiedere, e nel profilo resta solo quello che funziona", async ({ page }) => {
    const a = await person();
    await page.goto("/?area=staff");
    await page.getByRole("button", { name: "Password dimenticata?" }).click();
    await page.getByLabel("Nome utente").fill("marco");
    await page.getByRole("button", { name: "Mandami come cambiarla" }).click();
    await expect(page.getByText("Chiedi a chi gestisce il personale")).toBeVisible();
    await page.getByRole("button", { name: "Torna all'accesso" }).click();
    await staffLogin(page, a);
    await profile(page, "Il mio account");
    const account = sheet(page, "Il mio account");
    await expect(account.getByRole("button", { name: "Cambia la password" })).toBeVisible();
    await expect(account.getByRole("button", { name: /email|dispositivi/ })).toHaveCount(0);
    await account.getByRole("button", { name: "Profilo" }).click();
    await sheet(page, "Profilo").getByRole("button", { name: /^Riassunti/ }).click();
    await expect(sheet(page, "Riassunti").getByRole("button", { name: "Riprova" })).toBeVisible();
  });

  test("il mio account: password cambiata, email con il codice, poi tolta", async ({ page }) => {
    const a = await person();
    let email = null;
    const calls = await fakeAccountService(page, {
      "contatto/leggi": () => ({ ok: true, email }), "contatto/salva": { ok: true },
      "contatto/verifica": (b) => (b.codice === "123456" ? { ok: true, email: (email = "io@example.com") } : { ok: false, error: { code: "INVALID_INPUT", message: "Codice sbagliato: ricontrollalo." } }),
      "contatto/elimina": () => { email = null; return { ok: true }; },
    });
    await enter(page, a);
    await profile(page, "Il mio account");
    const account = sheet(page, "Il mio account");
    await account.getByRole("button", { name: "Cambia la password" }).click();
    await account.getByLabel("Password di adesso").fill("sbagliata");
    await account.getByLabel("Password nuova").fill("Nuova456!");
    await account.getByRole("button", { name: "Salva" }).click();
    await expect(account.getByText("La password di adesso non è giusta.")).toBeVisible();
    await account.getByLabel("Password di adesso").fill(a.password);
    await account.getByRole("button", { name: "Salva" }).click();
    await expect(account.getByText("Password cambiata.")).toBeVisible();

    await account.getByRole("button", { name: "Aggiungi la tua email" }).click();
    await account.getByRole("textbox", { name: "Email" }).fill("io@example.com");
    await account.getByLabel("La tua password").fill("Nuova456!");
    await account.getByRole("button", { name: "Mandami il codice" }).click();
    await account.getByRole("textbox", { name: "Codice" }).fill("000000");
    await account.getByRole("button", { name: "Conferma" }).click();
    await expect(account.getByText("Codice sbagliato")).toBeVisible();
    await account.getByRole("textbox", { name: "Codice" }).fill("123456");
    await account.getByRole("button", { name: "Conferma" }).click();
    await expect(account.getByText("io@example.com")).toBeVisible();
    expect(calls.find((c) => c.path === "contatto/salva").body.email).toBe("io@example.com");
    expect(JSON.stringify(calls)).not.toContain("Nuova456!"); // la password non lascia Firebase
    expect(await fitsPhone(page)).toBe(true);

    await account.getByRole("button", { name: "Togli l'email" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Togli", exact: true }).click();
    await expect(account.getByRole("button", { name: "Aggiungi la tua email" })).toBeVisible();
  });

  test("esci da tutti i dispositivi: conferma, poi si esce anche qui", async ({ page }) => {
    const a = await person();
    const calls = await fakeAccountService(page, { "contatto/leggi": { ok: true, email: null } });
    await enter(page, a);
    await profile(page, "Il mio account");
    await sheet(page, "Il mio account").getByRole("button", { name: "Esci da tutti i dispositivi" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Esci ovunque" }).click();
    await expect(page.getByRole("button", { name: "Accedi", exact: true })).toBeVisible();
    expect(calls.find((c) => c.path === "accesso/esci").body.ovunque).toBe(true);
  });

  test("riassunti: si leggono, si mandano e si ricevono per email all'ora scelta", async ({ page }) => {
    const a = await person();
    await page.addInitScript(() => { globalThis.navigator.share = async (d) => { globalThis.shared = d.text; }; });
    const calls = await fakeAccountService(page, {
      "report/elenco": { ok: true, attivo: true, email: "io@example.com", report: [{ id: "menu.mattino", nome: "La giornata di oggi", quando: "Ogni mattina", ora: null, oraProposta: "08:00" }] },
      "report/leggi": { ok: true, titolo: "Oggi, venerdì 27 novembre", righe: ["Cena: 10 persone, 1 prenotazione."] }, "report/scegli": { ok: true },
    });
    await enter(page, a);
    await profile(page, "Riassunti");
    const report = sheet(page, "Riassunti").getByRole("region", { name: "La giornata di oggi" });
    await report.getByRole("button", { name: "Leggi" }).click();
    await expect(report.getByText("Cena: 10 persone")).toBeVisible();
    await report.getByRole("button", { name: "Manda a qualcuno" }).click();
    expect(await page.evaluate(() => globalThis.shared)).toBe("Oggi, venerdì 27 novembre\nCena: 10 persone, 1 prenotazione.");
    await report.getByRole("switch", { name: "Ricevilo per email" }).click();
    await report.getByLabel("A che ora").fill("07:30");
    await report.getByLabel("A che ora").blur();
    await expect.poll(() => calls.filter((c) => c.path === "report/scegli").map((c) => c.body.ora)).toEqual(["08:00", "07:30"]);
    await report.getByRole("switch", { name: "Ricevilo per email" }).click();
    await expect.poll(() => calls.filter((c) => c.path === "report/scegli").at(-1).body.ora).toBeNull();
    expect(await fitsPhone(page)).toBe(true);
  });
});
