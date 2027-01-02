// Automazioni eseguite dalla Cassa (core/automations.js) su Firestore:
//  - config/automations: elenco delle regole (scrive un amministratore, legge il personale)
//  - automationRuns/{id}: ultimo slot valutato/eseguito (transazione atomica:
//    anche con più casse accese, un'automazione non parte mai due volte).
import { addDoc, collection, doc, getDoc, getDocs, onSnapshot, query, runTransaction, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "./firebase-db";
import { MENU_DOC_PATH } from "./shared";
import { ordersRef } from "./orders";
import { dayKeyOf } from "./core/service.js";
import {
  automationNeeds, automationSlotKey, buildNoticeTicketPayload, evaluateAutomation,
  normalizeAutomations, withAutomation, withoutAutomation,
} from "./core/automations.js";
import { newPrintJob, PRINT_JOBS_COLLECTION } from "./printJobs";
import { saveStaffNote } from "./staffNotesData";
import { writeMenu } from "./menuData";

const automationsRef = () => doc(db, "config", "automations");
const runsRef = () => collection(db, "automationRuns");
const runRef = (id) => doc(db, "automationRuns", id);

export function subscribeAutomations(onChange, onError) {
  return onSnapshot(automationsRef(), (snap) => onChange(normalizeAutomations(snap.exists() ? snap.data() : null)), onError);
}

export function subscribeAutomationRuns(onChange, onError) {
  return onSnapshot(runsRef(), (snap) => {
    const map = {};
    for (const d of snap.docs) map[d.id] = { id: d.id, ...d.data() };
    onChange(map);
  }, onError);
}

const change = (edit) => runTransaction(db, async (tx) => {
  const snap = await tx.get(automationsRef());
  tx.set(automationsRef(), { automations: edit(normalizeAutomations(snap.exists() ? snap.data() : null)) });
});

export const saveAutomation = (automation) => change((list) => withAutomation(list, automation));
export const removeAutomation = (id) => change((list) => withoutAutomation(list, id));
export const toggleAutomation = (id, enabled) => change((list) => list.map((a) => (a.id === id ? { ...a, enabled: Boolean(enabled) } : a)));

const docsOf = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

/** Carica solo i dati necessari a valutare le automazioni indicate. */
export async function loadAutomationSnapshot(automations, now = new Date()) {
  const needs = automationNeeds(automations);
  const today = dayKeyOf(now);
  const snapshot = {};
  await Promise.all(needs.map(async (key) => {
    if (key === "reservations") {
      snapshot.reservations = docsOf(await getDocs(query(collection(db, "reservations"), where("date", "==", today))));
    } else if (key === "orders") {
      snapshot.orders = docsOf(await getDocs(query(ordersRef(), where("status", "==", "open"))));
    } else if (key === "menu") {
      const snap = await getDoc(doc(db, ...MENU_DOC_PATH));
      snapshot.menu = snap.exists() ? snap.data() : null;
    } else if (key === "haccp") {
      try {
        const { loadHaccpMissingCount } = await import("./haccpStatus");
        snapshot.haccpMissingCount = await loadHaccpMissingCount(now);
      } catch (err) {
        console.error("[automazioni] Lettura HACCP non riuscita:", err);
        snapshot.haccpMissingCount = 0;
        snapshot.haccpError = err?.code === "permission-denied"
          ? "La cassa non ha il ruolo «cassa» per leggere i registri HACCP."
          : "Registri HACCP non raggiungibili.";
      }
    }
  }));
  return snapshot;
}

/** Valuta un'automazione sui dati veri di questo momento, senza eseguire azioni. */
export async function previewAutomationRun(automation, now = new Date()) {
  const snapshot = await loadAutomationSnapshot([automation], now);
  return { ...evaluateAutomation(automation, snapshot, now), haccpError: snapshot.haccpError || null };
}

async function runSingleAction(act, now) {
  if (act.type === "staff_note") {
    await saveStaffNote({ text: act.renderedText, onlyToday: act.onlyToday !== false, authorName: "Automazione cassa" });
    return;
  }
  if (act.type === "print_notice") {
    await addDoc(collection(db, PRINT_JOBS_COLLECTION), newPrintJob(
      "notice",
      buildNoticeTicketPayload({ title: act.renderedTitle, text: act.renderedText }, now),
      { auto: true, printerId: act.printerId || "" },
    ));
    return;
  }
  if (act.type === "print_report") {
    await addDoc(collection(db, PRINT_JOBS_COLLECTION), newPrintJob(
      "report",
      { name: "Automazione", reports: [act.report], tasks: [] },
      { auto: true, printerId: act.printerId || "" },
    ));
    return;
  }
  if (act.type === "print_haccp") {
    await addDoc(collection(db, PRINT_JOBS_COLLECTION), newPrintJob("haccp", null, { auto: true }));
    return;
  }
  if (act.type === "switch_menu") {
    const until = act.onlyToday ? dayKeyOf(now) : "";
    await writeMenu((cur) => ({
      ...(cur || {}),
      menuPlan: { ...(cur?.menuPlan || {}), now: act.menuId === "main" ? null : { id: act.menuId, until } },
    }), { reason: null }); // ogni giorno da sola: riempirebbe lo storico
  }
}

function summarizeEval(ev, executed) {
  if (!executed) return "Condizioni non verificate";
  const count = ev.renderedActions.length;
  return `Eseguite ${count} ${count === 1 ? "azione" : "azioni"}`;
}

/**
 * Esegue un'automazione (automaticamente dalla Cassa o a mano con `force: true`).
 * Quando `!force`, la transazione su `automationRuns/{id}` garantisce che una
 * sola cassa esegua quello slot.
 */
export async function executeAutomation(automation, { now = new Date(), snapshot = null, force = false } = {}) {
  const slot = force ? `manual-${Date.now()}` : automationSlotKey(automation, now);
  const data = snapshot || await loadAutomationSnapshot([automation], now);
  const ev = evaluateAutomation(automation, data, now);
  const shouldRun = force || ev.matched;

  if (!force) {
    const won = await runTransaction(db, async (tx) => {
      const existing = await tx.get(runRef(automation.id));
      if (existing.exists() && existing.data().slot === slot) return false;
      tx.set(runRef(automation.id), {
        slot,
        status: shouldRun ? "ran" : "skipped",
        summary: summarizeEval(ev, shouldRun).slice(0, 300),
        actionsCount: shouldRun ? ev.renderedActions.length : 0,
        error: null,
        at: serverTimestamp(),
      });
      return true;
    });
    if (!won) return { claimed: false, evaluation: ev };
  }

  if (!shouldRun) return { claimed: true, ran: false, evaluation: ev };

  let failed = null;
  let ranCount = 0;
  for (const act of ev.renderedActions) {
    try {
      await runSingleAction(act, now);
      ranCount += 1;
    } catch (err) {
      console.error(`[automazioni] Azione «${act.type}» di «${automation.name}» fallita:`, err);
      failed = err?.message || "Azione non riuscita.";
    }
  }

  await setDoc(runRef(automation.id), {
    slot: slot.slice(0, 40),
    status: failed ? "error" : "ran",
    summary: (failed ? `Completate ${ranCount}/${ev.renderedActions.length} azioni` : summarizeEval(ev, true)).slice(0, 300),
    actionsCount: ranCount,
    error: failed ? failed.slice(0, 300) : null,
    at: serverTimestamp(),
  }).catch((err) => console.error("[automazioni] Registrazione esito fallita:", err));

  return { claimed: true, ran: true, ranCount, error: failed, evaluation: ev };
}
