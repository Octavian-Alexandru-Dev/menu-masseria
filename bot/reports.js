// I report del menù per Automation-BOT/src/account: dati letti con l'accesso
// di chi li riceve, testi in src/core/emailReports.js.
import { can } from "../src/core/permissions.js";
import { EMAIL_REPORTS, morningReport, weekRanges, weekReport } from "../src/core/emailReports.js";
import { dayRangeIn } from "../src/core/salesStats.js";

const closed = (db, { from, to }, timeZone) => {
  const { start, end } = dayRangeIn(from, to, timeZone);
  return db.query("orders", { where: [["closedAt", ">=", start], ["closedAt", "<=", end]], orderBy: [["closedAt", "asc"]] });
};
const RUN = {
  async mattino({ db, clock: { today } }) {
    const [reservations, requests] = await Promise.all([
      db.query("reservations", { where: [["date", "==", today]] }),
      db.query("customerRequests", { where: [["status", "==", "new"]] }),
    ]);
    return morningReport({ today, reservations, waiting: requests.length });
  },
  async settimana({ db, clock: { today, timeZone } }) {
    const ranges = weekRanges(today);
    const [now, before] = await Promise.all([closed(db, ranges.now, timeZone), closed(db, ranges.before, timeZone)]);
    return weekReport({ today, now, before }, { timeZone });
  },
};
export const reports = Object.fromEntries(Object.entries(EMAIL_REPORTS).map(([key, { permission, ...def }]) => [key, {
  ...def, run: RUN[key], allowed: async ({ db, uid }) => can(await db.get(`staff/${uid}`), permission),
}]));
