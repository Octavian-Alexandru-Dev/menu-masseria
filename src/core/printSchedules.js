// Stampe automatiche: cosa la cassa stampa da sola, in quali giorni e a che
// ora. Puro. Le scrive un amministratore in Impostazioni › Stampe automatiche:
//   config/printSchedules { schedules: [{ id, name, enabled, days, time,
//                           reports, tasks, printerId, since }] }
// reports: chiavi di REPORTS (dailyReports.js), in ordine; tasks: le cose da
// fare scritte a mano; since: quando si è scelto l'orario (printTimes.js > runDue).
// Nessuna finché non se ne aggiunge una.
import { ALL_DAYS, daysText, isValidTime, validDays } from "./printTimes.js";
import { REPORTS } from "./dailyReports.js";

export const MAX_SCHEDULES = 20;
export const MAX_TASKS = 40;
const text = (v) => String(v || "").trim();
const knownReports = (keys) => REPORTS.map((r) => r.key).filter((k) => (keys || []).includes(k));

/** Una nuova, già pronta da salvare. */
export const newSchedule = (id) => ({ id, name: "Stampe del mattino", enabled: true, days: ALL_DAYS, time: "10:00", reports: ["bookings", "month"], tasks: [], printerId: "", since: 0 });

export function normalizeSchedules(data) {
  return (Array.isArray(data?.schedules) ? data.schedules : []).filter((s) => s?.id && isValidTime(s.time)).map((s) => ({
    id: s.id, name: text(s.name) || "Stampa", enabled: s.enabled === true, days: validDays(Array.isArray(s.days) ? s.days : []), time: s.time,
    reports: knownReports(s.reports), tasks: (Array.isArray(s.tasks) ? s.tasks : []).map(text).filter(Boolean), printerId: text(s.printerId), since: Number(s.since) || 0,
  }));
}

/** Le cose da fare: una per riga. */
export const parseTasks = (value) => String(value || "").split("\n").map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);

const sameTiming = (a, b) => a && a.enabled === b.enabled && a.time === b.time && [...a.days].sort().join() === [...b.days].sort().join();

/** Dal modulo alla stampa da salvare; `saved`: com'era, null se è nuova. → { error, value } */
export function parseSchedule(form, saved = null, now = Date.now()) {
  const value = { ...form, name: text(form.name), days: validDays(form.days), reports: knownReports(form.reports), tasks: form.tasks.map(text).filter(Boolean) };
  const fail = (error) => ({ error, value: null });
  if (!value.name) return fail("Scrivi un nome, per esempio Stampe del mattino.");
  if (!isValidTime(value.time)) return fail("Ora non valida.");
  if (value.days.length === 0) return fail("Scegli almeno un giorno.");
  if (value.reports.length === 0) return fail("Scegli almeno una cosa da stampare.");
  if (value.reports.includes("tasks") && value.tasks.length === 0) return fail("Scrivi le cose da fare, una per riga.");
  if (value.tasks.length > MAX_TASKS) return fail(`Al massimo ${MAX_TASKS} cose da fare.`);
  return { error: null, value: { ...value, since: sameTiming(saved, value) ? saved.since : now } };
}

export const withSchedule = (list, schedule) => (list.some((s) => s.id === schedule.id) ? list.map((s) => (s.id === schedule.id ? schedule : s)) : [...list, schedule]);
export const withoutSchedule = (list, id) => list.filter((s) => s.id !== id);

/** "10:00, ogni giorno · Prenotazioni del giorno, Calendario del mese" */
export const scheduleText = (s) => `${s.time}, ${daysText(s.days)} · ${REPORTS.filter((r) => s.reports.includes(r.key)).map((r) => r.label).join(", ")}`;

/** Quello che serve alla cassa per stamparla (printJobs, type "report"). */
export const schedulePayload = ({ name, reports, tasks }) => ({ name, reports, tasks });
