// Logic shared by the two presentations of the waiter area ("Sala"):
//  - Waiter.jsx: the phone layout (single column, mobile-first);
//  - TillSala.jsx: the till layout inside the Windows client (full-screen
//    POS grid, see docs/stampa-scontrini.md).
// Same data, same rules (draft, send, close, reservations, 24h auto-close):
// only the presentation differs, so a change in behaviour lands in both.
import { firstQuantity } from "./core/menus";
import React, { useState, useEffect, useRef } from "react";
import { CheckCircle2, Clock } from "lucide-react";
import { uid, TYPE, currentShiftStart, itemMatchesSearch } from "./shared";
import {
  subscribeOpenOrders, subscribeShiftClosedOrders, openOrder, buildOrderLine, closeOrder,
  autoCloseStaleOrders, orderTotalCents, copertoTotalCents, updateOrderLine, removeOrderLine,
} from "./orders";
import { subscribeReservationsForDate, isBooked, startReservation } from "./reservationsData";
import { runDailyCleanup } from "./dataRetention";
import { seatingErrorText } from "./seatingData";
import { serviceNow } from "./core/service";
import { subscribeMenuCosts } from "./menuCosts";
import { sendOrderLinesWithKitchenTicket, subscribeUnfinishedKitchenJobs, kitchenJobProblem } from "./printJobs";
import { useOrderKitchenTickets } from "./usePrintJob";
import { STATUS } from "./TillUi";
import { loadOrderDraft, saveOrderDraft, withoutSent, pruneOrderDrafts, withDishes, withoutDishes } from "./orderDrafts";
import { repeatableDishes } from "./repeatOrder";
import { vibrate } from "./vibrate";

export function formatTime(ts) {
  return ts?.toDate ? ts.toDate().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : null;
}

const PENDING_WARNING_MS = 12_000;

export function elapsedLabel(openedAt) {
  const ms = openedAt?.toMillis ? Date.now() - openedAt.toMillis() : null;
  if (ms == null) return "appena aperto";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "appena aperto";
  if (min < 60) return `${min} min fa`;
  return `${Math.floor(min / 60)}h ${min % 60}min fa`;
}

export function SyncBadge({ t, hasPendingWrites }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!hasPendingWrites) { setSlow(false); return; }
    const id = setTimeout(() => setSlow(true), PENDING_WARNING_MS);
    return () => clearTimeout(id);
  }, [hasPendingWrites]);

  if (!hasPendingWrites) {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: TYPE.tinyPlus, color: t.secondary }}>
        <CheckCircle2 size={13} /> Sincronizzata
      </span>
    );
  }
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: TYPE.tinyPlus, color: slow ? "#fff" : t.accent2, background: slow ? t.accent2 : "transparent", padding: slow ? "3px 8px" : 0, borderRadius: 20 }}>
      <Clock size={13} /> {slow ? "Connessione lenta: invio non confermato" : "Invio in corso…"}
    </span>
  );
}

// Status of an open table, written + fixed colour (never colour alone), the
// same on the till's tiles and the phone's. A kitchen ticket that may not
// have printed comes first: it needs action.
export function tableStatus(order, kitchenProblems = 0) {
  if (kitchenProblems > 0) return { label: "Comanda cucina non stampata", color: STATUS.danger };
  if (order.receipt?.confirmedAt) return { label: "Preconto confermato", color: STATUS.info };
  if (order.receipt?.printedAt) return { label: "Preconto stampato", color: STATUS.info };
  if ((order.items || []).length === 0) return { label: "Da ordinare", color: STATUS.idle };
  return { label: "Comanda inviata", color: STATUS.ok };
}

// Distinct search-tag chips across the whole menu (not just the items
// currently visible), so the waiter can filter by tag ("Bibita", "Alcolico"…)
// without typing it. Deduped case-insensitively but keeps the casing the
// admin used the first time a tag appears.
export function distinctSearchTags(menu) {
  const seen = new Map();
  (menu?.categories || []).forEach((c) => {
    c.items.forEach((item) => {
      (item.searchTags || "").split(",").forEach((raw) => {
        const tag = raw.trim();
        if (!tag) return;
        const key = tag.toLowerCase();
        if (!seen.has(key)) seen.set(key, tag);
      });
    });
  });
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "it"));
}

// The working day and service (core/service.js), kept current: a till left on
// overnight must not keep showing yesterday's bookings.
export function useServiceNow() {
  const [now, setNow] = useState(() => serviceNow());
  useEffect(() => {
    const id = setInterval(() => setNow((prev) => {
      const next = serviceNow();
      return next.day === prev.day && next.service === prev.service ? prev : next;
    }), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

// Everything the Sala screen listens to: open tables, tables closed during
// the shift, today's booked reservations, dish costs — plus opening a
// table (directly or from a reservation).
export function useSalaData({ menu, session }) {
  const [orders, setOrders] = useState([]);
  const [ordersReady, setOrdersReady] = useState(false);
  const [shiftClosedOrders, setShiftClosedOrders] = useState([]);
  const [todaysReservations, setTodaysReservations] = useState([]);
  const [menuCosts, setMenuCosts] = useState({});
  const now = useServiceNow();
  const closingRef = useRef(new Set());

  // Dish costs (src/menuCosts.js), to snapshot them onto the order lines at
  // send time — see addToDraft in useOrderDraft.
  useEffect(() => {
    const unsubscribe = subscribeMenuCosts(setMenuCosts, (err) => console.error("[waiter] Errore lettura costi piatti:", err));
    return unsubscribe;
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeOpenOrders((list) => {
      setOrders(list);
      setOrdersReady(true);
    }, (err) => console.error("[waiter] Errore lettura comande:", err));
    return unsubscribe;
  }, []);

  // Orders closed during the current shift (§9).
  useEffect(() => {
    const unsubscribe = subscribeShiftClosedOrders(currentShiftStart(), (list) => {
      setShiftClosedOrders(list);
    }, (err) => console.error("[waiter] Errore lettura comande chiuse nel turno:", err));
    return unsubscribe;
  }, [now]);

  useEffect(() => {
    runDailyCleanup();
    pruneOrderDrafts();
  }, []);

  // Kitchen tickets that may not have reached the kitchen, counted per order:
  // the table lists flag those tables, so a ticket that failed after its
  // sender left the table isn't forgotten (reprint from the table itself).
  const [unfinishedKitchenJobs, setUnfinishedKitchenJobs] = useState([]);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => subscribeUnfinishedKitchenJobs(
    setUnfinishedKitchenJobs,
    (err) => console.error("[waiter] Errore lettura comande cucina:", err),
  ), []);
  const anyPrinting = unfinishedKitchenJobs.some((j) => j.status === "printing");
  useEffect(() => {
    if (!anyPrinting) return;
    const id = setInterval(() => setClock(Date.now()), 10_000);
    return () => clearInterval(id);
  }, [anyPrinting]);
  const kitchenProblemsByOrder = {};
  for (const job of unfinishedKitchenJobs) {
    if (kitchenJobProblem(job, clock)) kitchenProblemsByOrder[job.orderId] = (kitchenProblemsByOrder[job.orderId] || 0) + 1;
  }

  // Today's booked reservations, by time: they show up as soon as the shift
  // starts, so the waiter can "start" them without retyping table/covers.
  useEffect(() => {
    const unsubscribe = subscribeReservationsForDate(now.day, (list) => {
      setTodaysReservations(list.filter(isBooked).sort((a, b) => (a.time || "99").localeCompare(b.time || "99")));
    }, (err) => console.error("[waiter] Errore lettura prenotazioni:", err));
    return unsubscribe;
  }, [now.day]);

  // Lazy automatic closing after 24h (§6.2): on every list update, closes
  // orders that have been open too long.
  useEffect(() => {
    if (!ordersReady) return;
    const toClose = orders.filter((o) => !closingRef.current.has(o.id));
    toClose.forEach((o) => closingRef.current.add(o.id));
    autoCloseStaleOrders(toClose).catch(() => {});
  }, [orders, ordersReady]);

  // Both return the new order id, or null on failure (already logged).
  const createTable = async (fields) => {
    try {
      const ref = await openOrder({ ...fields, coperto: menu?.coperto, waiterUid: session.user.uid, waiterName: session.name });
      return ref.id;
    } catch (err) {
      console.error("[waiter] Apertura tavolo fallita:", err);
      return null;
    }
  };

  // tables: only when they differ from the ones on the reservation.
  const [startError, setStartError] = useState("");
  const startFromReservation = async (reservation, tables) => {
    setStartError("");
    try {
      const ref = await startReservation(reservation, {
        waiterUid: session.user.uid, waiterName: session.name, coperto: menu?.coperto, tables,
      });
      return ref.id;
    } catch (err) {
      setStartError(seatingErrorText(err));
      return null;
    }
  };

  return { now, startError, orders, ordersReady, shiftClosedOrders, todaysReservations, menuCosts, kitchenProblemsByOrder, createTable, startFromReservation };
}

// One table's order screen: the menu to pick from (with search and tag
// chips), the draft of lines not yet sent, sending (plus the kitchen ticket
// printed at the till, see kitchenTicket.js), closing, and the lines already
// sent grouped by menu category. senderName: who is sending (on the ticket).
export function useOrderDraft({ menu, menuCosts, order, senderName }) {
  // { lineId, menuItemId, name, price, categoryId, categoryName, quantity, notes }
  // Kept on this device (orderDrafts.js): leaving the table or reloading the
  // page doesn't lose the dishes still to send.
  const [draft, setDraft] = useState(() => loadOrderDraft(order.id, order.items));
  const [inFlight, setInFlight] = useState([]); // lines being sent, not confirmed yet
  // Lines being sent stay saved too: reloading mid-send must not lose them.
  // If that send did reach the order, they're recognised by lineId below.
  useEffect(() => { saveOrderDraft(order.id, [...inFlight, ...draft]); }, [order.id, inFlight, draft]);
  useEffect(() => { setDraft((d) => withoutSent(d, order.items)); }, [order.items]);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [closing, setClosing] = useState(false);

  const categories = menu?.categories || [];
  const normalItems = categories
    .map((c) => ({ ...c, items: c.items.filter((i) => i.visible !== false && !i.staffOnly) }))
    .filter((c) => c.items.length > 0);
  const offMenuItems = categories.flatMap((c) => c.items.filter((i) => i.staffOnly && i.visible !== false).map((i) => ({ ...i, _categoryId: c.id, _categoryName: c.name })));

  // Dish search: filters live as the waiter types, in whatever language an
  // entry has been translated into — useful when a foreign customer asks for
  // a dish in their own language. Can be disabled by the admin
  // (menu.searchEnabled): missing/true = enabled.
  const searchEnabled = menu?.searchEnabled !== false;
  const [itemSearch, setItemSearch] = useState("");
  const isItemSearching = searchEnabled && itemSearch.trim() !== "";
  const filteredNormalItems = isItemSearching
    ? normalItems
        .map((c) => ({ ...c, items: c.items.filter((i) => itemMatchesSearch(menu, c.id, i.id, itemSearch)) }))
        .filter((c) => c.items.length > 0)
    : normalItems;
  const filteredOffMenuItems = isItemSearching
    ? offMenuItems.filter((i) => itemMatchesSearch(menu, i._categoryId, i.id, itemSearch))
    : offMenuItems;

  // Clicking a tag chip just fills the same search box a waiter would type
  // into, so it goes through the exact same itemMatchesSearch matching as
  // manual typing. Clicking the already-selected chip clears it.
  const searchTagChips = distinctSearchTags(menu);
  const toggleSearchTag = (tag) => {
    setItemSearch((current) => (current.trim().toLowerCase() === tag.toLowerCase() ? "" : tag));
  };

  // A line's "course" is always the real menu category the dish belongs to,
  // never a manual choice.
  // Never onto a line with its own price: the next one after an "Offerto" is paid.
  const addDishes = (dishes) => setDraft((d) => withDishes(d, dishes, { newId: uid, costs: menuCosts }));
  const takeBackDishes = (dishes) => setDraft((d) => withoutDishes(d, dishes));
  const addToDraft = (item, categoryId, categoryName, notes = "") => addDishes([{ item, category: { id: categoryId, name: categoryName }, quantity: firstQuantity(item, order, draft), notes }]);

  const changeQty = (lineId, delta) => {
    setDraft((d) => d.map((l) => (l.lineId === lineId ? { ...l, quantity: Math.max(1, l.quantity + delta) } : l)));
  };
  // "−" on a dish's tile: one less, without opening the ticket. With several
  // lines of the same dish, the plain one goes first: a line with a note
  // ("senza glutine") or its own price is only touched when it's the last.
  const removeOneFromDraft = (itemId) => {
    setDraft((d) => {
      const lines = d.filter((l) => l.menuItemId === itemId);
      const line = lines.filter((l) => !l.notes && !l.priceNote).pop() || lines.filter((l) => !l.notes).pop() || lines[lines.length - 1];
      if (!line) return d;
      return line.quantity > 1
        ? d.map((l) => (l === line ? { ...l, quantity: l.quantity - 1 } : l))
        : d.filter((l) => l !== line);
    });
  };
  // "Ripeti" (repeatOrder.js): the repeatable dishes already sent, and any line of the ticket.
  const repeatRow = repeatableDishes(order.items, menu);
  const repeat = ({ item, category, notes }) => addToDraft(item, category.id, category.name, notes || "");
  const takeBackOne = (line) => setDraft((d) => d
    .map((l) => (l.lineId === line.lineId ? { ...l, quantity: l.quantity - 1 } : l))
    .filter((l) => l.quantity > 0));
  const removeDraftLine = (lineId) => setDraft((d) => d.filter((l) => l.lineId !== lineId));
  const setDraftNote = (lineId, notes) => setDraft((d) => d.map((l) => (l.lineId === lineId ? { ...l, notes } : l)));
  // Whole-line edit from the till's line editor (quantity, price, note).
  const updateDraftLine = (lineId, patch) => setDraft((d) => d.map((l) => (l.lineId === lineId ? { ...l, ...patch } : l)));

  // A line opened in the line editor (OrderUi.jsx > LineEditor): a draft
  // line changes locally, an already-sent one on the order itself.
  // Resolve true on success.
  const saveLine = async ({ lineId, sent }, patch) => {
    if (!sent) { updateDraftLine(lineId, patch); return true; }
    try {
      await updateOrderLine(order.id, order.items || [], lineId, patch);
      return true;
    } catch (err) {
      console.error("[sala] Modifica riga fallita:", err);
      return false;
    }
  };
  const removeLine = async ({ lineId, sent }) => {
    if (!sent) { removeDraftLine(lineId); return true; }
    try {
      await removeOrderLine(order.id, order.items || [], lineId);
      return true;
    } catch (err) {
      console.error("[sala] Rimozione riga fallita:", err);
      return false;
    }
  };

  // Kitchen tickets of this table (status, and "Ristampa" for any that
  // didn't print), read from the print queue: see useOrderKitchenTickets.
  const kitchenTicket = useOrderKitchenTickets(order.id);

  // The lines leave the draft as soon as the send starts: dishes tapped
  // meanwhile start a new draft instead of being wiped when the send
  // completes; if it fails, the lines come back in front of them.
  const sendingRef = useRef(false);
  const send = async () => {
    if (draft.length === 0 || sendingRef.current) return;
    sendingRef.current = true;
    const sent = draft;
    setDraft([]);
    setInFlight(sent);
    setSending(true);
    setSendError("");
    try {
      // `order` is still the snapshot from before these lines: the ticket
      // says "AGGIUNTA" if the table already had dishes for the kitchen.
      const commitPromise = sendOrderLinesWithKitchenTicket(order, sent.map((l) => buildOrderLine(l)), menu, senderName, kitchenTicket.track);
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        // Offline: Firestore ha già scritto nella cache locale (persistentLocalCache)
        // e sincronizzerà al ritorno della rete; non blocchiamo la sala sull'ack server.
        commitPromise.catch((err) => {
          console.error("[waiter] Invio comanda offline fallito al ritorno della rete:", err);
          setSendError("Invio offline non confermato dal server: verifica il tavolo.");
        });
      } else {
        await commitPromise;
      }
      vibrate("sent");
    } catch (err) {
      console.error("[waiter] Invio comanda fallito:", err);
      kitchenTicket.track(undefined);
      setDraft((d) => [...sent, ...d]);
      setSendError("Invio non riuscito. Verifica la connessione e riprova.");
    } finally {
      sendingRef.current = false;
      setInFlight([]);
      setSending(false);
    }
  };

  // Resolves true once closed (the caller navigates back).
  const closeTable = async () => {
    setClosing(true);
    try {
      await closeOrder(order.id);
      setDraft([]);
      saveOrderDraft(order.id, []);
      return true;
    } catch (err) {
      console.error("[waiter] Chiusura tavolo fallita:", err);
      setClosing(false);
      return false;
    }
  };

  // Already-sent lines grouped by the real menu category, in menu order.
  const sentByCategory = categories
    .map((c) => ({ categoryId: c.id, categoryName: c.name, lines: (order.items || []).filter((l) => l.categoryId === c.id) }))
    .filter((g) => g.lines.length > 0);
  const knownCategoryIds = new Set(categories.map((c) => c.id));
  const sentOther = (order.items || []).filter((l) => !knownCategoryIds.has(l.categoryId));
  if (sentOther.length > 0) {
    sentByCategory.push({ categoryId: "__other__", categoryName: sentOther[0].categoryName || "Altro", lines: sentOther });
  }

  const draftCount = draft.reduce((s, l) => s + l.quantity, 0);
  // Con i piatti non ancora inviati: un prezzo fisso può comprendere il coperto.
  const withDraft = { ...order, items: [...(order.items || []), ...draft] };
  const totalCents = orderTotalCents(withDraft);
  const copertoCents = copertoTotalCents(withDraft);

  return {
    draft, draftCount, addToDraft, addDishes, takeBackDishes, repeatRow, repeat, takeBackOne, removeOneFromDraft, changeQty, removeDraftLine, setDraftNote, updateDraftLine, saveLine, removeLine,
    send, sending, sendError, closeTable, closing,
    kitchenTicket,
    normalItems, offMenuItems, searchEnabled, itemSearch, setItemSearch, isItemSearching,
    filteredNormalItems, filteredOffMenuItems, searchTagChips, toggleSearchTag,
    sentByCategory, totalCents, copertoCents,
  };
}
