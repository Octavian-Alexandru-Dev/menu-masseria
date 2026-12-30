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
import { ORDERS_COLLECTION } from "./orders";
import { buildOpenOrder } from "./core/openOrder.js";
import { tableFields, tablesOf } from "./core/tables.js";
import { readChanges, SeatingError } from "./seatingData";
import { buildReservation, dateKey, isBooked } from "./core/reservations.js";
import { changesOf } from "./core/tablePlanner.js";
import { updateAll } from "./firestoreBatch";
import { FORGOTTEN_AUTHORS, FORGOTTEN_GUEST, guestDates, guestExpired, staffNameDates } from "./core/retention.js";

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
    // Se la risposta del server si perde, Firestore riprova: era già salvata, e i
    // tavoli «cambiati nel frattempo» sono quelli cambiati da questo stesso salvataggio.
    if ((await tx.get(ref)).exists()) return;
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

// Pulizia giornaliera (dataRetention.js): le prenotazioni annullate o mancate si
// eliminano 30 giorni dopo.
export async function deleteExpiredReservations(now) {
  const snap = await getDocs(query(reservationsRef(), where("expireAt", "<=", Timestamp.fromDate(now))));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
}

// Le altre restano nel calendario senza il cliente (core/retention.js). Si rileggono
// solo i giorni scaduti dall'ultima pulizia, non tutto lo storico.
export async function forgetExpiredGuests(now, lastDay) {
  const { from, before } = guestDates(now, lastDay);
  const snap = await getDocs(query(reservationsRef(), where("date", ">=", from), where("date", "<", before)));
  await updateAll(snap.docs.filter((d) => guestExpired(d.data(), now)).map(({ ref }) => ({ ref, data: FORGOTTEN_GUEST })));
}

/** Dopo un anno le prenotazioni non dicono più chi le ha scritte, confermate o annullate. */
export async function forgetAuthors(now, lastDay) {
  const { from, before } = staffNameDates(now, lastDay);
  const snap = await getDocs(query(reservationsRef(), where("date", ">=", dateKey(from)), where("date", "<", dateKey(before))));
  await updateAll(snap.docs.filter((d) => Object.keys(FORGOTTEN_AUTHORS).some((k) => d.data()[k])).map(({ ref }) => ({ ref, data: FORGOTTEN_AUTHORS })));
}
