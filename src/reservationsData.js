// Firestore helpers for table reservations (waiter/admin area).
// See docs/prenotazioni.md for the full data model.
//
// File loaded ONLY by the staff area (TillReservations.jsx, the Sala
// screens — all lazy-loaded), never by the public site.
import {
  collection, doc, addDoc, updateDoc, deleteDoc, getDocs, onSnapshot, query, where,
  orderBy, runTransaction, serverTimestamp, Timestamp,
} from "firebase/firestore";
import { db } from "./firebase-db";
import { auth } from "./firebase-auth";
import { ORDERS_COLLECTION } from "./orders";
import { buildOpenOrder } from "./core/openOrder.js";
import { tableFields, tablesOf } from "./core/tables.js";
import { readChanges, SeatingError } from "./seatingData";
import { buildReservation, contactExpired, dateKey, FORGOTTEN_CONTACT, isBooked } from "./core/reservations.js";
import { changesOf } from "./core/tablePlanner.js";

// Logica pura (date, coperti, stato, forma del documento): in
// core/reservations.js, condivisa con il bot.
export { dateKey, coversLabel, isBooked, buildReservation } from "./core/reservations.js";

export const RESERVATIONS_COLLECTION = "reservations";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function reservationsRef() {
  return collection(db, RESERVATIONS_COLLECTION);
}

export function reservationRef(id) {
  return doc(db, RESERVATIONS_COLLECTION, id);
}


function expireAtFromNow() {
  return Timestamp.fromMillis(Date.now() + THIRTY_DAYS_MS);
}



/* ============================== WRITES ============================== */

// Saved directly as "confirmed" (by whoever enters it): staff only write
// reservations they've already agreed with the customer.
// spot: the proposal (core/tablePlanner.js): bookings that change table or
// number to make room, and that day's room, saved together or not at all.
const alone = (spot) => changesOf(spot).length === 0 && !spot?.day;
export async function createReservation(args, spot = null) {
  const data = buildReservation(args, serverTimestamp());
  if (alone(spot)) return addDoc(reservationsRef(), data);
  const ref = doc(reservationsRef());
  await runTransaction(db, async (tx) => {
    const applyChanges = await readChanges(tx, args.date, spot);
    tx.set(ref, data);
    applyChanges();
  });
  return ref;
}

// Edits the fields of a booked reservation (isBooked): same form used to
// create it, reused for editing.
export async function updateReservation(id, fields, spot = null) {
  if (alone(spot)) return updateDoc(reservationRef(id), fields);
  return runTransaction(db, async (tx) => {
    const applyChanges = await readChanges(tx, fields.date, spot);
    tx.update(reservationRef(id), fields);
    applyChanges();
  });
}

/** What cancelling writes (also from a customer's request, customerRequestsData.js). */
export const cancelledFields = (by) => ({
  status: "cancelled", cancelledBy: by, cancelledAt: serverTimestamp(), expireAt: expireAtFromNow(),
});

export async function cancelReservation(id, by) {
  return updateDoc(reservationRef(id), cancelledFields(by));
}

// Removes a reservation for good (swipe on its row, or "Elimina" in its
// detail): for one already started (the table's order lives on in orders,
// untouched), cancelled, not shown up — or entered by mistake. Without it
// they'd stay in the calendar until the 30-day cleanup.
export async function deleteReservation(id) {
  return deleteDoc(reservationRef(id));
}

// "Avvia": opens the table's order with the data already on the reservation
// (tables, covers, notes) and links the two, in one transaction: pressed on two
// devices at once, the second gets the order the first one opened instead of a
// duplicate. tables: only when they differ from the reservation's.
export async function startReservation(reservation, { waiterUid, waiterName, coperto, tables }) {
  const orderDocRef = doc(collection(db, ORDERS_COLLECTION));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(reservationRef(reservation.id));
    const current = snap.exists() ? snap.data() : null;
    if (current?.status === "started" && current.orderId) return { id: current.orderId };
    if (!isBooked(current)) throw new SeatingError("La prenotazione nel frattempo è stata annullata o eliminata.");
    const seated = tables?.length ? tables : tablesOf(current);
    tx.set(orderDocRef, buildOpenOrder({
      tables: seated,
      tableName: current.name,
      adults: current.covers?.adults,
      children: current.covers?.children,
      notes: current.notes,
      guestMarks: current.guestMarks,
      waiterUid, waiterName, coperto,
    }, serverTimestamp()));
    tx.update(snap.ref, { ...tableFields(seated), status: "started", orderId: orderDocRef.id, startedAt: serverTimestamp() });
    return { id: orderDocRef.id };
  });
}

/* ============================== READS ============================== */

// A single listener for a date range (e.g. the visible month in the
// calendar): filter and ordering on the same `date` field, so no composite
// index is needed.
export function subscribeReservationsForRange(startDateKey, endDateKey, onChange, onError) {
  const q = query(
    reservationsRef(),
    where("date", ">=", startDateKey),
    where("date", "<=", endDateKey),
    orderBy("date")
  );
  return onSnapshot(q, (snap) => {
    onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }, onError);
}

// Special case (a single day) — used both by Reservations.jsx and by
// Waiter.jsx ("today's reservations" in the dining room view).
export function subscribeReservationsForDate(dateStr, onChange, onError) {
  return subscribeReservationsForRange(dateStr, dateStr, onChange, onError);
}

/* ======================= "LAZY" AUTOMATIC CLEANUP ======================= */

// Automatic no-show (lazy, same pattern as autoCloseStaleOrders in
// orders.js): booked reservations whose date has already passed and were
// never started become "no_show" the next time the calendar is loaded.
export async function autoFlagNoShows(reservationsInView) {
  const today = dateKey();
  const stale = reservationsInView.filter((r) => isBooked(r) && r.date < today);
  await Promise.all(
    stale.map((r) =>
      updateDoc(reservationRef(r.id), {
        status: "no_show", noShowAt: serverTimestamp(), expireAt: expireAtFromNow(),
      }).catch((err) => {
        console.error(`[reservations] Flag no_show fallito per ${r.id}:`, err);
      })
    )
  );
  return stale.map((r) => r.id);
}

// Deletion after 30 days of reservations in a terminal state, same
// lazy/localStorage mechanism as runDailyExpiredOrdersCleanup in orders.js.
// Telefono e note, 30 giorni dopo la data prenotata (core/reservations.js), anche
// delle prenotazioni avviate, che non scadono. "Oggi" è l'ora del server scritta
// nell'accesso: un telefono con la data sbagliata non cancella contatti che servono.
// Due ricerche su chi ha ancora un telefono o una nota: niente storico da rileggere.
async function forgetExpiredContacts() {
  const { issuedAtTime } = await auth.currentUser.getIdTokenResult();
  const now = new Date(issuedAtTime);
  const snaps = await Promise.all(["phone", "notes"].map((field) => getDocs(query(reservationsRef(), where(field, ">", "")))));
  const expired = new Map(snaps.flatMap((s) => s.docs).filter((d) => contactExpired(d.data(), now)).map((d) => [d.id, d.ref]));
  await Promise.all([...expired.values()].map((ref) => updateDoc(ref, FORGOTTEN_CONTACT).catch((err) => {
    if (err.code !== "not-found") console.error(`[reservations] Telefono e note non cancellati per ${ref.id}:`, err);
  })));
}

const CLEANUP_STORAGE_KEY = "mdp-reservations-last-cleanup";

export async function runDailyExpiredReservationsCleanup() {
  try {
    if (localStorage.getItem(CLEANUP_STORAGE_KEY) === dateKey()) return;
  } catch {
    // localStorage unavailable (e.g. private browsing): proceed anyway, the
    // check will simply be repeated on the next open.
  }
  try {
    const q = query(reservationsRef(), where("expireAt", "<=", Timestamp.now()));
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch((err) => {
      console.error(`[reservations] Cancellazione scaduta fallita per ${d.id}:`, err);
    })));
    await forgetExpiredContacts();
    try { localStorage.setItem(CLEANUP_STORAGE_KEY, dateKey()); } catch { /* ignore */ }
  } catch (err) {
    console.error("[reservations] Pulizia prenotazioni scadute fallita:", err);
  }
}
