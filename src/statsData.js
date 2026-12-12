// Data layer for the statistics Dashboard (src/Stats.jsx): reads closed
// orders from Firestore + all the aggregation (pure, no I/O). Same
// data/UI separation as orders.js and reservationsData.js.
import { query, where, orderBy, limit, startAfter, getDocs, Timestamp } from "firebase/firestore";
import { ordersRef } from "./orders";

// Aggregazioni pure in src/core/salesStats.js (condivise con l'assistente).
export { aggregateOrders, compareAggregates } from "./core/salesStats.js";

/* ============================ TIME RANGES ============================ */

export const PRESETS = ["today", "yesterday", "last7days", "lastMonth", "currentMonth", "currentYear", "custom"];

export const PRESET_LABELS = {
  today: "Oggi",
  yesterday: "Ieri",
  last7days: "Ultimi 7 giorni",
  lastMonth: "Ultimi 30 giorni",
  currentMonth: "Mese corrente",
  currentYear: "Anno corrente",
  custom: "Personalizzato",
};

function startOfDay(d) {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  return r;
}

function endOfDay(d) {
  const r = new Date(d);
  r.setHours(23, 59, 59, 999);
  return r;
}

// Boundaries always in local time (never UTC — same principle as dateKey()
// in reservationsData.js): an evening shift crossing UTC midnight but not
// local midnight must not end up in the wrong day.
export function resolvePresetRange(preset, { customStart, customEnd } = {}) {
  const now = new Date();
  switch (preset) {
    case "today":
      return { start: startOfDay(now), end: endOfDay(now) };
    case "yesterday": {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return { start: startOfDay(y), end: endOfDay(y) };
    }
    case "last7days": {
      const from = new Date(now);
      from.setDate(from.getDate() - 6);
      return { start: startOfDay(from), end: endOfDay(now) };
    }
    case "lastMonth": {
      const from = new Date(now);
      from.setDate(from.getDate() - 29);
      return { start: startOfDay(from), end: endOfDay(now) };
    }
    case "currentMonth":
      return { start: startOfDay(new Date(now.getFullYear(), now.getMonth(), 1)), end: endOfDay(now) };
    case "currentYear":
      return { start: startOfDay(new Date(now.getFullYear(), 0, 1)), end: endOfDay(now) };
    case "custom":
      return {
        start: startOfDay(customStart ? new Date(customStart) : now),
        end: endOfDay(customEnd ? new Date(customEnd) : now),
      };
    default:
      return { start: startOfDay(now), end: endOfDay(now) };
  }
}

// The immediately preceding range, same duration (in days) as the given
// range — default for "Periodo A" when period comparison is enabled.
export function previousEquivalentRange(start, end) {
  const durationMs = end.getTime() - start.getTime();
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs);
  return { start: startOfDay(prevStart), end: endOfDay(prevEnd) };
}

/* ============================== DATA READS ============================== */

// Orders closed or auto-closed with closedAt in [start, end] (inclusive). An
// "open" order has closedAt: null, which Firestore never matches against a
// >=/<= filter on a Timestamp, so no explicit status filter is needed.
// closedAt >= / closedAt <= / orderBy(closedAt) all stay on the SAME field →
// no composite index needed (same principle as
// subscribeShiftClosedOrders/loadClosedOrdersPage in orders.js).
// Internal safety pagination for very wide ranges: unnecessary at current
// volume (a few dozen orders/day) but avoids having to rewrite the function
// if volume grows a lot.
const RANGE_PAGE_SIZE = 500;

export async function fetchClosedOrdersInRange(start, end) {
  const startTs = Timestamp.fromDate(start);
  const endTs = Timestamp.fromDate(end);
  let cursor = null;
  const all = [];
  for (;;) {
    const clauses = [
      where("closedAt", ">=", startTs),
      where("closedAt", "<=", endTs),
      orderBy("closedAt", "asc"),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(RANGE_PAGE_SIZE),
    ];
    const snap = await getDocs(query(ordersRef(), ...clauses));
    const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    all.push(...docs);
    if (docs.length < RANGE_PAGE_SIZE) break;
    cursor = docs[docs.length - 1].closedAt;
  }
  return all;
}
