// C'è posto? Regole del locale per le prenotazioni chieste dai clienti:
// giorni di chiusura, coperti massimi, preavviso, gruppi grandi. Le usano
// l'assistente che parla con i clienti (bot/tools/public.js) e la pagina
// «Richieste dei clienti», così rispondono la stessa cosa. Puro: l'ora la
// passa chi chiama, `now: { day: "AAAA-MM-GG", minutes }` nel fuso del locale.
import { isBooked } from "./reservations.js";
import { serviceOfTime, serviceLabel, shiftDay } from "./service.js";
import { validDays } from "./printTimes.js";

// 0 = nessun limite. Con tutto a zero non si dice mai «pieno»: decide il personale.
export const DEFAULT_BOOKING_RULES = {
  closedWeekdays: [], // Date.getDay(): 0 = domenica
  closures: [], // [{ from, to, reason }] ferie e chiusure straordinarie
  maxCoversPerSlot: 0, // coperti che si siedono allo stesso orario
  maxCoversPerService: 0, // coperti di un pranzo o di una cena
  maxParty: 6, // oltre, la richiesta si prende ma lo si dice: decide il personale
  minNoticeMinutes: 120,
  maxDaysAhead: 60,
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const whole = (v, fallback, max = 9999) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Math.min(max, Math.max(0, Math.round(Number(v)))) : fallback);

export function normalizeBookingRules(raw) {
  const r = raw || {};
  const d = DEFAULT_BOOKING_RULES;
  return {
    closedWeekdays: validDays(Array.isArray(r.closedWeekdays) ? r.closedWeekdays : d.closedWeekdays),
    closures: (Array.isArray(r.closures) ? r.closures : [])
      .filter((c) => DAY.test(c?.from || ""))
      .map((c) => ({ from: c.from, to: DAY.test(c.to || "") && c.to >= c.from ? c.to : c.from, reason: String(c.reason || "").trim().slice(0, 80) }))
      .sort((a, b) => a.from.localeCompare(b.from)),
    maxCoversPerSlot: whole(r.maxCoversPerSlot, d.maxCoversPerSlot),
    maxCoversPerService: whole(r.maxCoversPerService, d.maxCoversPerService),
    maxParty: whole(r.maxParty, d.maxParty, 500),
    minNoticeMinutes: whole(r.minNoticeMinutes, d.minNoticeMinutes, 60 * 24 * 14),
    maxDaysAhead: whole(r.maxDaysAhead, d.maxDaysAhead, 730),
  };
}

export const partySize = (covers) => (covers?.adults || 0) + (covers?.children || 0);
const weekdayOf = (day) => new Date(`${day}T12:00:00`).getDay();
export const minutesOf = (time) => { const m = /^(\d{1,2}):(\d{2})$/.exec(time || ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/** Perché quel giorno è chiuso ("giorno di chiusura", "ferie"…), o null se è aperto. */
export function closedReason(rules, day) {
  const closure = rules.closures.find((c) => c.from <= day && day <= c.to);
  if (closure) return closure.reason || "chiusura straordinaria";
  return rules.closedWeekdays.includes(weekdayOf(day)) ? "giorno di chiusura" : null;
}

/** Quanta gente c'è già: { reservations, serviceCovers, slotCovers } per quel giorno e orario. */
export function dayLoad(reservations, date, time) {
  const service = serviceOfTime(time);
  const booked = reservations.filter((r) => isBooked(r) && r.date === date && (!service || !r.time || serviceOfTime(r.time) === service));
  const covers = (list) => list.reduce((n, r) => n + partySize(r.covers), 0);
  return { reservations: booked.length, serviceCovers: covers(booked), slotCovers: covers(booked.filter((r) => r.time === time)) };
}

const fits = (rules, load, party) => !(rules.maxCoversPerSlot && load.slotCovers + party > rules.maxCoversPerSlot)
  && !(rules.maxCoversPerService && load.serviceCovers + party > rules.maxCoversPerService);

/**
 * slots: { lunch: ["12:30"…], dinner } (orderingOptions.js › reservationSlots).
 * → { status, reason, alternatives }
 *   free       c'è posto
 *   staff      c'è posto, ma il gruppo è grande: decide il personale
 *   full       niente posto a quell'ora · alternatives: gli orari più vicini
 *   closed     quel giorno è chiuso
 *   no_service a quell'ora non si prendono prenotazioni · alternatives
 *   too_soon   passato, o con troppo poco preavviso · too_far troppo in là
 */
export function checkAvailability({ rules: raw, slots, reservations = [], date, time, party, now }) {
  const rules = normalizeBookingRules(raw);
  const none = (status, reason) => ({ status, reason, alternatives: [] });
  const daysAway = Math.round((new Date(`${date}T12:00:00`) - new Date(`${now.day}T12:00:00`)) / 86400_000);
  const tooSoon = (t) => daysAway * 24 * 60 + minutesOf(t) < now.minutes + rules.minNoticeMinutes;
  const closed = closedReason(rules, date);
  if (date < now.day) return none("too_soon", "La data è già passata.");
  if (closed) return none("closed", `Quel giorno siamo chiusi (${closed}).`);
  if (rules.maxDaysAhead && date > shiftDay(now.day, rules.maxDaysAhead)) return none("too_far", `Si prenota al massimo ${rules.maxDaysAhead} giorni prima.`);

  const service = serviceOfTime(time);
  const offered = service ? slots[service] || [] : [];
  const free = (t) => !tooSoon(t) && fits(rules, dayLoad(reservations, date, t), party);
  const alternatives = () => [...offered, ...(service === "lunch" ? slots.dinner : slots.lunch) || []]
    .filter((t) => t !== time && free(t))
    .sort((a, b) => Math.abs(minutesOf(a) - minutesOf(time)) - Math.abs(minutesOf(b) - minutesOf(time)))
    .slice(0, 3).sort();

  if (!offered.includes(time)) {
    const inside = offered.length && time >= offered[0] && time <= offered[offered.length - 1];
    if (!inside) return { status: "no_service", reason: "A quell'ora non prendiamo prenotazioni.", alternatives: alternatives() };
  }
  if (tooSoon(time)) return { status: "too_soon", reason: "Troppo poco preavviso per quell'ora.", alternatives: alternatives() };
  if (!fits(rules, dayLoad(reservations, date, time), party)) return { status: "full", reason: `A ${serviceLabel(service).toLowerCase()} a quell'ora non c'è posto.`, alternatives: alternatives() };
  if (rules.maxParty && party > rules.maxParty) return none("staff", `Per più di ${rules.maxParty} persone decide il personale.`);
  return none("free", "");
}

export const isBookable = (status) => status === "free" || status === "staff";
