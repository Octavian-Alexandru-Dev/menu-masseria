import { test, expect } from "./helpers/test.js";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp, writeBatch } from "firebase/firestore";
import { TEST_ADMIN, TEST_WAITER } from "./test-env";
import { dbAs } from "./helpers/emulatorApp.js";
import { createNewStaff, markWelcomedRemotely, removeNewStaff, writeAcceptances } from "./helpers/newStaff.js";
import { listRemotely, removeRemotely, writeRemotely } from "./helpers/appHealth";
import { staffLogin } from "./helpers/staffLogin";
import { PHONE, navTo } from "./helpers/phone";
import { installDesktopBridgeMock } from "./helpers/desktopBridge";
import { pickSettingInTill } from "./helpers/openSetting";
import { arrivalStep, atWorkplace, canUndo, nextSeen, nextUse } from "../src/core/arrival.js";
import { atTime, workDay } from "../src/core/shifts.js";

// Entrata automatica dalla rete del locale (docs/personale.md). Nell'emulatore
// la rete è finta: "locale", o quella scritta in localStorage "mdp.network".
const DAY = "2026-11-27";
const at = (time) => atTime(DAY, time);
const ago = (minutes) => new Date(Date.now() - minutes * 60_000);

test.describe("Regole", () => {
  const plan = (uid, from, to) => ({ uid, day: DAY, from, to });
  const base = { uid: "a", here: true, choice: "yes", clock: null, shifts: [], rota: [plan("a", "18:00", "23:00")], skipped: null, lastSeen: null, stayed: null, now: at("17:40") };
  const kind = (more) => arrivalStep({ ...base, ...more })?.kind ?? null;

  test("arriva per il suo turno: entra da solo; negli altri casi si chiede, o non si fa niente", () => {
    expect(kind({})).toBe("enter");
    expect(kind({ now: at("20:00") })).toBe("enter"); // in ritardo
    expect(kind({ now: at("15:00") })).toBe("suggest"); // troppo presto
    expect(kind({ rota: [plan("b", "18:00", "23:00")] })).toBe("suggest"); // oggi lavorano altri
    expect(kind({ rota: [] })).toBe("enter"); // qui i turni non si scrivono
    expect(kind({ here: false })).toBeNull();
    expect(kind({ here: null })).toBeNull();
    expect(kind({ choice: null })).toBe("ask");
    expect(kind({ choice: "no" })).toBeNull();
    expect(kind({ skipped: DAY })).toBeNull();
  });

  test("ha appena finito: non lo fa rientrare; a cena sì", () => {
    const rota = [plan("a", "11:00", "15:00"), plan("a", "18:00", "23:00")];
    const lunch = [{ start: at("11:00"), end: at("14:50") }];
    expect(kind({ rota, shifts: lunch, now: at("14:55") })).toBeNull();
    expect(kind({ rota, shifts: lunch, now: at("17:50") })).toBe("enter");
    expect(kind({ shifts: [{ start: at("18:00"), end: at("22:40") }], now: at("22:45") })).toBeNull();
  });

  test("è andato via senza uscire: si propone l'ora in cui era ancora al locale, mai durante il turno", () => {
    const clock = { shift: "s1", start: at("18:00") };
    const step = (more) => arrivalStep({ ...base, clock, here: false, lastSeen: at("23:05"), now: at("23:50"), ...more });
    expect(step({})).toEqual({ kind: "leave", at: at("23:05") });
    expect(step({ now: at("23:20") })).toBeNull(); // da troppo poco
    expect(step({ lastSeen: at("20:00"), now: at("21:00") })).toBeNull(); // Wi-Fi perso durante il turno
    expect(step({ stayed: "s1" })).toBeNull();
    expect(step({ lastSeen: at("17:00") })).toBeNull(); // mai visto al locale dopo l'entrata
    // Il giorno dopo, di nuovo al locale: l'ora di ieri non si perde.
    const next = new Date(Number(at("23:05")) + 18 * 3_600_000);
    expect(nextSeen({ here: true, clock, lastSeen: at("23:05"), now: next })).toEqual(at("23:05"));
    expect(step({ here: true, now: next })).toEqual({ kind: "leave", at: at("23:05") });
    expect(nextSeen({ here: true, clock, lastSeen: at("20:00"), now: at("20:05") })).toEqual(at("20:05"));
  });

  test("senza Wi-Fi: propone l'ora da cui si usa l'app, solo nel proprio turno; e poi l'uscita", () => {
    const used = { first: Number(at("17:42")), last: Number(at("18:20")) };
    const out = { here: null, used, now: at("18:20") };
    const step = (more) => arrivalStep({ ...base, ...out, ...more });
    expect(step({})).toEqual({ kind: "guess", at: at("17:42") });
    expect(step({ choice: null, here: false })?.kind).toBe("guess"); // chi non è mai sul Wi-Fi
    expect(step({ rota: [] })?.kind).toBe("guess");
    expect(step({ rota: [plan("b", "18:00", "23:00")] })).toBeNull(); // oggi lavorano altri
    expect(step({ used: { ...used, last: Number(at("17:45")) } })).toBeNull(); // l'ha solo aperta
    expect(step({ used: { first: Number(at("12:00")), last: Number(at("12:30")) }, now: at("12:30") })).toBeNull(); // a casa, a pranzo
    expect(step({ skipped: DAY })).toBeNull();
    expect(step({ choice: "no" })).toBeNull();
    expect(step({ shifts: [{ start: at("17:42"), end: at("18:10") }] })).toBeNull(); // quel pezzo è già segnato

    const clock = { shift: "s1", start: at("17:42"), source: "phone" };
    const late = { first: Number(at("17:42")), last: Number(at("23:10")) };
    const next = new Date(Number(at("23:10")) + 9 * 3_600_000);
    expect(step({ clock, used: late, now: next })).toEqual({ kind: "leave", at: at("23:10") });
    expect(step({ clock, used: { ...late, last: Number(at("19:00")) }, now: at("21:00") })).toBeNull(); // in turno, telefono in tasca

    expect(nextUse({ used: null, clock: null, now: at("12:00") })).toEqual({ first: Number(at("12:00")), last: Number(at("12:00")) });
    expect(nextUse({ used, clock: null, now: at("19:00") })).toEqual({ ...used, last: Number(at("19:00")) });
    expect(nextUse({ used, clock: null, now: at("22:00") }).first).toBe(Number(at("22:00"))); // un altro pezzo di giornata
    expect(nextUse({ used: late, clock, now: next })).toEqual(late); // l'ultima volta non si perde
  });

  test("la rete: uguale, diversa, vecchia o di un altro tipo", () => {
    const now = at("18:00");
    const network = { v4: "x", at: at("12:00") };
    expect(atWorkplace(network, { kind: "v4", code: "x" }, now)).toBe(true);
    expect(atWorkplace(network, { kind: "v4", code: "y" }, now)).toBe(false);
    expect(atWorkplace(network, { kind: "v6", code: "x" }, now)).toBeNull();
    expect(atWorkplace(network, null, now)).toBeNull();
    expect(atWorkplace({ v4: "x", at: new Date(Number(now) - 3 * 86_400_000) }, { kind: "v4", code: "x" }, now)).toBeNull();
    expect(canUndo({ source: "wifi", start: at("17:55") }, now)).toBe(true);
    expect(canUndo({ start: at("17:55") }, now)).toBe(false);
    expect(canUndo({ source: "wifi", start: at("17:40") }, now)).toBe(false);
  });
});

test.describe("Con le persone", () => {
  test.use(PHONE);
  let account;
  const card = (page) => page.getByRole("region", { name: "Entrata automatica" });
  const clockOf = async () => (await listRemotely("shiftClocks")).find((c) => c.id === account.uid);
  const shiftOf = async () => (await listRemotely("shifts")).find((s) => s.fields.uid.stringValue === account.uid);
  const otherPlanned = () => writeRemotely("rota/arrivo-altri", { uid: "altro", name: "Altro", day: workDay(new Date()), from: "18:00", to: "23:00" });

  test.beforeEach(async () => {
    account = await createNewStaff({ name: "Arrivo Prova" });
    await writeAcceptances(account.uid);
    await markWelcomedRemotely(account.uid);
    await writeRemotely("config/workplace", { enabled: true });
    await writeRemotely("config/workplaceNetwork", { v4: "locale", at: new Date() });
  });
  test.afterEach(async () => {
    const shift = await shiftOf();
    await Promise.all(["config/workplace", "config/workplaceNetwork", "rota/arrivo-altri", `shiftClocks/${account.uid}`, ...(shift ? [`shifts/${shift.id}`] : [])].map(removeRemotely));
    await removeNewStaff(account);
  });
  const enter = async (page, memory = null, network = "locale") => {
    await page.addInitScript(([uid, m, n]) => {
      localStorage.setItem("mdp.network", n);
      if (m && !localStorage.getItem(`mdp.arrival.${uid}`)) localStorage.setItem(`mdp.arrival.${uid}`, JSON.stringify(m));
    }, [account.uid, memory, network]);
    await page.goto("/?area=staff");
    await staffLogin(page, account);
    await expect(page.getByRole("navigation", { name: "Sezioni" })).toBeVisible();
  };

  test("la prima volta chiede; poi l'entrata si segna da sola e si può annullare subito", async ({ page }) => {
    await enter(page);
    await expect(card(page)).toContainText("Sei arrivato al locale");
    expect(await clockOf()).toBeUndefined(); // prima della scelta non segna niente
    for (const b of await card(page).getByRole("button").all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(48);
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth)).toBe(true);
    await card(page).getByRole("button", { name: "Sì, fai tu" }).click();
    await expect(card(page)).toContainText("Buon lavoro, Arrivo Prova! Entrata segnata");
    expect((await clockOf()).fields.source.stringValue).toBe("wifi");
    await card(page).getByRole("button", { name: "Annulla" }).click();
    await expect(card(page)).toContainText("entrata tolta");
    await expect.poll(clockOf).toBeUndefined();
    await page.reload(); // per oggi non ci riprova
    await navTo(page, "Personale");
    await expect(page.getByRole("button", { name: "Entro al lavoro" })).toBeVisible();
    await expect(page.getByRole("switch", { name: "Segna l'entrata da sola" })).toBeChecked();
    expect(await clockOf()).toBeUndefined();
  });

  test("chi dice di no non viene più disturbato, e può cambiare idea da Personale", async ({ page }) => {
    await enter(page);
    await card(page).getByRole("button", { name: "No, grazie" }).click();
    await expect(card(page)).toHaveCount(0);
    await page.reload();
    await navTo(page, "Personale");
    const choice = page.getByRole("switch", { name: "Segna l'entrata da sola" });
    await expect(choice).not.toBeChecked();
    await expect(card(page)).toHaveCount(0);
    await choice.click();
    await expect(page.getByRole("button", { name: "Esco dal lavoro" })).toBeVisible(); // entrato da solo
    await page.getByRole("button", { name: "Non sto lavorando: togli l'entrata" }).click();
    await expect(page.getByRole("button", { name: "Entro al lavoro" })).toBeVisible();
  });

  test("senza un turno previsto chiede con un tocco; fuori dal locale non dice niente", async ({ page }) => {
    await otherPlanned();
    await enter(page, { choice: "yes" });
    await expect(card(page)).toContainText("Inizi a lavorare?");
    expect(await clockOf()).toBeUndefined();
    await card(page).getByRole("button", { name: "Entro", exact: true }).click();
    await expect(card(page)).toContainText("Entrata segnata");
    await expect.poll(clockOf).toBeTruthy();
  });

  test("senza Wi-Fi propone l'ora e segna solo dopo il sì; nel database resta che l'ha proposta il telefono", async ({ page }) => {
    const first = Date.now() - 40 * 60_000;
    // Dopo le 5 comincia un altro giorno di lavoro: a cavallo la proposta non c'è, ed è giusto.
    test.skip(workDay(new Date(first)) !== workDay(new Date()), "a cavallo del giorno di lavoro");
    await enter(page, { used: { first, last: Date.now() } }, "casa");
    const from = new Date(first).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    await expect(card(page)).toContainText("Hai già cominciato a lavorare?");
    expect(await clockOf()).toBeUndefined();
    await card(page).getByRole("button", { name: `Sì, dalle ${from}` }).click();
    await expect(card(page)).toContainText(`Entrata segnata alle ${from}`);
    const { fields } = await clockOf();
    expect(fields.source.stringValue).toBe("phone");
    expect(Math.abs(new Date(fields.start.timestampValue) - first)).toBeLessThan(1000);
  });

  test("fuori dalla rete del locale non segna niente", async ({ page }) => {
    await enter(page, { choice: "yes" }, "casa");
    await navTo(page, "Personale");
    await expect(page.getByRole("button", { name: "Entro al lavoro" })).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    expect(await clockOf()).toBeUndefined();
  });

  test("andato via senza uscire: con un tocco esce all'ora in cui era ancora al locale", async ({ page }) => {
    const [start, left] = [ago(180), ago(40)];
    await writeRemotely(`shiftClocks/${account.uid}`, { uid: account.uid, name: account.name, start, shift: `arrivo-${account.uid}`, source: "wifi" });
    await enter(page, { choice: "yes", lastSeen: Number(left) }, "casa");
    await expect(card(page)).toContainText("Hai finito di lavorare?");
    await card(page).getByRole("button", { name: /^Esco alle/ }).click();
    await expect(card(page)).toContainText("Uscita segnata");
    const { fields } = await shiftOf();
    expect(Date.parse(fields.end.timestampValue)).toBe(Number(left));
    expect(fields.source.stringValue).toBe("wifi");
    expect(await clockOf()).toBeUndefined();
  });

  test("nel database: accende solo chi amministra; la propria entrata a mano non si toglie, quella da sola solo subito", async () => {
    const db = await dbAs(account);
    const denied = (promise) => expect(promise).rejects.toMatchObject({ code: "permission-denied" });
    await denied(setDoc(doc(db, "config", "workplace"), { enabled: false }));
    await denied(setDoc(doc(db, "config", "workplaceNetwork"), { v4: "x", at: Timestamp.fromMillis(0) }));
    await denied(setDoc(doc(db, "config", "workplaceNetwork"), { v4: "x", at: serverTimestamp(), altro: 1 }));
    const clock = doc(db, "shiftClocks", account.uid);
    const start = { uid: account.uid, name: "x", start: serverTimestamp(), shift: `arrivo-${account.uid}` };
    await denied(setDoc(clock, { ...start, source: "manual" }));
    await setDoc(clock, start);
    await denied(deleteDoc(clock));
    await writeRemotely(`shiftClocks/${account.uid}`, { ...start, start: ago(11), source: "wifi" });
    await denied(deleteDoc(clock));
    // Uscita: mai nel futuro, e con l'origine vera.
    const since = (await getDoc(clock)).data().start;
    const day = workDay(since.toDate());
    const leave = (more) => {
      const batch = writeBatch(db);
      batch.set(doc(db, "shifts", start.shift), { uid: account.uid, name: "x", day, month: day.slice(0, 7), start: since, end: serverTimestamp(), breakMinutes: 0, note: "", source: "wifi", updatedAt: serverTimestamp(), updatedBy: { uid: account.uid }, ...more });
      batch.delete(clock);
      return batch.commit();
    };
    await denied(leave({ end: Timestamp.fromMillis(Date.now() + 3_600_000) }));
    await denied(leave({ source: "clock" }));
    await leave({ end: Timestamp.fromDate(ago(5)) });
  });
});

test("si accende da Impostazioni, e la cassa riconosce da sola la rete", async ({ page, browser }) => {
  try {
    await page.goto("/?area=staff");
    await staffLogin(page, TEST_ADMIN);
    await navTo(page, "Menù");
    await page.getByRole("button", { name: "Impostazioni" }).click();
    await pickSettingInTill(page, "Entrata automatica");
    const panel = page.getByRole("region", { name: "Entrata automatica" });
    await panel.getByRole("switch", { name: "Segna l'entrata da sola" }).click();
    await expect(panel.getByText("Rete da riconoscere")).toBeVisible();

    const till = await browser.newPage();
    await installDesktopBridgeMock(till);
    const errors = [];
    till.on("console", (m) => { if (m.text().includes("[entrata automatica]")) errors.push(m.text()); });
    await till.goto("/?area=staff");
    await staffLogin(till, TEST_WAITER);
    await expect(panel.getByText("Rete riconosciuta")).toBeVisible();
    await expect(till.getByRole("region", { name: "Entrata automatica" })).toHaveCount(0); // l'account della cassa non è una persona
    expect(errors).toEqual([]); // niente letture prima di essere entrati: rifiutate, non ripartono
    await till.close();
  } finally {
    await removeRemotely("config/workplace");
    await removeRemotely("config/workplaceNetwork");
  }
});
