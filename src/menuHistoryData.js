// Lo storico del menù su Firestore (menuHistory, regole in core/menuHistory.js).
// Il menù di ogni versione è un testo JSON: un campo solo, niente indici.
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { db } from "./firebase-db";
import { historyEntries, versionToKeep } from "./core/menuHistory.js";

const MAX_JSON_BYTES = 1_000_000; // il limite di un documento è 1 MiB
const indexRef = () => doc(db, "menuHistory", "index");
const versionRef = (slot) => doc(db, "menuHistory", slot);

/** Dentro una transazione: la lettura, da fare prima di ogni scrittura. */
export const readHistory = async (tx) => (await tx.get(indexRef())).data();

/** Dentro la stessa transazione: conserva `current`, se serve, prima che diventi `next`. */
export function keepVersion(tx, { index, current, next, reason }) {
  const kept = versionToKeep({ index, current, next, reason, now: Date.now() });
  if (!kept) return;
  const json = JSON.stringify(current);
  if (new Blob([json]).size > MAX_JSON_BYTES) {
    console.error("[menu] Versione non conservata: menù troppo grande per lo storico");
    return;
  }
  tx.set(versionRef(kept.entry.slot), { json, at: kept.entry.at });
  tx.set(indexRef(), { entries: kept.entries });
}

/** onChange(elenco delle versioni, dalla più recente). */
export const subscribeMenuHistory = (onChange, onError) => onSnapshot(indexRef(), (snap) => onChange(historyEntries(snap.data())), onError);

/** Il menù di una voce dell'elenco. */
export async function loadMenuVersion({ slot, at }) {
  let saved;
  try {
    saved = (await getDoc(versionRef(slot))).data();
  } catch (err) {
    console.error("[menu] Versione non letta:", err);
    throw new Error("Versione non caricata: controlla la connessione e riprova.");
  }
  // Nel frattempo un altro dispositivo può aver riusato il posto.
  if (!saved || saved.at !== at) throw new Error("Questa versione non c'è più: ne sono arrivate di più recenti.");
  return JSON.parse(saved.json);
}
