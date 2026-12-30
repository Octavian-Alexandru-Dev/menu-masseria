// Prenotazioni scritte e lette direttamente su Firestore (emulatore), senza
// passare dall'interfaccia. La pulizia è deleteTestReservationByName
// (tests/firestore-cleanup.js).
import { collection, addDoc, doc, getDoc, getDocs, query, where, serverTimestamp } from "firebase/firestore";
import { waiterDb } from "./emulatorApp.js";
import { tableFields } from "../../src/core/tables.js";

// Data locale "YYYY-MM-DD" di oggi, come dateKey() in src/reservationsData.js.
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Una prenotazione di oggi. `status: "pending"` ("da confermare") è come
// quelle salvate prima che le prenotazioni nascessero già confermate:
// l'interfaccia non può più crearle, ma nel progetto reale ne restano, e
// devono comparire come tutte le altre.
export async function seedReservation(name, { time = "21:00", adults = 2, children = 0, status = "confirmed", tableNumber = null, tables = null, notes = "", phone = "", date = todayKey(), tablesAuto = false, guestMarks = null } = {}) {
  const db = await waiterDb();
  await addDoc(collection(db, "reservations"), {
    date, time, name, phone, notes, ...(tables ? tableFields(tables) : { tableNumber }), // solo il numero: come i documenti di prima dei tavoli uniti
    ...(tablesAuto ? { tablesAuto: true, tablesWhy: "" } : {}), // messa dall'app
    covers: { adults, children }, ...(guestMarks ? { guestMarks } : {}),
    status,
    createdBy: { uid: "test", name: "Prova" }, createdAt: serverTimestamp(),
    confirmedBy: null, confirmedAt: null, rejectedBy: null, rejectedAt: null,
    cancelledBy: null, cancelledAt: null, noShowAt: null,
    orderId: null, startedAt: null, expireAt: null,
  });
}

export function seedLegacyPendingReservation(name, options = {}) {
  return seedReservation(name, { ...options, status: "pending" });
}

// La prenotazione con quel nome sul server ({ id, ...dati }), o null.
export async function findReservationByName(name) {
  const db = await waiterDb();
  const snap = await getDocs(query(collection(db, "reservations"), where("name", "==", name)));
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
}

export const readReservation = async (id) => (await getDoc(doc(await waiterDb(), "reservations", id))).data();
