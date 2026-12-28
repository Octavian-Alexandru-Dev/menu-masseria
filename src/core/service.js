// Turno di servizio (pranzo o cena) e giorno a cui appartiene. Puro: la data
// la passa chi chiama. Prima delle 5 si sta ancora lavorando alla cena di ieri
// (come le note per la sala, staffNotes.js).
export const SHIFT_BOUNDARY_HOUR = 17;
const DAY_ENDS_AT_HOUR = 5;

export const SERVICES = [{ key: "lunch", label: "Pranzo" }, { key: "dinner", label: "Cena" }];
export const serviceLabel = (key) => SERVICES.find((s) => s.key === key)?.label || "";

const serviceOfHour = (h) => (h >= DAY_ENDS_AT_HOUR && h < SHIFT_BOUNDARY_HOUR ? "lunch" : "dinner");

/** Turno di un orario "HH:MM"; null se l'orario manca (vale per entrambi i turni). */
export function serviceOfTime(time) {
  const m = /^(\d{1,2}):\d{2}$/.exec(time || "");
  return m ? serviceOfHour(Number(m[1])) : null;
}

const pad = (n) => String(n).padStart(2, "0");
export const dayKeyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** { day: "AAAA-MM-GG", service } in cui si sta lavorando adesso. */
export function serviceNow(now = new Date()) {
  const d = new Date(now);
  const service = serviceOfHour(d.getHours());
  if (d.getHours() < DAY_ENDS_AT_HOUR) d.setDate(d.getDate() - 1);
  return { day: dayKeyOf(d), service };
}

export function shiftDay(key, delta) {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + delta);
  return dayKeyOf(d);
}
