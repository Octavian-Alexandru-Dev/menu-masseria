// Prenotazioni: logica pura (senza Firebase), condivisa tra l'app
// (reservationsData.js la riesporta) e il bot (bot/plugin.js), così una
// prenotazione presa dall'assistente è identica a una presa a mano.

import { tableFields } from "./tables.js";

// Local "YYYY-MM-DD" (not UTC): the calendar reasons in days, not instants,
// so we store the date as a string instead of a Timestamp — this avoids
// timezone bugs and makes querying a range of days a simple where/orderBy on
// the same field, without a composite index (same trick already used for
// closedAt in orders.js).
export function dateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// Text summary of a reservation's covers ("3 adults, 1 child"), used both in
// Reservations.jsx and in the "Today's reservations" section of Waiter.jsx.
export function coversLabel(covers) {
  const adults = covers?.adults || 0;
  const children = covers?.children || 0;
  const parts = [];
  if (adults > 0) parts.push(`${adults} ${adults === 1 ? "adulto" : "adulti"}`);
  if (children > 0) parts.push(`${children} ${children === 1 ? "bambino" : "bambini"}`);
  return parts.length > 0 ? parts.join(", ") : "0 coperti";
}

// A reservation still waiting for its guests. Reservations are confirmed as
// soon as they're saved; "pending" only exists on documents created before
// the confirmation step was removed, and counts as booked like "confirmed".
export function isBooked(reservation) {
  return reservation?.status === "confirmed" || reservation?.status === "pending";
}

// Telefono e note del cliente servono solo fino alla visita: dopo questi giorni
// dalla data prenotata si cancellano (docs/informativa-clienti.md). Restano
// nome, coperti e tavolo.
export const CONTACT_RETENTION_DAYS = 30;
export const FORGOTTEN_CONTACT = { phone: "", notes: "" };
export function contactExpired(reservation, now) {
  if (!reservation?.date || !(reservation.phone || reservation.notes)) return false;
  return reservation.date < dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - CONTACT_RETENTION_DAYS));
}

// Forma del documento di una prenotazione nuova. `serverTime`: il segnaposto
// dell'ora del server di chi scrive (serverTimestamp() nell'app, quello del
// bot nel bot). Salvata già "confirmed": il personale scrive solo
// prenotazioni già concordate con il cliente. `via`: "assistente" se
// arriva dal bot.
export function buildReservation({ date, time, name, phone, covers, notes, tableNumber, tables, tablesAuto = false, tablesWhy = "", createdByUid, createdByName, via = null, conversationId = null }, serverTime) {
  const by = { uid: createdByUid, name: createdByName };
  return {
    date,
    time: time || "",
    name: name || "",
    phone: phone || "",
    covers: { adults: covers?.adults || 0, children: covers?.children || 0 },
    notes: notes || "",
    ...tableFields(tables?.length ? tables : [tableNumber]),
    // Il tavolo l'ha scelto l'app, e perché (core/tablePlanner.js).
    ...(tablesAuto ? { tablesAuto: true, tablesWhy } : {}),
    status: "confirmed",
    createdBy: by,
    createdAt: serverTime,
    confirmedBy: by, confirmedAt: serverTime,
    rejectedBy: null, rejectedAt: null,
    cancelledBy: null, cancelledAt: null,
    noShowAt: null,
    orderId: null, startedAt: null,
    expireAt: null,
    ...(via ? { via, conversationId: conversationId || null } : {}),
  };
}
