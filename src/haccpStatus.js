// Scontrino "Stato dei registri HACCP": la stazione di stampa della cassa
// (PrintStation.jsx, stampe `type: "haccp"`) legge i registri dell'HACCP
// (stesso database, collezioni dell'HACCP) e li riassume con lo stesso
// calcolo e la stessa impaginazione dell'anteprima nell'app HACCP (copie
// in src/haccp/). Si legge al momento della stampa: lo scontrino ha i dati
// di quell'istante.
//
// L'account della cassa deve avere nell'HACCP il ruolo "cassa" (sola
// lettura): haccpStaff/{uid} con role "cassa", creato dalla console.
// Senza, le letture sono negate e la stampa finisce in errore con la
// spiegazione (haccpReadError).
//
// Caricato solo dalla stazione di stampa (import dinamico): mai nel bundle
// del menù pubblico.
import { collection, doc, getDoc, getDocs, query, where, Timestamp } from "firebase/firestore";
import { db } from "./firebase-db";
import { buildSchedule, effectiveControls, startOfMonth, startOfWeek } from "./haccp/schedule.js";
import { allRegisters } from "./haccp/registers.js";
import { reportWindowStart, buildStatusReport, buildStatusReceipt } from "./haccp/statusReport.js";
import { HACCP_URL } from "./haccpLink";

const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

async function loadHaccpReport(now = new Date()) {
  const since = Timestamp.fromDate(reportWindowStart(now));
  const sinceQuery = (name) => getDocs(query(collection(db, name), where("recordedAt", ">=", since)));
  const [planSnap, modulesSnap, equipment, cleaningTasks, tempLogs, cleaningLogs, entries, openNc] = await Promise.all([
    getDoc(doc(db, "settings", "plan")),
    getDoc(doc(db, "settings", "modules")),
    getDocs(collection(db, "equipment")).then(docs),
    getDocs(collection(db, "cleaningTasks")).then(docs),
    sinceQuery("temperatureLogs").then(docs),
    sinceQuery("cleaningLogs").then(docs),
    sinceQuery("registerEntries").then(docs),
    getDocs(query(collection(db, "registerEntries"), where("registerType", "==", "nonconformita"), where("values.status", "==", "aperta"))).then(docs),
  ]);
  const planDoc = planSnap.exists() ? planSnap.data() : null;
  const modules = modulesSnap.exists() ? modulesSnap.data() : {};
  const customLabels = Object.fromEntries(allRegisters(planDoc?.plan?.customRegisters || []).map((r) => [r.id, r.label]));
  const { controls } = effectiveControls(planDoc, cleaningTasks);
  const enabled = controls.filter((c) => ["temperature", "pulizie"].includes(c.register) || modules[c.register] !== false);
  const report = buildStatusReport({ controls: enabled, equipment, tempLogs, cleaningLogs, entries, openNc, customLabels, now });
  return { report, planDoc };
}

export async function loadHaccpStatusLines(now = new Date()) {
  const { report, planDoc } = await loadHaccpReport(now);
  return buildStatusReceipt(report, {
    establishment: planDoc?.plan?.establishment?.name || "",
    appUrl: new URL(HACCP_URL).host,
  });
}

/** Quanti registri/non conformità HACCP risultano mancanti o aperti in questo momento (per le automazioni). */
export async function loadHaccpMissingCount(now = new Date()) {
  const { report } = await loadHaccpReport(now);
  return (report.missing7?.length || 0) + (report.openNc?.length || 0) + (report.stalled?.length || 0);
}

// Le pulizie di oggi dal piano dell'HACCP (stampe automatiche, dailyReportsData.js):
// quelle del giorno, momento per momento, e quelle della settimana e del mese
// non ancora fatte. [{ label, items }]
export async function loadCleaningSections(now = new Date()) {
  const since = Timestamp.fromDate(new Date(Math.min(startOfWeek(now), startOfMonth(now))));
  const [planSnap, tasks, cleaningLogs] = await Promise.all([
    getDoc(doc(db, "settings", "plan")),
    getDocs(collection(db, "cleaningTasks")).then(docs),
    getDocs(query(collection(db, "cleaningLogs"), where("recordedAt", ">=", since))).then(docs),
  ]);
  const { controls } = effectiveControls(planSnap.exists() ? planSnap.data() : null, tasks);
  const { sections } = buildSchedule({ controls: controls.filter((c) => c.register === "pulizie"), equipment: [], cleaningLogs, now });
  return sections.map((s) => ({ label: s.label, items: s.items.filter((i) => i.period === "giorno" || i.status !== "fatto") }));
}

// Messaggio d'errore della stampa, comprensibile alla cassa.
export function haccpReadError(err) {
  if (err?.code === "permission-denied") {
    return "La cassa non può leggere i registri HACCP: nell'HACCP l'account della cassa deve avere il ruolo «cassa».";
  }
  return `Registri HACCP non letti: ${err?.message || String(err)}`;
}

// La mucca dello scontrino, nel formato a 1 bit della stampante.
export async function cowBitmap(mood, toMono) {
  const { drawCow } = await import("./haccp/receiptCow.js");
  const canvas = drawCow(mood);
  const { width, height } = canvas;
  const rgba = canvas.getContext("2d").getImageData(0, 0, width, height).data;
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = rgba[i * 4];
  return toMono(gray, width, height);
}
