// Note per la sala (collezione staffNotes, docs/data-model.md): testo libero
// che chiunque del personale lascia ai colleghi ("Piatto del giorno: …",
// "Finito il pesce spada"), in evidenza nei Tavoli e dentro ogni comanda.
//
// Modulo puro (niente Firebase né React), come siteNews.js.

export const STAFF_NOTE_MAX = 500;
// La giornata di lavoro finisce alle 5: una nota "solo per oggi" scritta per
// la cena resta visibile anche dopo mezzanotte, finché si lavora.
const DAY_ENDS_AT_HOUR = 5;
// Quanti giorni una nota scaduta resta su Firestore prima della pulizia.
const KEEP_EXPIRED_DAYS = 7;

const dayInRome = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date(ms));

/** Il giorno di servizio (AAAA-MM-GG, fuso del locale) all'istante `now`. */
export function serviceDay(now = Date.now()) {
  return dayInRome(Number(now) - DAY_ENDS_AT_HOUR * 3600_000);
}

/** Testo pulito, o un errore da mostrare a chi scrive. */
export function normalizeStaffNote(text) {
  const value = String(text || "").trim();
  if (!value) return { value, error: "Scrivi il testo della nota." };
  if (value.length > STAFF_NOTE_MAX) return { value, error: `La nota è troppo lunga (al massimo ${STAFF_NOTE_MAX} caratteri).` };
  return { value, error: null };
}

/** showUntil: l'ultimo giorno di servizio in cui si vede; null = finché non la si elimina. */
export const isStaffNoteActive = (note, today) => !note.showUntil || note.showUntil >= today;

const millis = (ts) => (ts?.toMillis ? ts.toMillis() : Infinity); // appena scritta, in attesa del server: la più recente

/** Le note da mostrare, la più recente (creata o modificata) in cima. */
export function activeStaffNotes(notes, today) {
  return (notes || []).filter((n) => isStaffNoteActive(n, today)).sort((a, b) => millis(b.updatedAt) - millis(a.updatedAt));
}

/** Le note scadute da abbastanza tempo da poter essere eliminate. */
export function expiredStaffNotes(notes, now = Date.now()) {
  const limit = serviceDay(Number(now) - KEEP_EXPIRED_DAYS * 24 * 3600_000);
  return (notes || []).filter((n) => n.showUntil && n.showUntil < limit);
}
