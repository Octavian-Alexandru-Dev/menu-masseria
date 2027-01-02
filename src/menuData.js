// The menu document on Firestore (menu/data): reading it live and saving it.
// Firebase Authentication is loaded only when something is saved: the public
// menu never downloads it.
import { doc, onSnapshot, runTransaction } from "firebase/firestore";
import { db } from "./firebase-db";
import { MenuEditError } from "./menuEdit";
import { keepVersion, readHistory } from "./menuHistoryData";
import { MENU_DOC_PATH } from "./shared";

const SAVE_TIMEOUT_MS = 8000;
const MAX_MENU_BYTES = 900_000; // Firestore's document limit is 1 MiB

const menuRef = () => doc(db, ...MENU_DOC_PATH);

/** onChange(menu | null if it doesn't exist, { fromCache }) at every change. */
export function subscribeMenu(onChange, onError) {
  return onSnapshot(menuRef(), (snap) => {
    const menu = snap.exists() ? snap.data() : null;
    if (menu?.theme === "cirò") menu.theme = "ciro"; // as saved by an old version
    onChange(menu, { fromCache: snap.metadata.fromCache });
  }, onError);
}

/** onChange(true: il server conferma che il menù è quello di adesso · false: è solo la copia sul telefono). */
export const subscribeMenuConfirmed = (onChange) => onSnapshot(menuRef(), { includeMetadataChanges: true },
  (snap) => onChange(!snap.metadata.fromCache), (err) => console.warn("[menù] Data non verificata:", err));

// Writes the menu document in a transaction, with a timeout and readable
// errors. build(current | null) → the new menu (current is null when the
// document doesn't exist yet). The menu as it was goes into the history in the
// same transaction (core/menuHistory.js); reason: "edit" | "restore", or null to
// leave the history alone (what the till does by itself).
export async function writeMenu(build, { reason = "edit" } = {}) {
  const { auth } = await import("./firebase-auth");
  if (!auth.currentUser) throw new Error("Sessione scaduta: accedi di nuovo e riprova.");
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error("Nessuna risposta dal server: la modifica potrebbe essere salvata lo stesso. Controlla la connessione e guarda il menù prima di riprovare.")), SAVE_TIMEOUT_MS);
  });
  try {
    await Promise.race([
      runTransaction(db, async (tx) => {
        const ref = menuRef();
        const snap = await tx.get(ref);
        const current = snap.exists() ? snap.data() : null;
        const index = reason ? await readHistory(tx) : null;
        const next = build(current);
        if (new Blob([JSON.stringify(next)]).size > MAX_MENU_BYTES) {
          throw new MenuEditError("I dati del menù sono troppo grandi per essere salvati (le foto vanno caricate, non incollate nel testo).");
        }
        if (reason) keepVersion(tx, { index, current, next, reason });
        tx.set(ref, next);
      }),
      timeout,
    ]);
  } catch (err) {
    console.error("[menu] Salvataggio del menù fallito:", err);
    if (err instanceof MenuEditError) throw err;
    if (err?.code === "permission-denied") throw new Error("Salvataggio non autorizzato: l'account non può modificare il menù.");
    if (err?.message?.startsWith("Nessuna risposta")) throw err;
    // Only a real connection problem is reported as one: anything else
    // (e.g. data Firestore refuses) would send people chasing the wifi.
    if (err?.code === "unavailable" || err?.code === "deadline-exceeded") {
      throw new Error("Salvataggio non riuscito: controlla la connessione e riprova.");
    }
    throw new Error("Salvataggio non riuscito per un errore imprevisto. Riprova; se si ripete, scarica un backup e segnala il problema.");
  } finally {
    clearTimeout(timeoutId);
  }
}
