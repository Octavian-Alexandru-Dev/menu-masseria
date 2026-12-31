// Una sala di prova (inventata) e la sua scrittura su Firestore, come farebbero
// Impostazioni > Sala e tavoli e «Sistema». In pianta: 201-202-203 accostati a
// destra, 204 e 205 separati a sinistra, 206 piccolo.
import { addDoc, collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { adminDb, waiterDb } from "./emulatorApp.js";
import { serializePlan } from "../../src/core/floorPlan.js";
import { serviceNow } from "../../src/core/service.js";
import { buildOpenOrder } from "../../src/core/openOrder.js";

export const ROOM = {
  width: 1000, height: 1000,
  zones: [{ name: "Fila finestre", to: 400 }, { name: "Fila centro", to: 700 }, { name: "Fila cucina", to: 1000 }],
  tables: [
    { number: 201, x: 800, y: 200, w: 100, h: 200, seats: 6, max: 7, sides: "bb" },
    { number: 202, x: 800, y: 400, w: 100, h: 200, seats: 6, max: 7, sides: "bc" },
    { number: 203, x: 800, y: 600, w: 100, h: 200, seats: 6, max: 7, sides: "bb" },
    { number: 204, x: 60, y: 100, w: 200, h: 100, seats: 6, max: 7, sides: "bb" },
    { number: 205, x: 60, y: 400, w: 200, h: 100, seats: 6, max: 7, sides: "bc" },
    { number: 206, x: 500, y: 200, w: 100, h: 100, seats: 2, max: 2, sides: "cc" },
  ],
  furniture: [
    { id: "bancone", kind: "counter", name: "Bancone", x: 0, y: 860, w: 300, h: 140 },
    { id: "albero", kind: "tree", name: "Albero", x: 500, y: 600, w: 140, h: 140 },
  ],
};

export const today = () => serviceNow().day;
const planRef = async () => doc(await adminDb(), "config", "floorPlan");
const dayRef = async () => doc(await waiterDb(), "floorDays", today());

// Il documento del giorno c'è già, senza tavoli mossi. Se non c'è, l'emulatore
// (non il server vero) a volte dice «sei aggiornato alle 10:00:02» prima di
// mandare il documento creato alle 10:00:01: per l'SDK è vecchio, lo scarta, e i
// tavoli appena mossi tornano indietro. Succede con due scritture insieme (tavolo
// e comanda: «Cambia numero», unire). Il primo spostamento del giorno, che il
// documento lo crea, si prova con firstOfDay.
export async function installRoom(plan = ROOM, { firstOfDay = false } = {}) {
  if (firstOfDay) await deleteDoc(await dayRef());
  else {
    const day = await dayRef();
    await setDoc(day, { tables: {}, updatedAt: serverTimestamp(), updatedBy: { uid: getAuth(day.firestore.app).currentUser.uid } });
  }
  await setDoc(await planRef(), serializePlan(plan));
}
export async function removeRoom() {
  await deleteDoc(await dayRef());
  await deleteDoc(await planRef());
}
export const savedRoom = async () => (await getDoc(await planRef())).data() || null;
/** Il giorno salvato, o null se nessun tavolo è stato mosso. */
export const savedDay = async () => { const day = (await getDoc(await dayRef())).data(); return Object.keys(day?.tables || {}).length > 0 ? day : null; };

/** Una comanda aperta, come quella di openOrder. */
export async function seedOrder(name, { tables, adults = 2, items = [] }) {
  const db = await waiterDb();
  const ref = await addDoc(collection(db, "orders"), buildOpenOrder({ tables, tableName: name, adults, children: 0, notes: "", waiterUid: "test", waiterName: "Prova", items }, serverTimestamp()));
  return ref.id;
}
export async function ordersByName(name) {
  const db = await waiterDb();
  const snap = await getDocs(query(collection(db, "orders"), where("tableName", "==", name)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function deleteOrdersByName(name) {
  const db = await waiterDb();
  await Promise.all((await ordersByName(name)).map((o) => deleteDoc(doc(db, "orders", o.id))));
}

/** Le comande aperte senza nome (aperte dalla piantina con un tocco) si cercano per tavolo. */
export async function openOrders() {
  const snap = await getDocs(query(collection(await waiterDb(), "orders"), where("status", "==", "open")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export const deleteOrder = async (id) => deleteDoc(doc(await waiterDb(), "orders", id));

/** Cambia dei campi del menù; restituisce la funzione che li rimette com'erano. */
export async function setMenuFields(fields) {
  const ref = doc(await adminDb(), "menu", "data");
  const read = async () => (await getDoc(ref)).data();
  const before = await read();
  await updateDoc(ref, fields);
  const restore = () => updateDoc(ref, Object.fromEntries(Object.keys(fields).map((k) => [k, before[k] ?? deleteField()])));
  restore.read = read;
  return restore;
}
/** Le panche mosse quel giorno: { [id]: panca }. */
export const savedBenches = async () => (await getDoc(await dayRef())).data()?.benches || {};
/** La stessa sala con tavoli dove, stringendosi, si sta in otto: il 201 e il 202 sono già accostati. */
export const TIGHT_ROOM = { ...ROOM, tables: ROOM.tables.map((t) => (t.seats === 6 ? { ...t, max: 8 } : t)) };
/** La stessa sala con tre panche: una al 204 (sopra), una staccata, una da parte; e poche sedie. */
export const BENCH_ROOM = {
  ...ROOM, chairs: 4,
  benches: [
    { id: "p1", table: 204, x: 10, y: -42, w: 180, h: 36, across: true },
    { id: "p2", table: null, x: 340, y: 500, w: 36, h: 180 },
    { id: "p3", table: null, x: 0, y: 0, w: 180, h: 36, aside: true },
  ],
};
