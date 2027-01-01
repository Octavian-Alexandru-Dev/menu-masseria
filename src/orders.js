// Firestore helpers for table orders (Sala on phone and till, history,
// statistics). See docs/comande-camerieri.md for the full data model.
//
// File loaded ONLY by the staff areas (lazy-loaded), never by the public
// site.
import {
  collection, doc, addDoc, updateDoc, deleteDoc, getDocs, onSnapshot, query, where,
  orderBy, limit, startAfter, writeBatch, runTransaction,
  arrayUnion, deleteField, serverTimestamp, Timestamp,
} from "firebase/firestore";
import { db } from "./firebase-db";
import { serverNow } from "./firebase-auth";
import { buildOrderLine as buildOrderLineCore } from "./core/orderLine.js";
import { buildOpenOrder } from "./core/openOrder.js";
import { anonymousOrder, FORGOTTEN_WAITER, orderExpired, orderExpiry, retentionStart, staffNameDates } from "./core/retention.js";
import { updateAll } from "./firestoreBatch";

export const ORDERS_COLLECTION = "orders";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export function ordersRef() {
  return collection(db, ORDERS_COLLECTION);
}

export function orderRef(orderId) {
  return doc(db, ORDERS_COLLECTION, orderId);
}

// Realtime subscription to all open orders (status "open"), used by both the
// waiter and kitchen areas. includeMetadataChanges:true is required because
// the "sending in progress" indicator (§7 of the doc) relies on each
// document's hasPendingWrites metadata, which otherwise wouldn't re-trigger
// the listener when the write is confirmed.
export function subscribeOpenOrders(onChange, onError) {
  const q = query(ordersRef(), where("status", "==", "open"));
  return onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
    const orders = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
      _hasPendingWrites: d.metadata.hasPendingWrites,
    }));
    onChange(orders);
  }, onError);
}

// Orders closed (manually or automatically) during the current service
// shift: unlike the history, these stay visible in the dining room without
// switching screens, and in realtime — another waiter sees them disappear
// from the open tables and show up here as soon as they're closed. closedAt
// >= shift start + orderBy on the same field: no composite index needed.
export function subscribeShiftClosedOrders(sinceDate, onChange, onError) {
  const q = query(
    ordersRef(),
    where("closedAt", ">=", Timestamp.fromDate(sinceDate)),
    orderBy("closedAt", "desc")
  );
  return onSnapshot(q, (snap) => {
    onChange(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }, onError);
}

// The cover charge (adults/children) is fixed when the table is opened, as a
// snapshot from the menu — if the price changes later in Gestione menù,
// orders already open or in the history stay consistent with what was
// actually charged that day.
export async function openOrder({ tableNumber, tables, tableName, adults, children, notes, waiterUid, waiterName, coperto }) {
  return addDoc(ordersRef(), buildOpenOrder({ tableNumber, tables, tableName, adults, children, notes, waiterUid, waiterName, coperto }, serverTimestamp()));
}

// Adds lines to an already-open order. Each line arrives already complete
// (snapshot of name/price/category, notes, quantity — see buildOrderLine).
export async function sendOrderLines(orderId, lines) {
  return updateDoc(orderRef(orderId), { items: arrayUnion(...lines) });
}

// A line's "course" is no longer a manual choice by the waiter (a source of
// errors: e.g. a dish added by mistake under "Drinks"), but the menu
// category the dish actually belongs to — categoryId/Name are a snapshot at
// send time, consistent with name/price.
//
// cost: the dish's internal cost (src/menuCosts.js), snapshotted here for
// the same reason as the price — if the cost changes later, the historical
// margin stays correct. null when the dish has no configured cost (or for
// orders sent before this field existed) — the statistics Dashboard excludes
// those lines from the margin instead of treating them as zero margin, and
// reports how much of the revenue has no known cost.
//
// Forma della riga in src/core/orderLine.js (condivisa con l'assistente);
// qui l'ora d'invio è quella del dispositivo (arrayUnion non accetta
// serverTimestamp() negli elementi), buona per l'ordinamento a video.
export function buildOrderLine(fields) {
  return buildOrderLineCore(fields, Timestamp.now());
}

// Changes the covers for an already-open table (people arriving/leaving
// after opening — not only at creation time).
export async function updateCovers(orderId, { adults, children }) {
  return updateDoc(orderRef(orderId), { covers: { adults: adults || 0, children: children || 0 } });
}

// expireAt: dopo 30 giorni la comanda perde i dati del cliente e resta solo per
// le statistiche (forgetExpiredOrders).
export async function closeOrder(orderId) {
  return updateDoc(orderRef(orderId), {
    status: "closed",
    closedAt: serverTimestamp(),
    expireAt: Timestamp.fromDate(orderExpiry(new Date())),
  });
}

// Edits an already-sent line (quantity, price, note) atomically on the latest
// server order, so concurrent arrayUnion additions from another device are
// never overwritten.
export async function updateOrderLine(orderId, _currentItems, lineId, patch) {
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef(orderId));
    if (!snap.exists()) throw new Error("Comanda non trovata.");
    const items = snap.data().items || [];
    const updated = items.map((line) => (line.lineId === lineId ? { ...line, ...patch } : line));
    tx.update(orderRef(orderId), { items: updated });
  });
}

// Removes an already-sent line atomically (prevents lost updates when another
// waiter sends dishes concurrently).
export async function removeOrderLine(orderId, _currentItems, lineId) {
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef(orderId));
    if (!snap.exists()) throw new Error("Comanda non trovata.");
    const items = snap.data().items || [];
    const updated = items.filter((line) => line.lineId !== lineId);
    tx.update(orderRef(orderId), { items: updated });
  });
}

// Receipt (not a fiscal receipt — see docs, §9): the waiter generates a
// printable summary via the browser, can correct the order (missing lines,
// mistakes) and then confirm a "final" state. Everything is saved on the
// order itself, synced in realtime to every client.
export async function markReceiptPrinted(orderId) {
  return updateDoc(orderRef(orderId), { "receipt.printedAt": serverTimestamp() });
}

export async function confirmFinalReceipt(orderId, _order) {
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef(orderId));
    if (!snap.exists()) throw new Error("Comanda non trovata.");
    const latest = { id: snap.id, ...snap.data() };
    tx.update(orderRef(orderId), {
      "receipt.confirmedAt": serverTimestamp(),
      "receipt.items": latest.items || [],
      "receipt.totalCents": orderTotalCents(latest),
    });
  });
}

// "Lazy" automatic closing on the client side (§6.2 of the doc): uses server
// time so a single device with a clock ahead by >24h cannot auto-close live
// open tables.
export async function autoCloseStaleOrders(openOrders) {
  if (!openOrders.length) return [];
  let now;
  try {
    now = (await serverNow()).getTime();
  } catch {
    now = Date.now();
  }
  const stale = openOrders.filter((o) => {
    const openedAtMs = o.openedAt?.toMillis ? o.openedAt.toMillis() : null;
    return openedAtMs != null && now - openedAtMs > TWENTY_FOUR_HOURS_MS;
  });
  await Promise.all(
    stale.map((o) =>
      updateDoc(orderRef(o.id), {
        status: "auto_closed",
        closedAt: serverTimestamp(),
        expireAt: Timestamp.fromDate(orderExpiry(new Date(now))),
      }).catch((err) => {
        console.error(`[orders] Chiusura automatica fallita per ${o.id}:`, err);
      })
    )
  );
  return stale.map((o) => o.id);
}

// Totali (logica pura, condivisa con il bot): core/orderTotals.js.
export { itemsTotalCents, chargedCovers, copertoTotalCents, orderTotalCents } from "./core/orderTotals.js";
import { orderTotalCents } from "./core/orderTotals.js";

/* ============================== HISTORY ============================== */
// Lo Storico mostra gli ultimi 30 giorni. Le comande più vecchie non si
// eliminano, perché le statistiche le leggono una per una: perdono nome del
// cliente, note e segni (core/retention.js > anonymousOrder).
// Closed orders (manually or automatically), most recent first. Uses
// closedAt both for the filter (>= → only closed ones) and the
// ordering: same field on both, so Firestore doesn't require a dedicated
// composite index. Paginated loading (not realtime: a history doesn't need
// to update itself) with "load more" via a cursor on closedAt.
export const HISTORY_PAGE_SIZE = 20;

export async function loadClosedOrdersPage(afterClosedAt) {
  const q = query(
    ordersRef(),
    where("closedAt", ">=", Timestamp.fromDate(retentionStart(new Date()))),
    orderBy("closedAt", "desc"),
    ...(afterClosedAt ? [startAfter(afterClosedAt)] : []),
    limit(HISTORY_PAGE_SIZE)
  );
  const snap = await getDocs(q);
  const orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const lastClosedAt = orders.length > 0 ? orders[orders.length - 1].closedAt : null;
  return { orders, lastClosedAt, hasMore: orders.length === HISTORY_PAGE_SIZE };
}

// Deletes a single order from the history (targeted correction of an order
// created by mistake). Reserved for admins on the UI side — see
// TillHistory.jsx.
export async function deleteOrder(orderId) {
  return deleteDoc(orderRef(orderId));
}

// Wipes the entire history (e.g. after trying out/demoing the app, when test
// orders are no longer distinguishable from real ones). Closed orders are
// otherwise never deleted (see note above), so this is a deliberately
// destructive and irreversible operation, reserved for admins on the UI
// side. writeBatch is limited to 500 writes: we proceed in chunks.
const DELETE_BATCH_SIZE = 400;

export async function deleteAllClosedOrders() {
  const snap = await getDocs(query(ordersRef(), where("closedAt", "!=", null)));
  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += DELETE_BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const d of docs.slice(i, i + DELETE_BATCH_SIZE)) batch.delete(d.ref);
    await batch.commit();
  }
  return docs.length;
}

/**
 * Pulizia giornaliera (dataRetention.js). Una comanda ripulita perde `expireAt`,
 * così non si rilegge più. `null`: quelle aperte, e quelle chiuse prima che la
 * scadenza esistesse (o da un'app non ancora aggiornata).
 */
export async function forgetExpiredOrders(now) {
  const snaps = await Promise.all([where("expireAt", "<=", Timestamp.fromDate(now)), where("expireAt", "==", null)].map((clause) => getDocs(query(ordersRef(), clause))));
  await updateAll(snaps.flatMap((s) => s.docs).filter((d) => orderExpired(d.data(), now)).map((d) => {
    const kept = anonymousOrder(d.data());
    const removed = Object.fromEntries(Object.keys(d.data()).filter((k) => !(k in kept)).map((k) => [k, deleteField()]));
    return { ref: d.ref, data: { ...kept, ...removed } };
  }));
}

/** Dopo un anno (core/retention.js) le comande chiuse non dicono più chi le ha servite. */
export async function forgetWaiters(now, lastDay) {
  const { from, before } = staffNameDates(now, lastDay);
  const snap = await getDocs(query(ordersRef(), where("closedAt", ">=", Timestamp.fromDate(from)), where("closedAt", "<", Timestamp.fromDate(before))));
  await updateAll(snap.docs.filter((d) => d.data().waiterName || d.data().waiterUid).map(({ ref }) => ({ ref, data: FORGOTTEN_WAITER })));
}

/** Il menù di un tavolo (core/menus.js), quando non è quello del momento: lo vedono tutti i colleghi. */
export const setOrderMenu = (orderId, menuId) => updateDoc(doc(db, "orders", orderId), { menuId });
