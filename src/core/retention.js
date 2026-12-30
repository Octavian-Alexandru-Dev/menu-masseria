// Quanto restano i dati dei clienti: dopo RETENTION_DAYS dalla visita spariscono
// nome, telefono, note e segni (allergie, seggiolone…); restano i numeri per le
// statistiche. Puro: le scritture sono in dataRetention.js e nei moduli dati.
import { dateKey } from "./reservations.js";

export const RETENTION_DAYS = 30;

/** Mezzanotte di RETENTION_DAYS giorni fa: ciò che è più vecchio è scaduto. */
export const retentionStart = (now) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - RETENTION_DAYS);

const without = (doc, fields) => Object.fromEntries(Object.entries(doc).filter(([k]) => !fields.includes(k)));

/* Comande chiuse: contano da quando sono state chiuse. */
export const orderExpiry = (closedAt) => new Date(closedAt.getTime() + RETENTION_DAYS * 86_400_000);
export function orderExpired(order, now) {
  const closedAt = order?.closedAt?.toDate?.();
  return Boolean(closedAt) && closedAt < retentionStart(now);
}
/** La comanda senza il cliente: piatti, prezzi, coperti, orari, tavolo e cameriere non cambiano. */
export function anonymousOrder(order) {
  const items = (order.items || []).map((line) => ({ ...without(line, ["sentBy"]), notes: "", priceNote: null }));
  return {
    ...without(order, ["guestMarks", "conversationId", "expireAt", "receipt"]),
    tableName: "", notes: "", items,
    ...(order.receipt ? { receipt: without(order.receipt, ["items"]) } : {}),
  };
}

/* Prenotazioni: contano dalla data prenotata. */
const LOOK_BACK_DAYS = 7; // una prenotazione scritta in ritardo per un giorno già ripulito
/** Le date da ripulire oggi, se l'ultima volta è stata `lastDay`: { from, before } ("AAAA-MM-GG", `before` escluso). */
export function guestDates(now, lastDay) {
  const [y, m, d] = lastDay.split("-").map(Number);
  return { from: dateKey(new Date(y, m - 1, d - RETENTION_DAYS - LOOK_BACK_DAYS)), before: dateKey(retentionStart(now)) };
}
export const FORGOTTEN_GUEST = { name: "", phone: "", notes: "", guestMarks: [], conversationId: null };
export function guestExpired(reservation, now) {
  return Boolean(reservation?.date && (reservation.name || reservation.phone || reservation.notes)) && reservation.date < dateKey(retentionStart(now));
}

/* Il nome di chi ha servito o scritto: dopo STAFF_NAME_MONTHS resta il lavoro fatto, non da chi. */
export const STAFF_NAME_MONTHS = 12;
/** I giorni di cui togliere i nomi oggi, se l'ultima pulizia è stata `lastDay`: { from, before } (Date, `before` escluso). */
export function staffNameDates(now, lastDay) {
  const [y, m, d] = lastDay.split("-").map(Number);
  return { from: new Date(y, m - 1 - STAFF_NAME_MONTHS, d - LOOK_BACK_DAYS), before: new Date(now.getFullYear(), now.getMonth() - STAFF_NAME_MONTHS, now.getDate()) };
}
export const FORGOTTEN_WAITER = { waiterUid: null, waiterName: "" };
export const FORGOTTEN_AUTHORS = { createdBy: null, confirmedBy: null, cancelledBy: null };
