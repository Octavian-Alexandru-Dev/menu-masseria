// Conferme di condizioni d'uso e informativa privacy (collezione
// legalAcceptances, un documento per persona, testo e versione): si aggiungono
// e basta, nessuno le cambia o le toglie dall'app (firestore.rules). Le regole
// su cosa manca stanno in src/core/legal.js.
import { collection, doc, onSnapshot, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import site from "../site.config.js";
import { db, USE_EMULATOR } from "./firebase-db";
import { acceptanceId, buildAcceptance, legalDocuments, legalPlainText, legalReady } from "./core/legal";

// In locale i documenti si provano con dati finti, segnati come bozza.
const DRAFT_DATA = {
  controller: { name: "Ristorante di prova S.r.l.", vatID: "00000000000", address: "Via di Prova 1, 00100 Roma", email: "privacy@example.com" },
  provider: { name: "Fornitore di prova", email: "fornitore@example.com" },
  dataRegion: "Unione europea",
};

export const LEGAL_IS_DRAFT = !legalReady(site.legal);
/** Si mostrano (e si chiedono) solo se approvati; nell'emulatore sempre. */
export const LEGAL_ENABLED = USE_EMULATOR || !LEGAL_IS_DRAFT;
export const DOCUMENTS = LEGAL_ENABLED ? legalDocuments(LEGAL_IS_DRAFT ? DRAFT_DATA : site.legal) : [];

const acceptancesRef = () => collection(db, "legalAcceptances");
// Una conferma conta quando è arrivata al server: solo allora è una prova.
const read = (snap) => snap.docs.filter((d) => !d.metadata.hasPendingWrites).map((d) => d.data());

/** Le conferme di una persona. `known`: false se il server non ha ancora risposto (senza rete). */
export function subscribeMyAcceptances(uid, onChange, onError) {
  return onSnapshot(query(acceptancesRef(), where("uid", "==", uid)), { includeMetadataChanges: true }, (snap) => {
    onChange(read(snap), { known: !snap.metadata.fromCache });
  }, onError);
}

/** Tutte le conferme (solo amministratori). */
export function subscribeAcceptances(onChange, onError) {
  return onSnapshot(acceptancesRef(), (snap) => onChange(read(snap)), onError);
}

async function sha256(text) {
  // L'ambiente di prova si apre dal telefono su http, dove il browser non calcola
  // impronte: lì la conferma è finta come il resto. Sul sito (https) si calcola sempre.
  if (USE_EMULATOR && !globalThis.crypto?.subtle) return "0".repeat(64);
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const SAVE_TIMEOUT = 10_000;

/** Fallisce anche se il server non risponde in tempo (la scrittura resta in coda e parte appena torna la rete). */
export async function acceptDocuments({ uid, name }, documents) {
  const batch = writeBatch(db);
  for (const document of documents) {
    const textHash = await sha256(legalPlainText(document));
    batch.set(doc(acceptancesRef(), acceptanceId(uid, document)), buildAcceptance({ uid, name, document, textHash }, serverTimestamp()));
  }
  await Promise.race([batch.commit(), new Promise((_, reject) => { setTimeout(() => reject(new Error("timeout")), SAVE_TIMEOUT); })]);
}
