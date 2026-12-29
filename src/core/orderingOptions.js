// How this restaurant takes orders and bookings: options saved on the menu
// document (so they travel with its JSON backup) and changed in Impostazioni
// > Ordini e prenotazioni. Nothing about a specific restaurant belongs in the
// code: here are only the values used until someone sets their own.
//
//   menu.quickDiscounts    number[]  percentages offered in the line editor
//   menu.reservationSlots  { lunch: { from, to }, dinner: { from, to }, stepMinutes }
//                          times offered when booking; from/to "" = no service
//   menu.voiceCommands    boolean   the "speak" button on phones (missing = yes)
//   item.repeatable        boolean   shown in "Ripeti" once sent (missing = no)
// Pure functions.
export const DEFAULT_DISCOUNTS = [10, 20, 50];
export const DEFAULT_RESERVATION_SLOTS = {
  lunch: { from: "12:30", to: "14:30" },
  dinner: { from: "20:00", to: "22:30" },
  stepMinutes: 15,
};

/** Text typed by the admin ("10, 20, 50") → percentages; null if something isn't one (1–99). */
export function parseDiscounts(text) {
  const parts = String(text || "").split(/[,;\s%]+/).filter(Boolean);
  const values = parts.map(Number);
  if (values.some((v) => !Number.isInteger(v) || v < 1 || v > 99)) return null;
  return [...new Set(values)].sort((a, b) => a - b);
}

export const quickDiscounts = (menu) => (Array.isArray(menu?.quickDiscounts) ? menu.quickDiscounts : DEFAULT_DISCOUNTS);

const minutes = (time) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** "12:30" to "14:30" every 15 minutes; past midnight ("22:00"–"00:30") too. */
export function slotTimes({ from, to } = {}, step = 15) {
  const start = minutes(from);
  let end = minutes(to);
  if (start == null || end == null || !(step > 0)) return [];
  if (end < start) end += 24 * 60;
  const out = [];
  for (let m = start; m <= end; m += step) out.push(`${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  return out;
}

export const reservationSlotSettings = (menu) => ({ ...DEFAULT_RESERVATION_SLOTS, ...(menu?.reservationSlots || {}) });

/** { lunch: ["12:30", …], dinner: [...] } for the booking form. */
export function reservationSlots(menu) {
  const s = reservationSlotSettings(menu);
  return { lunch: slotTimes(s.lunch, s.stepMinutes), dinner: slotTimes(s.dinner, s.stepMinutes) };
}

/** The browser's speech recognition sends the audio to its maker: it can be switched off. */
export const voiceCommandsOn = (menu) => menu?.voiceCommands !== false;

export const isRepeatable = (item) => item?.repeatable === true;
/** A new dish starts like the rest of its category (as for "In comanda"). */
export const defaultRepeatableForCategory = (category) => (category?.items || []).some(isRepeatable);
