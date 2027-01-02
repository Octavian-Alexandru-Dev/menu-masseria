// The menu on screen: loads it (with retries on a weak connection), follows it
// live, and saves the edits made from the staff area. Reads and writes are in
// menuData.js, the rules of an edit in core/menuEdit.js.
import { useState, useEffect, useCallback } from "react";
import { storageResponds, restartWithoutStorage } from "./browserStorage";
import { subscribeMenu, writeMenu } from "./menuData";
import { MenuEditError } from "./menuEdit";

const LOAD_ATTEMPT_TIMEOUT_MS = 5000; // timeout for each attempt
const STORAGE_CHECK_AFTER_MS = 2500; // nothing yet: is the browser's storage hung?
export const MAX_LOAD_ATTEMPTS = 3; // number of automatic retries before the final message

/**
 * enabled: false = don't open any connection (print preview).
 * → { menu, menuMissing (it doesn't exist on the server, not just slow),
 *     loadNotice, loadAttempt, patchMenu(edit), restoreMenu(data) }
 */
export function useMenu({ enabled = true } = {}) {
  const [menu, setMenu] = useState(null);
  const [loadNotice, setLoadNotice] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(1);
  const [menuMissing, setMenuMissing] = useState(false);

  useEffect(() => {
    if (!enabled) return undefined;

    let cancelled = false;
    let unsubscribe = () => {};
    let timeoutId = null;
    let anyAnswer = false;

    // No answer at all, not even from the local cache: if it's the browser's
    // IndexedDB that hangs, retrying is useless — reload without it.
    const storageCheckId = setTimeout(async () => {
      if (anyAnswer || await storageResponds() || anyAnswer || cancelled) return;
      console.warn("[menu] IndexedDB non risponde: ricarico senza cache locale.");
      restartWithoutStorage();
    }, STORAGE_CHECK_AFTER_MS);

    // Each attempt opens its own onSnapshot subscription with a dedicated
    // timeout: if it expires with no data, it closes the subscription and
    // opens a new one (up to MAX_LOAD_ATTEMPTS times). Only after the last
    // failed attempt do we show the explicit message with a manual reload.
    const subscribe = (attempt) => {
      let gotAnyData = false;
      setLoadAttempt(attempt);

      timeoutId = setTimeout(() => {
        if (gotAnyData || cancelled) return;
        if (attempt < MAX_LOAD_ATTEMPTS) {
          unsubscribe();
          subscribe(attempt + 1);
        } else if (!anyAnswer && restartWithoutStorage()) {
          // Without a connection Firestore still answers from its cache: total
          // silence means its storage is stuck, whatever the check above said.
        } else {
          // The last subscription stays open: the menu appears by itself if the connection returns.
          setLoadNotice("Connessione lenta: il menù non è ancora arrivato dopo diversi tentativi. Verifica la connessione, oppure ricarica la pagina.");
        }
      }, LOAD_ATTEMPT_TIMEOUT_MS);

      unsubscribe = subscribeMenu(
        (loaded, { fromCache }) => {
          anyAnswer = true;
          // Offline with nothing saved on this device: not an answer from the server.
          if (!loaded && fromCache) return;
          gotAnyData = true;
          clearTimeout(timeoutId);
          if (loaded) {
            // Every device follows the saved menu live: a price or a dish
            // changed from another device shows up without reloading.
            setMenu(loaded);
            setMenuMissing(false);
            setLoadNotice(null);
          } else {
            // First-time setup, or a restored database: an admin creates the
            // menu from a JSON backup (staff area → MenuBootstrap in
            // settings/BackupPanel.jsx). No point retrying in this case.
            setMenuMissing(true);
            setLoadNotice("Nessun menù trovato su Firestore. Accedi come amministratore per crearne uno (es. importando un backup JSON).");
          }
        },
        (err) => {
          clearTimeout(timeoutId);
          console.error(`[menu] onSnapshot error (tentativo ${attempt}/${MAX_LOAD_ATTEMPTS}):`, err);
          if (cancelled) return;
          if (attempt < MAX_LOAD_ATTEMPTS) {
            unsubscribe();
            subscribe(attempt + 1);
          } else {
            setLoadNotice("Impossibile contattare il server dopo diversi tentativi. Verifica la connessione e riprova.");
          }
        }
      );
    };

    subscribe(1);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      clearTimeout(storageCheckId);
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One edit from the menu editor (TillMenu.jsx / MenuSettings.jsx, edits
  // from menuEdit.js), saved at once: applied to the menu as it is on the
  // server right now — not to this device's copy, which may be hours old —
  // then to the copy on screen. Rejects with a readable message.
  const patchMenu = useCallback(async (edit) => {
    await writeMenu((current) => {
      if (!current) throw new MenuEditError("Il menù non esiste ancora: crealo da un backup.");
      return edit(current);
    });
    setMenu((prev) => {
      if (!prev) return prev;
      try { return edit(prev); } catch { return prev; } // stale copy: the live update brings the saved one
    });
  }, []);

  // Restoring a JSON backup (menuBackup.js): replaces the whole menu, also
  // creating it when the document doesn't exist yet.
  const restoreMenu = useCallback(async (data) => {
    await writeMenu(() => data, { reason: "restore" });
    setMenu(data);
  }, []);

  return { menu, menuMissing, loadNotice, loadAttempt, patchMenu, restoreMenu };
}
