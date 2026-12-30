// Il palco: gli stessi tavoli e le stesse prenotazioni prima di ogni video, e
// due persone inventate. Tutto sull'emulatore, che si butta a fine registrazione.
import fs from "node:fs";
import path from "node:path";
import { collection, deleteDoc, doc, getDocs, query, setDoc, Timestamp, updateDoc, where } from "firebase/firestore";
import { adminDb } from "../../tests/helpers/emulatorApp.js";
import { FIRESTORE_URL } from "../../tests/helpers/emulatorPorts.js";
import { createNewStaff, markWelcomedRemotely, writeAcceptances } from "../../tests/helpers/newStaff.js";
import { installRoom } from "../../tests/helpers/roomPlan.js";
import { buildOpenOrder } from "../../src/core/openOrder.js";
import { buildReservation } from "../../src/core/reservations.js";
import { serviceNow } from "../../src/core/service.js";
import { ADMIN, TABLES, WAITER } from "./scripts.js";

const PEOPLE = { [WAITER]: { name: "Giulia", role: "waiter" }, [ADMIN]: { name: "Marco", role: "admin" } };
const people = {};

// Menù (menu.json) e sala (room.json) sono quelli veri del locale: chi impara
// ritrova quello che userà davvero. Persone, prenotazioni e comande invece sono
// inventate: nei video non ci sono mai nomi o dati di clienti e colleghi.
const read = (file) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), "utf8"));
const MENU = read("../../menu.json");
const ROOM = read("room.json");

// Scrive un nome come amministratore dell'emulatore (le regole non lo permetterebbero).
async function rename(ref, field, value) {
  const res = await globalThis.fetch(`${FIRESTORE_URL}/v1/projects/demo-masseria-test/databases/(default)/documents/${ref}?updateMask.fieldPaths=${field}`, {
    method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: { [field]: { stringValue: value } } }),
  });
  if (!res.ok) throw new Error(`${ref}: ${res.status}`);
}

let clock = 0; // ms di differenza con l'ora vera, per rifare un pezzo di una vecchia ripresa
const minutesAgo = (m) => Timestamp.fromMillis(Date.now() + clock - m * 60_000);
const dishes = MENU.categories.flatMap((c) => c.items.map((item) => ({ item, category: c })));
function line([name, quantity], i, sentAgo) {
  const { item, category } = dishes.find((d) => d.item.name.startsWith(name));
  return { lineId: `l${i}`, menuItemId: item.id, name: item.name, price: item.price, quantity, categoryId: category.id, categoryName: category.name, notes: "", cost: null, status: "sent", sentAt: minutesAgo(sentAgo), outAt: null };
}
const ORDERS = [
  { id: "demo-t1", tables: [TABLES.occupied], adults: 2, opened: 40, items: [["Antipasto completo", 1], ["Tagliata", 2], ["Acqua Minerale", 1]] },
  { id: "demo-t2", tables: [TABLES.alsoOccupied], adults: 4, opened: 15, items: [["Grigliata mista", 4], ["Patate al forno", 2], ["Acqua Minerale", 2]] },
];
const BOOKINGS = [
  { id: "demo-r1", time: { lunch: "13:00", dinner: "20:00" }, name: "Famiglia Bianchi", adults: 5, children: 0, tables: [TABLES.booked] },
  { id: "demo-r2", time: { lunch: "13:30", dinner: "20:30" }, name: "Marco Esposito", adults: 2, children: 0, tables: [] },
];

export async function person(as) {
  if (!people[as]) {
    people[as] = await createNewStaff(PEOPLE[as]);
    await writeAcceptances(people[as].uid);
    await markWelcomedRemotely(people[as].uid);
  }
  return people[as];
}

export async function setStage(shift = 0) {
  clock = shift;
  const db = await adminDb();
  const { uid, name } = { ...(await person(WAITER)), name: PEOPLE[WAITER].name };
  await setDoc(doc(db, "menu", "data"), MENU);
  // Nomi degli account di test, e persone di registrazioni precedenti: negli elenchi del video non devono comparire.
  const names = { "owner@test.local": "Anna", "admin@test.local": "Paolo", "waiter@test.local": "Luca" };
  const current = Object.values(people).map((p) => p.uid);
  for (const d of (await getDocs(collection(db, "staff"))).docs) {
    const known = names[d.data().email];
    if (known) await rename(`staff/${d.id}`, "name", known);
    else if (!current.includes(d.id)) await deleteDoc(d.ref).catch(() => {});
  }
  const closed = await getDocs(query(collection(db, "orders"), where("status", "in", ["closed", "auto_closed"])));
  await Promise.all(closed.docs.map((d) => rename(`orders/${d.id}`, "waiterName", "Luca")));
  // Le comande chiuse di prova sono di «oggi» e «ieri» veri: si spostano al giorno del video, o lo Storico mostra un domani.
  const moved = (t) => Timestamp.fromMillis(t.toMillis() + clock);
  if (clock) await Promise.all(closed.docs.map((d) => updateDoc(d.ref, { openedAt: moved(d.data().openedAt), closedAt: moved(d.data().closedAt) })));
  const open = await getDocs(query(collection(db, "orders"), where("status", "==", "open")));
  for (const kind of ["reservations", "staffNotes", "printJobs"]) await Promise.all((await getDocs(collection(db, kind))).docs.map((d) => deleteDoc(d.ref)));
  await Promise.all(open.docs.map((d) => deleteDoc(d.ref)));
  await installRoom(ROOM);

  const { day, service } = serviceNow(new Date(Date.now() + clock));
  await Promise.all(ORDERS.map((o) => setDoc(doc(db, "orders", o.id), buildOpenOrder({
    tables: o.tables, adults: o.adults, waiterUid: uid, waiterName: name, items: o.items.map((x, i) => line(x, i, o.opened - 5)),
  }, minutesAgo(o.opened)))));
  await Promise.all(BOOKINGS.map((b) => setDoc(doc(db, "reservations", b.id), buildReservation({
    date: day, time: b.time[service], name: b.name, covers: { adults: b.adults, children: b.children }, tables: b.tables, createdByUid: uid, createdByName: name,
  }, minutesAgo(120)))));
}
