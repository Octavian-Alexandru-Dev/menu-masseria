// Giorni e ore delle stampe che la cassa fa da sola (stato HACCP, stampe
// automatiche). Puro: { enabled, days: [0–6, 0 = domenica], time: "HH:MM" }.
import { dayKeyOf } from "./service.js";

// Ordine della settimana italiana; value = Date.getDay().
export const WEEKDAYS = [
  { value: 1, label: "Lun", name: "lunedì" },
  { value: 2, label: "Mar", name: "martedì" },
  { value: 3, label: "Mer", name: "mercoledì" },
  { value: 4, label: "Gio", name: "giovedì" },
  { value: 5, label: "Ven", name: "venerdì" },
  { value: 6, label: "Sab", name: "sabato" },
  { value: 0, label: "Dom", name: "domenica" },
];
export const ALL_DAYS = WEEKDAYS.map((w) => w.value);
export const dayKey = dayKeyOf;

export const isValidTime = (time) => typeof time === "string" && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time);
export const validDays = (days) => days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);

const pad = (n) => String(n).padStart(2, "0");
export const timeText = (hour, minute) => `${pad(hour)}:${pad(minute)}`;

function atTime(date, time) {
  const [h, m] = time.split(":").map(Number);
  const d = new Date(date);
  d.setHours(h, m, 0, 0);
  return d;
}

/** Prossima stampa dopo `now`, o null se è spenta o senza giorni. */
export function nextRun({ enabled, days, time }, now = new Date()) {
  if (!enabled || days.length === 0) return null;
  for (let i = 0; i <= 7; i++) {
    const day = new Date(now);
    day.setDate(day.getDate() + i);
    const at = atTime(day, time);
    if (days.includes(at.getDay()) && at > now) return at;
  }
  return null;
}

/**
 * Oggi va stampata? Giorno scelto e ora già passata (anche di molto: la cassa
 * può essersi accesa dopo). `since` (ms): un orario già passato quando lo si è
 * scelto non vale per oggi, si comincia dalla volta dopo.
 */
export function runDue({ enabled, days, time, since = 0 }, now = new Date()) {
  const at = atTime(now, time);
  return enabled && days.includes(now.getDay()) && now >= at && at.getTime() >= since;
}

/** "martedì 1 dicembre alle 11:30" */
export function describePrintAt(date) {
  if (!date) return null;
  const weekday = WEEKDAYS.find((w) => w.value === date.getDay())?.name || "";
  const month = date.toLocaleDateString("it-IT", { month: "long" });
  return `${weekday} ${date.getDate()} ${month} alle ${timeText(date.getHours(), date.getMinutes())}`;
}

/** "ogni giorno", "lun, mer, ven", "ogni giorno tranne lun". */
export function daysText(days) {
  const labels = (list) => list.map((w) => w.label.toLowerCase()).join(", ");
  const off = WEEKDAYS.filter((w) => !days.includes(w.value));
  if (off.length === 0) return "ogni giorno";
  if (off.length === 7) return "nessun giorno";
  return off.length <= 2 ? `ogni giorno tranne ${labels(off)}` : labels(WEEKDAYS.filter((w) => days.includes(w.value)));
}
