import { getAuth } from "firebase/auth";
import { collection, deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp } from "firebase/firestore";
import { test, expect } from "./helpers/test.js";
import { TEST_WAITER } from "./test-env";
import { PHONE, navTo } from "./helpers/phone";
import { staffLogin } from "./helpers/staffLogin";
import { waiterDb } from "./helpers/emulatorApp.js";
import { seedReservation, findReservationByName, readReservation } from "./helpers/reservations";
import { cleanupDoneOn } from "./helpers/dataRetention";
import { deleteTestReservationByName } from "./firestore-cleanup";
import { aggregateOrders } from "../src/core/salesStats.js";
import { anonymousOrder, guestDates, orderExpired, RETENTION_DAYS, staffNameDates } from "../src/core/retention.js";
import { dateKey } from "../src/core/reservations.js";

// Dati dei clienti dopo 30 giorni (src/core/retention.js, src/dataRetention.js):
// la pulizia parte da sola aprendo l'area staff.
test.use(PHONE);

const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const unique = (prefix) => `${prefix}${Date.now()}x${Math.random().toString(36).slice(2, 7)}`;
const PERSONAL = /Rossi|noci|allergy|chat-1|cottura|compleanno/;

function closedOrder(waiterName, closedAt, extra = {}) {
  const line = { lineId: "l1", menuItemId: "m1", name: "Tagliata", price: "9,00", originalPrice: "18,00", priceNote: "Offerto per il compleanno di Rossi", quantity: 2, categoryId: "c1", categoryName: "Secondi", notes: "ben cottura", cost: "5,00", status: "sent", sentBy: { uid: "u1", name: "Marco Rossi" } };
  return {
    tableNumber: 41, tables: [41, 42], tableName: "Famiglia Rossi", notes: "Allergia alle noci", guestMarks: ["allergy"], conversationId: "chat-1", via: "assistente",
    covers: { adults: 2, children: 1 }, coperto: { adults: "2,00", children: "1,00" }, waiterUid: "u1", waiterName, status: "closed", menuId: "domenica",
    openedAt: Timestamp.fromMillis(closedAt.getTime() - 3_600_000), closedAt: Timestamp.fromDate(closedAt), expireAt: null, items: [line],
    receipt: { totalCents: 2300, items: [line] }, ...extra,
  };
}

async function openTables(page) {
  await page.goto("/cameriere");
  await staffLogin(page, TEST_WAITER);
  await expect(page.getByRole("button", { name: /nuovo tavolo/i })).toBeVisible({ timeout: 10_000 });
}

test("una comanda senza il cliente dà le stesse statistiche, e niente di personale", () => {
  const order = { id: "o1", ...closedOrder("Marco", daysAgo(40)) };
  const clean = anonymousOrder(order);
  expect(JSON.stringify(clean)).not.toMatch(PERSONAL);
  expect(aggregateOrders([clean])).toEqual(aggregateOrders([order]));
  expect(clean).toMatchObject({ tableNumber: 41, tables: [41, 42], waiterName: "Marco", receipt: { totalCents: 2300 } });
  expect(orderExpired(order, new Date())).toBe(true);
  expect(orderExpired(closedOrder("Marco", daysAgo(RETENTION_DAYS - 1)), new Date())).toBe(false);
  expect(orderExpired({ ...order, closedAt: null }, new Date())).toBe(false);
});

test("delle prenotazioni si rileggono solo i giorni scaduti dall'ultima pulizia", () => {
  const now = new Date(2026, 11, 30, 13);
  expect(guestDates(now, "2026-12-29")).toEqual({ from: "2026-11-22", before: "2026-11-30" });
  expect(guestDates(now, "2000-01-01").from < "2000-01-01").toBe(true); // la prima volta, tutte
});

test("dopo un anno comande e prenotazioni non dicono più chi del personale le ha fatte; prima sì", async ({ page }) => {
  const now = new Date(2026, 11, 30, 13);
  expect(staffNameDates(now, "2026-12-29")).toEqual({ from: new Date(2025, 11, 22), before: new Date(2025, 11, 30) });
  const db = await waiterDb();
  const marker = unique("Anno");
  const order = (key, days) => ({ ref: doc(db, "orders", `${marker}-${key}`), data: { ...closedOrder("Marco", daysAgo(days)), expireAt: null } });
  const [old, recent] = [order("vecchia", 400), order("recente", 300)];
  const by = { uid: "u1", name: "Marco" };
  await Promise.all([old, recent].map(({ ref, data }) => setDoc(ref, data)));
  await seedReservation(marker, { date: dateKey(daysAgo(400)), status: "started", createdBy: by, confirmedBy: by });
  const { id } = await findReservationByName(marker);
  await cleanupDoneOn("2000-01-01");
  try {
    await openTables(page);
    await expect.poll(async () => (await getDoc(old.ref)).data()).toMatchObject({ waiterName: "", waiterUid: null, tableNumber: 41, receipt: { totalCents: 2300 } });
    await expect.poll(() => readReservation(id)).toMatchObject({ createdBy: null, confirmedBy: null, name: "" });
    expect((await getDoc(recent.ref)).data().waiterName).toBe("Marco");
  } finally {
    await Promise.all([old.ref, recent.ref, doc(db, "reservations", id)].map((ref) => deleteDoc(ref).catch(() => {})));
  }
});

test("la pulizia la fa un dispositivo solo al giorno: gli altri non rileggono niente", async ({ page }) => {
  const db = await waiterDb();
  const id = unique("Fatta");
  await setDoc(doc(db, "orders", id), closedOrder(id, daysAgo(40)));
  await cleanupDoneOn(dateKey());
  try {
    await openTables(page);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("mdp-daily-cleanup"))).toBe(dateKey());
    await navTo(page, "Storico");
    await expect(page.getByText(/Le comande restano qui 30 giorni/).or(page.getByRole("button", { name: /carica altre/i }))).toBeVisible();
    await navTo(page, "Prenotazioni");
    expect((await getDoc(doc(db, "orders", id))).data().tableName).toBe("Famiglia Rossi");
  } finally { await deleteDoc(doc(db, "orders", id)); }
});

test("dopo 30 giorni comande, prenotazioni e piantina perdono i dati del cliente; le recenti no, e lo Storico mostra solo quelle", async ({ page }) => {
  const db = await waiterDb();
  const marker = unique("Scad");
  const ids = { legacy: `${marker}-a`, expiring: `${marker}-b`, recent: `${marker}-c`, open: `${marker}-d` };
  const ref = (id) => doc(db, "orders", id);
  const read = async (id) => (await getDoc(ref(id))).data();
  await setDoc(ref(ids.legacy), closedOrder(`${marker}vecchia`, daysAgo(45))); // chiusa prima che la scadenza esistesse
  await setDoc(ref(ids.expiring), closedOrder(`${marker}scaduta`, daysAgo(33), { expireAt: Timestamp.fromDate(daysAgo(3)) }));
  await setDoc(ref(ids.recent), closedOrder(`${marker}recente`, daysAgo(2), { expireAt: Timestamp.fromDate(daysAgo(-28)) }));
  await setDoc(ref(ids.open), closedOrder(`${marker}aperta`, new Date(), { status: "open", closedAt: null, tableNumber: 941, tables: [941] }));
  const [oldDay, recentDay] = [dateKey(daysAgo(35)), dateKey(daysAgo(5))].map((day) => doc(collection(db, "floorDays"), day));
  const { uid } = getAuth(db.app).currentUser;
  const seats = { tables: { 41: { x: 1, y: 1, places: [{ x: 1, y: 1, mark: "allergy" }] } }, updatedAt: serverTimestamp(), updatedBy: { uid } };
  for (const day of [oldDay, recentDay]) await setDoc(day, seats);
  await cleanupDoneOn("2000-01-01"); // mai fatta
  await seedReservation(marker, { date: dateKey(daysAgo(31)), status: "started", adults: 5, phone: "3331234567", notes: "Allergia alle noci" });
  try {
    await openTables(page);
    for (const id of [ids.legacy, ids.expiring]) {
      await expect.poll(async () => (await read(id)).tableName, { timeout: 15_000 }).toBe("");
      const order = await read(id);
      expect(JSON.stringify(order)).not.toMatch(PERSONAL);
      expect(order).toMatchObject({ status: "closed", covers: { adults: 2, children: 1 }, items: [{ name: "Tagliata", price: "9,00", quantity: 2 }] });
      expect("expireAt" in order).toBe(false); // la prossima pulizia non la rilegge
    }
    for (const id of [ids.recent, ids.open]) expect(await read(id)).toMatchObject({ tableName: "Famiglia Rossi", notes: "Allergia alle noci", guestMarks: ["allergy"] });
    await expect.poll(async () => (await getDoc(oldDay)).exists()).toBe(false);
    expect((await getDoc(recentDay)).exists()).toBe(true);
    await expect.poll(() => findReservationByName(marker)).toBeNull();
    expect((await getDoc(doc(db, "printRuns", "pulizia-dati"))).data().day).toBe(dateKey()); // gli altri dispositivi oggi non la rifanno

    await navTo(page, "Storico");
    const list = page.getByRole("region", { name: "Comande chiuse" });
    const more = page.getByRole("button", { name: /carica altre/i });
    await expect(list.getByRole("button", { name: new RegExp(`${marker}recente`) })).toBeVisible();
    while (await more.isVisible()) { await more.click(); await expect(page.getByRole("button", { name: "Caricamento…" })).toHaveCount(0); }
    await expect(list).toContainText("Le comande restano qui 30 giorni");
    await expect(list.getByRole("button", { name: new RegExp(`${marker}(vecchia|scaduta)`) })).toHaveCount(0);
  } finally {
    await Promise.all([...Object.values(ids).map(ref), oldDay, recentDay].map((r) => deleteDoc(r)));
    await deleteTestReservationByName(marker);
  }
});
