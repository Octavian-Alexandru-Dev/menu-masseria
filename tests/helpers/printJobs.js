// Accesso Node-side alla coda di stampa (printJobs, vedi src/printJobs.js)
// sull'emulatore: semina richieste "vecchie" per il test di scadenza, legge
// lo stato di una richiesta e pulisce quelle create dai test.
import { DOCUMENTS_URL } from "./emulatorPorts.js";
import { doc, setDoc, getDoc, updateDoc, collection, query, where, getDocs, deleteDoc, Timestamp } from "firebase/firestore";
import { waiterDb } from "./emulatorApp.js";

export async function seedPrintJob(id, { tableLabel, createdAtMs }) {
  const db = await waiterDb();
  await setDoc(doc(db, "printJobs", id), {
    type: "receipt",
    orderId: null,
    payload: { tableLabel, dateLabel: "", lines: [{ quantity: 1, name: "Voce scaduta", notes: "", totalCents: 100 }], coperto: null, totalCents: 100 },
    status: "pending",
    createdAt: Timestamp.fromMillis(createdAtMs),
    requestedBy: { uid: null, email: null },
    claimedBy: null, claimedAt: null, finishedAt: null, error: null,
  });
}

export async function getPrintJob(id) {
  const db = await waiterDb();
  const snap = await getDoc(doc(db, "printJobs", id));
  return snap.exists() ? snap.data() : null;
}

// Best-effort, come firestore-cleanup.js: non deve mai far fallire un test.
export async function deletePrintJobsByTableLabel(tableLabel) {
  try {
    const db = await waiterDb();
    const snap = await getDocs(query(collection(db, "printJobs"), where("payload.tableLabel", "==", tableLabel)));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (err) {
    console.error(`[test cleanup] Eliminazione stampe "${tableLabel}" fallita:`, err.message || err);
  }
}

// Diagnostica per i test di stampa: stato delle richieste di un tavolo (chi
// le ha prese, quando, con quale esito), da allegare al report quando un
// test fallisce.
export async function describePrintJobsByTableLabel(tableLabel) {
  const db = await waiterDb();
  const snap = await getDocs(query(collection(db, "printJobs"), where("payload.tableLabel", "==", tableLabel)));
  return snap.docs.map((d) => {
    const j = d.data();
    const ms = (ts) => (ts?.toMillis ? ts.toMillis() : null);
    return { id: d.id, type: j.type, status: j.status, claimedBy: j.claimedBy, error: j.error, createdAt: ms(j.createdAt), claimedAt: ms(j.claimedAt), finishedAt: ms(j.finishedAt) };
  });
}

// Come se la cassa avesse provato a stampare e la stampante avesse dato
// errore (nei test del telefono nessuna cassa è accesa).
export async function failPrintJobsByTableLabel(tableLabel, error) {
  const db = await waiterDb();
  const snap = await getDocs(query(collection(db, "printJobs"), where("payload.tableLabel", "==", tableLabel)));
  await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { status: "error", error, claimedBy: "Cassa di test" })));
  return snap.size;
}

// Come se la cassa l'avesse stampata adesso.
export async function markPrintJobsPrintedByTableLabel(tableLabel) {
  const db = await waiterDb();
  const snap = await getDocs(query(collection(db, "printJobs"), where("payload.tableLabel", "==", tableLabel)));
  await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { status: "printed", error: null })));
}

// Stampa dello stato HACCP (src/haccpPrint.js, src/haccpStatus.js).
// Impostazioni come le scrive l'amministratore; il giorno già stampato
// (config/haccpPrintRun) si toglie con l'accesso "owner" dell'emulatore,
// perché le regole lasciano solo "prenotarlo".
const HACCP_PRINT_SEED = { enabled: false, days: [0, 2, 3, 4, 5, 6], time: "11:30" };

export async function setHaccpPrintRemotely(config) {
  const { adminDb } = await import("./emulatorApp.js");
  await setDoc(doc(await adminDb(), "config", "haccpPrint"), { ...HACCP_PRINT_SEED, ...config });
}

export const resetHaccpPrintRemotely = () => setHaccpPrintRemotely(HACCP_PRINT_SEED);

export async function getHaccpPrint() {
  const db = await waiterDb();
  const snap = await getDoc(doc(db, "config", "haccpPrint"));
  return snap.exists() ? snap.data() : null;
}

export async function getHaccpPrintRun() {
  const db = await waiterDb();
  const snap = await getDoc(doc(db, "config", "haccpPrintRun"));
  return snap.exists() ? snap.data() : null;
}

async function deleteBypassingRules(path) {
  const url = `${DOCUMENTS_URL}/${path}`;
  const res = await fetch(url, { method: "DELETE", headers: { Authorization: "Bearer owner" } });
  if (!res.ok && res.status !== 404) throw new Error(`${path}: ${res.status} ${await res.text()}`);
}
export const clearHaccpPrintRunBypassingRules = () => deleteBypassingRules("config/haccpPrintRun");

export async function printJobsOfType(type) {
  const db = await waiterDb();
  const snap = await getDocs(query(collection(db, "printJobs"), where("type", "==", type)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function deletePrintJobsOfType(type) {
  try {
    const db = await waiterDb();
    await Promise.all((await printJobsOfType(type)).map((j) => deleteDoc(doc(db, "printJobs", j.id))));
  } catch (err) {
    console.error(`[test cleanup] Eliminazione stampe "${type}" fallita:`, err.message || err);
  }
}
export const haccpPrintJobs = () => printJobsOfType("haccp");
export const deleteHaccpPrintJobs = () => deletePrintJobsOfType("haccp");

// Stampe automatiche e stampanti registrate (src/core/printSchedules.js,
// src/core/printers.js), come le scrive l'amministratore.
const adminDoc = async (...path) => doc(await (await import("./emulatorApp.js")).adminDb(), ...path);
const dataOf = async (ref) => (await getDoc(ref)).data() || null;
export const setPrintSchedules = async (schedules) => setDoc(await adminDoc("config", "printSchedules"), { schedules });
export const getPrintSchedules = async () => (await dataOf(await adminDoc("config", "printSchedules")))?.schedules || [];
export const setPrinters = async (printers) => setDoc(await adminDoc("config", "printers"), { printers });
export const getPrinters = async () => (await dataOf(await adminDoc("config", "printers")))?.printers || [];
export const getPrintRun = async (id) => dataOf(await adminDoc("printRuns", id));
export async function clearAutoPrints(ids = []) {
  await setPrintSchedules([]);
  await setPrinters([]);
  await Promise.all(["report", "test"].map(deletePrintJobsOfType));
  await Promise.all(ids.map((id) => deleteBypassingRules(`printRuns/${id}`)));
}
