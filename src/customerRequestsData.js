// Le richieste dei clienti su Firestore (customerRequests/{id}, forma e testi
// in core/customerRequests.js). Le scrive l'assistente; qui il personale le
// legge e le decide. Accettare una richiesta crea la prenotazione (o annulla
// quella disdetta) nella stessa transazione: due telefoni che accettano
// insieme non fanno due prenotazioni.
import { collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, Timestamp, updateDoc, where } from "firebase/firestore";
import { db } from "./firebase-db";
import { buildReservation, isBooked } from "./core/reservations.js";
import { isNewRequest, requestToReservation } from "./core/customerRequests.js";
import { cancelledFields, reservationRef, reservationsRef } from "./reservationsData";
import { readChanges } from "./seatingData";
import { chosenFields } from "./core/tablePlanner.js";

const requestsRef = () => collection(db, "customerRequests");
const requestRef = (id) => doc(db, "customerRequests", id);
const LATEST = 100;

export const subscribeCustomerRequests = (onChange, onError) => onSnapshot(
  query(requestsRef(), orderBy("createdAt", "desc"), limit(LATEST)),
  (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }))), onError,
);

/** Quante aspettano una risposta (il numero sulla sezione Prenotazioni). */
export const subscribeWaitingRequests = (onChange, onError) => onSnapshot(
  query(requestsRef(), where("status", "==", "new")), (snap) => onChange(snap.size), onError,
);

export class RequestError extends Error {}

// L'ha già decisa un collega da un altro dispositivo: non si decide due volte.
async function freshRequest(tx, id) {
  const snap = await tx.get(requestRef(id));
  if (!snap.exists()) throw new RequestError("La richiesta non c'è più.");
  if (!isNewRequest(snap.data())) throw new RequestError("Ha già risposto un collega.");
  return snap;
}
const decided = (status, by, more = {}) => ({ status, handledBy: by, handledAt: serverTimestamp(), ...more });

/**
 * Accetta: nasce la prenotazione (non per una richiesta di prova), al tavolo
 * scelto dall'app se c'è (`table`: autoTables.js). → id della prenotazione, o null.
 */
export function acceptBooking(id, by, table = null) {
  const reservation = doc(reservationsRef());
  return runTransaction(db, async (tx) => {
    const snap = await freshRequest(tx, id);
    const request = snap.data();
    const applyChanges = request.test ? null : await readChanges(tx, request.date, table);
    if (!request.test) tx.set(reservation, buildReservation({ ...requestToReservation(request), ...chosenFields(table), createdByUid: by.uid, createdByName: by.name }, serverTimestamp()));
    applyChanges?.();
    tx.update(snap.ref, decided("accepted", by, { reservationId: request.test ? null : reservation.id }));
    return request.test ? null : reservation.id;
  });
}

/** Accetta una disdetta: annulla quella prenotazione. */
export function acceptCancellation(id, reservationId, by) {
  return runTransaction(db, async (tx) => {
    const snap = await freshRequest(tx, id);
    const reservation = await tx.get(reservationRef(reservationId));
    if (!isBooked(reservation.data())) throw new RequestError("Quella prenotazione è già stata annullata o avviata.");
    if (!snap.data().test) tx.update(reservation.ref, cancelledFields(by));
    tx.update(snap.ref, decided("accepted", by, { reservationId }));
  });
}

/** Rifiuta, o segna come visto un messaggio (status "done"). */
export function closeRequest(id, status, by) {
  return runTransaction(db, async (tx) => {
    const snap = await freshRequest(tx, id);
    tx.update(snap.ref, decided(status, by));
  });
}

/** Il cliente è stato avvisato: come ("whatsapp", "assistant", "phone"). */
export const markNotified = (id, how, by) => updateDoc(requestRef(id), { notified: how, handledBy: by });

/** Toglie le richieste scadute (dati personali: 30 giorni). Best effort, come per le prenotazioni. */
export async function cleanupExpiredRequests() {
  try {
    const snap = await getDocs(query(requestsRef(), where("expireAt", "<=", Timestamp.now())));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (err) {
    console.error("[richieste] Pulizia fallita:", err);
  }
}

export const deleteRequest = (id) => deleteDoc(requestRef(id));
