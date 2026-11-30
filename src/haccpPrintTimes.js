// Giorni e ore della stampa dello stato HACCP alla cassa (haccpPrint.js):
// funzioni pure, senza Firestore, così i test le provano in Node.

// Ordine della settimana italiana; value = Date.getDay() (0 = domenica).
export const WEEKDAYS = [
  { value: 1, label: "Lun", name: "lunedì" },
  { value: 2, label: "Mar", name: "martedì" },
  { value: 3, label: "Mer", name: "mercoledì" },
  { value: 4, label: "Gio", name: "giovedì" },
  { value: 5, label: "Ven", name: "venerdì" },
  { value: 6, label: "Sab", name: "sabato" },
  { value: 0, label: "Dom", name: "domenica" },
];

// Chiesti dal locale: alle 11:30 tutti i giorni tranne il lunedì.
export const HACCP_PRINT_DEFAULTS = { enabled: true, days: [2, 3, 4, 5, 6, 0], time: "11:30" };

export function isValidTime(time) {
  return typeof time === "string" && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time);
}

export function normalizeHaccpPrint(data) {
  const c = { ...HACCP_PRINT_DEFAULTS, ...(data || {}) };
  return {
    enabled: c.enabled === true,
    days: Array.isArray(c.days) ? c.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : HACCP_PRINT_DEFAULTS.days,
    time: isValidTime(c.time) ? c.time : HACCP_PRINT_DEFAULTS.time,
  };
}

const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function atTime(date, time) {
  const [h, m] = time.split(":").map(Number);
  const d = new Date(date);
  d.setHours(h, m, 0, 0);
  return d;
}

// Prossima stampa automatica dopo `now` (Date), o null se è spenta o
// senza giorni.
export function nextPrintAt(config, now = new Date()) {
  const c = normalizeHaccpPrint(config);
  if (!c.enabled || c.days.length === 0) return null;
  for (let i = 0; i <= 7; i++) {
    const day = new Date(now);
    day.setDate(day.getDate() + i);
    const at = atTime(day, c.time);
    if (c.days.includes(at.getDay()) && at > now) return at;
  }
  return null;
}

// Oggi va stampato? Giorno scelto e ora già passata (anche di molto: la
// cassa può essersi accesa dopo). Il "una volta sola" lo garantisce
// claimAutoPrintDay (haccpPrint.js).
export function autoPrintDue(config, now = new Date()) {
  const c = normalizeHaccpPrint(config);
  return c.enabled && c.days.includes(now.getDay()) && now >= atTime(now, c.time);
}

// "martedì 1 dicembre alle 11:30"
export function describePrintAt(date) {
  if (!date) return null;
  const weekday = WEEKDAYS.find((w) => w.value === date.getDay())?.name || "";
  const month = date.toLocaleDateString("it-IT", { month: "long" });
  return `${weekday} ${date.getDate()} ${month} alle ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
