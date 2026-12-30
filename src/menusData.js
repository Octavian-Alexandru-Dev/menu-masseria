// Gli altri menù (menus/{id}, forma e regole in core/menus.js) su Firestore. Il
// principale resta in menuData.js. Un cliente legge un menù solo, dal suo id;
// l'elenco è del personale. Scrive solo chi può cambiare il menù.
import { collection, deleteDoc, doc, onSnapshot, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase-db";
import { MenuEditError } from "./menuEdit";
import { buildMenu, menuIdFor, MAX_MENUS } from "./core/menus.js";

const menuRef = (id) => doc(db, "menus", id);
const read = (snap) => (snap.exists() ? { ...snap.data(), id: snap.id } : null);

/** onChange(menù | null se non c'è, { fromCache }). */
export const subscribeOneMenu = (id, onChange, onError) => onSnapshot(menuRef(id), (snap) => onChange(read(snap), { fromCache: snap.metadata.fromCache }), onError);

/** Tutti, in ordine di nome. */
export const subscribeMenus = (onChange, onError) => onSnapshot(collection(db, "menus"),
  (snap) => onChange(snap.docs.map(read).sort((a, b) => (a.name || "").localeCompare(b.name || "", "it"))), onError);

const readable = (err) => {
  if (err instanceof MenuEditError) return err;
  console.error("[menù] Salvataggio fallito:", err);
  return new Error(err?.code === "permission-denied" ? "Salvataggio non autorizzato: il menù lo cambia un amministratore." : "Salvataggio non riuscito: controlla la connessione e riprova.");
};

/** existing: gli id che ci sono già. → l'id del menù creato */
export async function createMenu({ name, from, fixedPrice, included, coversIncluded }, existing) {
  if (existing.length >= MAX_MENUS) throw new MenuEditError(`Si possono tenere al massimo ${MAX_MENUS} menù: eliminane uno.`);
  try {
    return await runTransaction(db, async (tx) => {
      const taken = [...existing];
      let id = menuIdFor(name, taken);
      // Un collega può averne appena creato uno con lo stesso nome.
      while ((await tx.get(menuRef(id))).exists()) { taken.push(id); id = menuIdFor(name, taken); }
      tx.set(menuRef(id), { ...buildMenu({ name, from, fixedPrice, included, coversIncluded }), createdAt: serverTimestamp() });
      return id;
    });
  } catch (err) { throw readable(err); }
}

/** Una modifica ai piatti (menuEdit.js), sul menù com'è adesso sul server. */
export async function patchOneMenu(id, edit) {
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(menuRef(id));
      if (!snap.exists()) throw new MenuEditError("Questo menù nel frattempo è stato eliminato.");
      tx.set(snap.ref, edit(snap.data()));
    });
  } catch (err) { throw readable(err); }
}

export const deleteMenu = async (id) => { try { await deleteDoc(menuRef(id)); } catch (err) { throw readable(err); } };
