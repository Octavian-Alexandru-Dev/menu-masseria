// I dati dei fogli delle stampe automatiche (core/dailyReports.js), letti dalla
// cassa quando stampa. Un dato nuovo è una voce di SOURCES. Caricato solo dalla
// stazione di stampa (import dinamico).
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "./firebase-db";
import { failedReport, reportByKey } from "./core/dailyReports.js";
import { normalizePlan } from "./core/floorPlan.js";
import { monthRange } from "./core/monthPrint.js";
import { dayKeyOf } from "./core/service.js";
import { ordersRef } from "./orders";
import { MENU_DOC_PATH } from "./shared";

const list = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const one = async (...path) => { const snap = await getDoc(doc(db, ...path)); return snap.exists() ? snap.data() : null; };

const SOURCES = {
  reservations: async (now) => { const { from, to } = monthRange(now); return list(await getDocs(query(collection(db, "reservations"), where("date", ">=", from), where("date", "<=", to)))); },
  orders: async () => list(await getDocs(query(ordersRef(), where("status", "==", "open")))),
  plan: async () => normalizePlan(await one("config", "floorPlan")),
  floorDay: (now) => one("floorDays", dayKeyOf(now)),
  menu: () => one(...MENU_DOC_PATH),
  cleaning: async (now) => (await import("./haccpStatus")).loadCleaningSections(now),
};

async function errorText(err) {
  if (err?.code === "permission-denied") return (await import("./haccpStatus")).haccpReadError(err);
  return "Dati non letti: controlla la connessione della cassa e ristampa.";
}

/** Gli scontrini di una stampa automatica: { reports, tasks } → [{ ticket, payload }]. */
export async function loadReportTickets({ reports, tasks }, now = new Date()) {
  const loading = {};
  const load = (key) => (loading[key] = loading[key] || SOURCES[key](now));
  const tickets = await Promise.all(reports.map(reportByKey).filter(Boolean).map(async (report) => {
    try {
      const data = Object.fromEntries(await Promise.all(report.needs.map(async (key) => [key, await load(key)])));
      return report.build(data, { now, tasks: tasks || [] });
    } catch (err) {
      console.error(`[print] «${report.label}» non preparato:`, err);
      return [failedReport(report, await errorText(err), now)];
    }
  }));
  return tickets.flat();
}
