// Le richieste dei clienti raccolte dall'assistente: chiedono un tavolo,
// disdicono o lasciano un messaggio. Non decidono niente da sole: la persona
// le trova in Prenotazioni › Richieste e accetta o rifiuta. Collezione
// customerRequests (docs/canali-clienti.md). Puro: usato dall'app e dal bot.
import { coversLabel, isBooked } from "./reservations.js";
import { fold } from "./text.js";

export const REQUEST_KINDS = [
  { key: "booking", label: "Chiede un tavolo" },
  { key: "cancel", label: "Vuole disdire" },
  { key: "message", label: "Ha lasciato un messaggio" },
];
export const requestKindLabel = (key) => REQUEST_KINDS.find((k) => k.key === key)?.label || "";
export const REQUEST_STATUS = { new: "Da vedere", accepted: "Accettata", refused: "Rifiutata", done: "Vista" };
export const isNewRequest = (r) => r?.status === "new";

/** Dopo quanto una richiesta si cancella da sola (dati personali: non si tengono oltre il necessario). */
export const REQUEST_RETENTION_DAYS = 30;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const text = (v, max) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max);

/** Solo cifre con il prefisso: "333 123 4567" → "393331234567"; "" se non è un numero. */
export function phoneDigits(phone) {
  const raw = String(phone || "").trim();
  const digits = raw.replace(/\D/g, "").replace(/^00/, "");
  if (digits.length < 6 || digits.length > 15) return "";
  if (raw.startsWith("+") || raw.startsWith("00") || (digits.startsWith("39") && digits.length >= 11)) return digits;
  return `39${digits}`;
}

/** Cosa manca prima di poterla mandare al personale: testi per chi la sta scrivendo. */
export function requestProblems({ kind, name, phone, date, time, covers, notes }) {
  const out = [];
  if (!REQUEST_KINDS.some((k) => k.key === kind)) out.push("Tipo di richiesta sconosciuto.");
  if (!text(name, 80)) out.push("Manca il nome.");
  if (!phoneDigits(phone)) out.push("Manca un numero di telefono valido.");
  if (kind === "booking") {
    if (!TIME.test(time || "")) out.push("Manca l'orario.");
    if (!((covers?.adults || 0) + (covers?.children || 0) > 0)) out.push("Manca quante persone sono.");
  }
  if (kind !== "message" && !DAY.test(date || "")) out.push("Manca il giorno.");
  if (kind === "message" && !text(notes, 500)) out.push("Manca il messaggio.");
  return out;
}

/** Il documento di una richiesta nuova. serverTime: il segnaposto di chi scrive; expireAt: una data vera. */
export function buildCustomerRequest({ kind, channel, name, phone, date, time, covers, notes, large = false, test = false }, { serverTime, expireAt }) {
  return {
    kind, channel, test: test === true,
    name: text(name, 80), phone: text(phone, 30),
    date: DAY.test(date || "") ? date : "", time: TIME.test(time || "") ? time : "",
    covers: { adults: Math.min(500, covers?.adults || 0), children: Math.min(500, covers?.children || 0) },
    notes: text(notes, 500), large: large === true,
    status: "new", createdAt: serverTime, expireAt,
    handledBy: null, handledAt: null, reservationId: null, notified: null,
  };
}

/** I campi della prenotazione da creare quando si accetta (buildReservation). */
export const requestToReservation = (r) => ({ date: r.date, time: r.time, name: r.name, phone: r.phone, covers: r.covers, notes: r.notes });

const dayText = (date) => (date ? new Date(`${date}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" }) : "");

/** "sabato 2 gennaio alle 20:30 · 4 adulti": una riga, senza il nome. */
export function requestLine(r) {
  if (r.kind === "message") return r.notes;
  const when = [dayText(r.date), r.time && `alle ${r.time}`].filter(Boolean).join(" ");
  return [when, r.kind === "booking" && coversLabel(r.covers)].filter(Boolean).join(" · ");
}

/** Prima le nuove (dalla più vecchia: chi aspetta da più tempo), poi le gestite (dall'ultima). */
export function sortRequests(list) {
  const at = (r) => r.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
  return {
    waiting: list.filter(isNewRequest).sort((a, b) => at(a) - at(b)),
    handled: list.filter((r) => !isNewRequest(r)).sort((a, b) => at(b) - at(a)),
  };
}

/** Le prenotazioni che una disdetta può riguardare: stesso telefono o stesso nome prima, poi le altre del giorno. */
export function reservationsToCancel(request, reservations) {
  const phone = phoneDigits(request.phone);
  const words = fold(request.name).split(" ").filter((w) => w.length > 2);
  const score = (r) => (phone && phoneDigits(r.phone) === phone ? 2 : 0) + (words.some((w) => fold(r.name).split(" ").includes(w)) ? 1 : 0);
  return reservations.filter((r) => isBooked(r) && r.date === request.date)
    .map((r) => ({ reservation: r, likely: score(r) > 0, score: score(r) }))
    .sort((a, b) => b.score - a.score || (a.reservation.time || "").localeCompare(b.reservation.time || ""));
}

/** Il messaggio per il cliente quando la richiesta è stata decisa; "" se non c'è niente da dire. */
export function requestReply(r, restaurantName = "") {
  const hello = `Buongiorno ${r.name}`;
  const from = restaurantName ? ` — ${restaurantName}` : "";
  const when = [dayText(r.date), r.time && `alle ${r.time}`].filter(Boolean).join(" ");
  if (r.kind === "booking" && r.status === "accepted") return `${hello}, la prenotazione è confermata: ${when}, ${coversLabel(r.covers)}. Vi aspettiamo!${from}`;
  if (r.kind === "booking" && r.status === "refused") return `${hello}, purtroppo ${when} non abbiamo posto. Se vuole un altro giorno o un altro orario ci scriva pure.${from}`;
  if (r.kind === "cancel" && r.status === "accepted") return `${hello}, la prenotazione di ${when} è stata annullata. A presto!${from}`;
  return "";
}

export const whatsappLink = (phone, message) => {
  const digits = phoneDigits(phone);
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : "";
};
export const callLink = (phone) => (phoneDigits(phone) ? `tel:+${phoneDigits(phone)}` : "");
