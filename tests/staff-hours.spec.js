import { test, expect } from "./helpers/test.js";
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { TEST_ADMIN, TEST_OWNER } from "./test-env";
import { adminDb, dbAs, ownerDb } from "./helpers/emulatorApp.js";
import { createNewStaff, markWelcomedRemotely, removeNewStaff, writeAcceptances } from "./helpers/newStaff.js";
import { fakeAccountService, resetCode } from "./helpers/accountService.js";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo, sheet } from "./helpers/phone";
import { can, canGrant, profileFields, profileOf, withPermission, PROFILES } from "../src/core/permissions.js";
import { atTime, buildShift, dayRows, hoursCsv, hoursReport, periodDays, rowStatus, weekOf, workDay, workedMinutes } from "../src/core/shifts.js";

// Personale: ore, turni, permessi e password (docs/personale.md).
const denied = (promise) => expect(promise).rejects.toMatchObject({ code: "permission-denied" });
const waiter = (more = {}) => ({ role: "waiter", ...more });

test.describe("Regole", () => {
  test("permessi: il ruolo dà quelli di partenza, su ognuno si aggiunge o si toglie, e togliere vince", () => {
    expect(can(waiter(), "tables.discount")).toBe(true);
    expect(can(waiter({ denied: ["tables.discount"], allowed: ["tables.discount"] }), "tables.discount")).toBe(false);
    expect(can(waiter(), "stats.view")).toBe(false);
    expect(can(waiter({ allowed: ["stats.view"] }), "stats.view")).toBe(true);
    expect(can({ role: "owner", denied: ["menu.edit"] }, "menu.edit")).toBe(true); // al proprietario non si toglie niente
    expect(can(waiter({ allowed: ["staff.accounts", "menu.edit"] }), "staff.accounts")).toBe(false); // solo per un amministratore
    expect(can(waiter({ allowed: ["staff.pay"] }), "staff.pay")).toBe(false); // senza vedere le ore non serve
    expect(can(waiter(), "inventato")).toBe(false);
    expect(can(null, "stats.view")).toBe(false);
  });

  test("permessi: si salvano solo le differenze dal ruolo, e acceso uno si accende quello che gli serve", () => {
    expect(withPermission(waiter(), "staff.pay", true)).toEqual({ allowed: ["staff.pay", "staff.hours"], denied: [] });
    expect(withPermission(waiter({ allowed: ["stats.view"] }), "stats.view", false)).toEqual({ allowed: [], denied: [] });
    const without = withPermission(waiter(), "history.view", false);
    expect(without).toEqual({ allowed: [], denied: ["history.view"] });
    expect(withPermission(waiter(without), "history.view", true)).toEqual({ allowed: [], denied: [] });
    for (const p of PROFILES) expect(profileOf(waiter(profileFields(waiter(), p)))).toBe(p.key);
    expect(profileOf(waiter({ allowed: ["stats.view"] }))).toBeNull();
    // Nessuno dà quello che è stato tolto a lui.
    expect(canGrant({ role: "admin", denied: ["staff.pay"] }, waiter(), "staff.pay")).toBe(false);
    expect(canGrant({ role: "admin" }, waiter(), "staff.pay")).toBe(true);
  });

  test("ore: dopo mezzanotte, pausa, campi sbagliati, giorno di lavoro", () => {
    const { shift } = buildShift({ uid: "a", name: "Anna", day: "2026-11-27", from: "18:00", to: "00:30", breakMinutes: "30" });
    expect(workedMinutes(shift)).toBe(360);
    expect(shift).toMatchObject({ day: "2026-11-27", month: "2026-11", source: "manual" });
    expect(buildShift({ uid: "a", day: "2026-11-27", from: "", to: "12:00" }).error).toBeTruthy();
    expect(buildShift({ uid: "a", day: "2026-11-27", from: "11:00", to: "12:00", breakMinutes: 60 }).error).toContain("pausa");
    expect(workDay(new Date(2026, 10, 28, 1, 30))).toBe("2026-11-27");
    expect(weekOf("2026-11-29")).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]);
    expect(periodDays("month", "2026-11-03")).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
    expect(periodDays("last", "2026-03-10")).toHaveLength(28);
  });

  test("resoconto: ore, costo, quota dell'incasso, ritardi e chi non ha la paga", () => {
    const done = (uid, day, from, to) => buildShift({ uid, name: uid, day, from, to }).shift;
    const r = hoursReport({
      days: ["2026-11-27", "2026-11-28"], pay: { anna: 1000 }, revenue: { "2026-11-27": 50_000 },
      shifts: [done("anna", "2026-11-27", "18:20", "23:20"), done("anna", "2026-11-28", "11:00", "13:00"), done("bruno", "2026-11-28", "11:00", "12:00")],
      rota: [{ uid: "anna", name: "anna", day: "2026-11-27", from: "18:00", to: "23:00" }],
    });
    expect(r).toMatchObject({ minutes: 480, costCents: 7000, revenueCents: 50_000, planned: 300, late: 1, checked: 1, unpaid: ["bruno"] });
    expect(r.costShare).toBeCloseTo(0.14);
    expect(r.people.map((p) => [p.uid, p.minutes, p.days])).toEqual([["anna", 420, [300, 120]], ["bruno", 60, [0, 60]]]);
    expect(r.byDay.map((d) => [d.costCents, d.people])).toEqual([[5000, 1], [2000, 2]]);
    expect(r.heat[5][11]).toBe(2); // sabato alle 11: tutti e due
    expect(hoursReport({ shifts: [], days: ["2026-11-27"] })).toMatchObject({ costShare: null, revenuePerHour: null, people: [] });
    expect(hoursCsv([{ ...done("a", "2026-11-27", "18:00", "20:30"), name: "=1+1", note: 'dice "ok"; poi' }])).toContain(`'=1+1;27/11/2026;18:00;20:30;0;2,50;"dice ""ok""; poi"`);
  });

  test("la giornata: chi è dentro, chi è in ritardo, chi si è scordato di uscire", () => {
    const now = atTime("2026-11-27", "19:00");
    const rota = [["a", "18:00"], ["b", "18:00"], ["c", "20:00"]].map(([uid, from]) => ({ id: uid, uid, name: uid, day: "2026-11-27", from, to: "23:00" }));
    const rows = dayRows({ rota, shifts: [], clocks: [{ uid: "a", name: "a", start: atTime("2026-11-27", "18:12") }], now });
    expect(rows.map((r) => [r.uid, rowStatus(r, now).tone, rowStatus(r, now).text])).toEqual([
      ["a", "waiting", "Al lavoro dalle 18:12 · 12 min di ritardo"], ["b", "danger", "In ritardo: non ha timbrato"], ["c", "info", "Entra alle 20:00"],
    ]);
    const [asleep] = dayRows({ rota: [], shifts: [], clocks: [{ uid: "a", name: "a", start: atTime("2026-11-26", "18:00") }], now });
    expect(rowStatus(asleep, now).text).toBe("Uscita dimenticata?");
  });
});

test.describe("Con le persone", () => {
  test.use(PHONE);
  let made = [];
  const person = async (options) => {
    const account = await createNewStaff({ name: `Ore ${Date.now()}`, ...options });
    made.push(account);
    await writeAcceptances(account.uid);
    await markWelcomedRemotely(account.uid);
    return account;
  };
  const shiftsOf = async (uid) => (await getDocs(query(collection(await ownerDb(), "shifts"), where("uid", "==", uid)))).docs;
  test.afterEach(async () => {
    const db = await ownerDb();
    for (const a of made) {
      await Promise.all([...(await shiftsOf(a.uid)), ...(await getDocs(query(collection(db, "rota"), where("day", ">=", "2000-01-01")))).docs.filter((d) => d.data().uid === a.uid)].map((d) => deleteDoc(d.ref)));
      await Promise.all([deleteDoc(doc(db, "shiftClocks", a.uid)), deleteDoc(doc(db, "staffPay", a.uid))]);
      await removeNewStaff(a);
    }
    made = [];
  });
  const enter = async (page, account) => { await page.goto("/?area=staff"); await staffLogin(page, account); };

  test("nel database: ognuno timbra solo per sé con l'ora vera, e non vede le ore né le paghe degli altri", async () => {
    const [a, b] = [await person(), await person()];
    const db = await dbAs(a);
    const start = (uid, more = {}) => ({ uid, name: "x", start: serverTimestamp(), shift: `t-${uid}`, ...more });
    await denied(setDoc(doc(db, "shiftClocks", b.uid), start(b.uid)));
    await denied(setDoc(doc(db, "shiftClocks", a.uid), start(a.uid, { start: Timestamp.fromMillis(Date.now() - 3_600_000) })));
    await setDoc(doc(db, "shiftClocks", a.uid), start(a.uid));
    await denied(deleteDoc(doc(db, "shiftClocks", a.uid))); // si esce solo lasciando il turno
    const since = (await getDoc(doc(db, "shiftClocks", a.uid))).data().start;
    const leave = (more = {}) => {
      const batch = writeBatch(db);
      const day = workDay(since.toDate());
      batch.set(doc(db, "shifts", `t-${a.uid}`), { uid: a.uid, name: "x", day, month: day.slice(0, 7), start: since, end: serverTimestamp(), breakMinutes: 0, note: "", source: "clock", updatedAt: serverTimestamp(), updatedBy: { uid: a.uid }, ...more });
      batch.delete(doc(db, "shiftClocks", a.uid));
      return batch.commit();
    };
    await denied(leave({ start: Timestamp.fromMillis(since.toMillis() - 3_600_000) }));
    await leave();
    await denied(updateDoc(doc(db, "shifts", `t-${a.uid}`), { breakMinutes: 5 }));
    await denied(getDoc(doc(await dbAs(b), "shifts", `t-${a.uid}`)));
    await denied(getDocs(collection(db, "shifts")));
    await denied(getDocs(collection(db, "staffPay")));
    await denied(setDoc(doc(db, "rota", `t-${a.uid}`), { uid: a.uid, name: "x", day: "2026-11-27", from: "18:00", to: "23:00" }));
  });

  test("nel database: i permessi valgono davvero, e nessuno se li dà da solo", async () => {
    const a = await person();
    const db = await dbAs(a);
    await denied(updateDoc(doc(db, "staff", a.uid), { allowed: ["staff.pay"] }));
    await denied(updateDoc(doc(db, "staff", a.uid), { mustChangePassword: false, passwordChangedAt: serverTimestamp(), role: "admin" }));
    await updateDoc(doc(await adminDb(), "staff", a.uid), { allowed: ["staff.hours", "staff.pay"], denied: ["tables.cancel"] });
    await getDocs(collection(db, "staffPay"));
    await getDocs(collection(db, "shifts"));
    const order = doc(db, "orders", `t-${a.uid}`);
    await setDoc(order, { status: "open", tableNumber: 990, items: [] });
    await denied(deleteDoc(order));
    await deleteDoc(doc(await ownerDb(), "orders", `t-${a.uid}`));
    // Un amministratore a cui è stata tolta la gestione delle persone.
    const boss = await person({ role: "admin" });
    await updateDoc(doc(await ownerDb(), "staff", boss.uid), { allowed: [], denied: ["staff.accounts"] });
    await denied(updateDoc(doc(await dbAs(boss), "staff", a.uid), { denied: [] }));
  });

  test("chi lavora entra ed esce con un tocco e trova le sue ore; quelle degli altri e le persone non le vede", async ({ page }) => {
    const a = await person();
    await enter(page, a);
    await navTo(page, "Personale");
    const button = page.getByRole("button", { name: "Entro al lavoro" });
    expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(48);
    await button.click();
    await expect(page.getByRole("button", { name: "Esco dal lavoro" })).toContainText("Dentro dalle");
    await page.reload();
    await page.getByRole("button", { name: "Esco dal lavoro" }).click();
    await expect(page.getByText(/uscita segnata/)).toBeVisible();
    await expect.poll(async () => (await shiftsOf(a.uid)).map((d) => d.data().source)).toEqual(["clock"]);
    const views = page.getByRole("navigation", { name: "Pagine del personale" });
    await expect(views.getByRole("button", { name: "Persone" })).toHaveCount(0);
    await views.getByRole("button", { name: "Ore" }).click();
    await expect(page.getByRole("list", { name: "Ore per persona" }).getByRole("listitem")).toHaveCount(1);
    await expect(page.getByText("Costo del personale")).toHaveCount(0);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
  });

  test("chi amministra: turno in programma, ore aggiunte a mano, paga, e il costo nel resoconto", async ({ page }) => {
    test.setTimeout(60_000);
    const a = await person();
    await enter(page, TEST_ADMIN);
    await navTo(page, "Personale");
    const views = page.getByRole("navigation", { name: "Pagine del personale" });
    await views.getByRole("button", { name: "Persone" }).click();
    await page.getByRole("button", { name: new RegExp(`^${a.name}`) }).click();
    await sheet(page).getByLabel("Quanto costa all'ora (€)").fill("10");
    await sheet(page).getByRole("region", { name: "Paga" }).getByRole("button", { name: "Salva" }).click();
    await expect(sheet(page).getByText("Paga salvata.")).toBeVisible();
    await sheet(page).getByRole("button", { name: "Persone", exact: true }).click();

    await views.getByRole("button", { name: "Turni" }).click();
    await page.getByRole("button", { name: /^Aggiungi un turno/ }).first().click();
    await sheet(page).getByRole("group", { name: "Chi" }).getByRole("button", { name: a.name }).click();
    await sheet(page).getByRole("group", { name: "Turno" }).getByRole("button", { name: "Pranzo" }).click();
    await sheet(page).getByRole("button", { name: "Salva" }).click();
    const entry = page.getByRole("button", { name: new RegExp(`${a.name}.*11:00 – 16:00`) });
    await expect(entry).toBeVisible();
    await entry.click();
    await sheet(page).getByRole("button", { name: "Togli il turno" }).click();
    await expect(entry).toHaveCount(0);

    const db = await ownerDb();
    const day = workDay(new Date());
    await setDoc(doc(db, "shifts", `t-${a.uid}`), { ...buildShift({ uid: a.uid, name: a.name, day, from: "11:00", to: "13:00" }).shift, updatedAt: serverTimestamp(), updatedBy: { uid: (await getDocs(query(collection(db, "staff"), where("role", "==", "owner")))).docs[0].id } });
    await views.getByRole("button", { name: "Ore" }).click();
    const row = page.getByRole("list", { name: "Ore per persona" }).getByRole("button", { name: new RegExp(a.name) });
    await expect(row).toContainText("2 h");
    await expect(row).toContainText("€ 20,00");
    await row.click();
    await sheet(page).getByRole("listitem").getByRole("button").click();
    await sheet(page).getByLabel("Pausa (minuti)").fill("120");
    await expect(sheet(page).getByText("La pausa è più lunga del turno.")).toBeVisible();
    await sheet(page).getByLabel("Pausa (minuti)").fill("30");
    await sheet(page).getByRole("button", { name: "Salva · 1 h 30" }).click();
    await expect(sheet(page).getByRole("listitem")).toContainText("pausa 30 min");
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
  });

  test("permessi dal telefono: tolti e dati con un tocco, l'altra persona li vede cambiare subito", async ({ page, browser }) => {
    test.setTimeout(60_000);
    const a = await person();
    const other = await (await browser.newContext(PHONE)).newPage();
    await enter(other, a);
    const nav = other.getByRole("navigation", { name: "Sezioni" });
    await expect(nav.getByRole("button", { name: "Storico" })).toBeVisible();
    await expect(nav.getByRole("button", { name: "Statistiche" })).toHaveCount(0);
    await enter(page, TEST_ADMIN);
    await navTo(page, "Personale");
    await page.getByRole("button", { name: "Persone", exact: true }).click();
    await page.getByRole("button", { name: new RegExp(`^${a.name}`) }).click();
    await expect(sheet(page).getByRole("switch", { name: "Gestire accessi e permessi" })).toBeDisabled();
    await sheet(page).getByRole("switch", { name: "Vedere lo storico" }).click();
    await expect(nav.getByRole("button", { name: "Storico" })).toHaveCount(0);
    await sheet(page).getByRole("switch", { name: "Vedere le statistiche" }).click();
    await expect(nav.getByRole("button", { name: "Statistiche" })).toBeVisible();
    await sheet(page).getByRole("group", { name: "Permessi pronti" }).getByRole("button", { name: "Come il ruolo" }).click();
    await expect(nav.getByRole("button", { name: "Statistiche" })).toHaveCount(0);
    await other.context().close();
  });

  test("password: chi amministra obbliga a cambiarla, e si entra solo dopo averne scelta una nuova", async ({ page }) => {
    const a = await person();
    await updateDoc(doc(await adminDb(), "staff", a.uid), { mustChangePassword: true });
    await enter(page, a);
    await expect(page.getByText("Scegli una password nuova")).toBeVisible();
    await page.getByLabel("Password di adesso").fill("sbagliata");
    await page.getByLabel("Password nuova").fill("Nuova456!");
    await page.getByRole("button", { name: "Salva ed entra" }).click();
    await expect(page.getByText("La password di adesso non è giusta.")).toBeVisible();
    await page.getByLabel("Password di adesso").fill(a.password);
    await page.getByRole("button", { name: "Salva ed entra" }).click();
    await expect(page.getByRole("navigation", { name: "Sezioni" })).toBeVisible();
    await expect.poll(async () => (await getDoc(doc(await ownerDb(), "staff", a.uid))).data().mustChangePassword).toBe(false);
  });

  test("password dimenticata: chi amministra mostra un codice da inquadrare, e la persona sceglie la sua", async ({ page }) => {
    const a = await person();
    const calls = await fakeAccountService(page, { "password/collega": async () => ({ ok: true, url: new URL(`/?area=staff#reimposta=${await resetCode(a.email)}`, page.url()).href }) });
    await enter(page, TEST_OWNER);
    await navTo(page, "Personale");
    await page.getByRole("button", { name: "Persone", exact: true }).click();
    await page.getByRole("button", { name: new RegExp(`^${a.name}`) }).click();
    await page.evaluate(() => { globalThis.navigator.share = async (d) => { globalThis.shared = d.text; }; });
    await sheet(page).getByRole("button", { name: "L'ha dimenticata" }).click();
    await expect(sheet(page).getByRole("img", { name: "Codice da inquadrare" })).toBeVisible();
    expect(calls.find((c) => c.path === "password/collega").body.uid).toBe(a.uid);
    await sheet(page).getByRole("button", { name: "Mandalo" }).click();
    const link = (await page.evaluate(() => globalThis.shared)).split(": ")[1];
    const other = await (await page.context().browser().newContext(PHONE)).newPage();
    await other.goto(link);
    await other.getByLabel("Password nuova").fill("Nuova456!");
    await other.getByRole("button", { name: "Salva ed entra" }).click();
    await expect(other.getByRole("navigation", { name: "Sezioni" })).toBeVisible();
    await other.context().close();
  });
});
