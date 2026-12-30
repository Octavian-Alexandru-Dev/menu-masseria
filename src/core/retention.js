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
export const FORGOTTEN_GUEST = { name: "", phone: "", notes: "", guestMarks: [], conversationId: null };
export function guestExpired(reservation, now) {
  return Boolean(reservation?.date && (reservation.name || reservation.phone || reservation.notes)) && reservation.date < dateKey(retentionStart(now));
}
