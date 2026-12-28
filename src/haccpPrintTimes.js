// Giorni e ore della stampa dello stato HACCP alla cassa (haccpPrint.js):
// funzioni pure (il calcolo è in core/printTimes.js), senza Firestore.
import { isValidTime, nextRun, runDue, validDays } from "./core/printTimes.js";

export { WEEKDAYS, dayKey, describePrintAt, isValidTime } from "./core/printTimes.js";

// Chiesti dal locale: alle 11:30 tutti i giorni tranne il lunedì.
export const HACCP_PRINT_DEFAULTS = { enabled: true, days: [2, 3, 4, 5, 6, 0], time: "11:30" };

export function normalizeHaccpPrint(data) {
  const c = { ...HACCP_PRINT_DEFAULTS, ...(data || {}) };
  return {
    enabled: c.enabled === true,
    days: Array.isArray(c.days) ? validDays(c.days) : HACCP_PRINT_DEFAULTS.days,
    time: isValidTime(c.time) ? c.time : HACCP_PRINT_DEFAULTS.time,
  };
}

export const nextPrintAt = (config, now = new Date()) => nextRun(normalizeHaccpPrint(config), now);
/** Il "una volta sola" lo garantisce claimAutoPrintDay (haccpPrint.js). */
export const autoPrintDue = (config, now = new Date()) => runDue(normalizeHaccpPrint(config), now);
