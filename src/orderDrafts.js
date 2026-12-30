// I piatti scelti per un tavolo e non ancora inviati, tenuti nel
// localStorage di questo dispositivo: tornando ai Tavoli, ricaricando la
// pagina o se il telefono chiude il browser, si ritrovano dov'erano. Solo su
// questo dispositivo: gli altri vedono i piatti quando vengono inviati.
import { isSameOrder } from "./repeatOrder.js";

const PREFIX = "mdp.draft.";
// Un tavolo si chiude da solo dopo 24 ore (orders.js): la sua bozza non serve più.
const MAX_AGE_MS = 24 * 3600_000;

const validLine = (l) => Boolean(l && typeof l.lineId === "string" && typeof l.name === "string" && l.quantity > 0);

export function loadOrderDraft(orderId, sentItems = []) {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + orderId));
    if (!saved || !Array.isArray(saved.lines) || Date.now() - saved.savedAt > MAX_AGE_MS) return [];
    return withoutSent(saved.lines.filter(validLine), sentItems);
  } catch {
    return []; // dati illeggibili o storage non disponibile (navigazione privata…)
  }
}

export function saveOrderDraft(orderId, lines) {
  try {
    if (lines.length === 0) localStorage.removeItem(PREFIX + orderId);
    else localStorage.setItem(PREFIX + orderId, JSON.stringify({ savedAt: Date.now(), lines }));
  } catch { /* storage non disponibile: la bozza vive finché la schermata è aperta */ }
}

// Righe già arrivate sulla comanda (stesso lineId): la pagina è stata
// ricaricata durante un invio andato a buon fine. Non vanno inviate due volte.
export function withoutSent(lines, sentItems = []) {
  const sent = new Set((sentItems || []).map((l) => l.lineId));
  return lines.some((l) => sent.has(l.lineId)) ? lines.filter((l) => !sent.has(l.lineId)) : lines;
}

/**
 * La bozza con questi piatti in più: [{ item, category: { id, name }, quantity, notes }].
 * Vanno sulla riga uguale se c'è (mai su una con un prezzo suo: dopo un
 * «Offerto» il prossimo si paga). newId/costs: chi chiama li sa.
 */
export function withDishes(draft, dishes, { newId, costs = {} }) {
  const next = [...draft];
  for (const { item, category, quantity = 1, notes = "" } of dishes) {
    const i = next.findIndex((l) => isSameOrder(l, item.id, notes));
    if (i >= 0) next[i] = { ...next[i], quantity: next[i].quantity + quantity };
    else next.push({
      lineId: newId(), menuItemId: item.id, name: item.name, price: item.price, cost: costs?.[item.id] || null,
      categoryId: category.id, categoryName: category.name, quantity, notes,
      ...(item.kitchenTicket === false ? { kitchenTicket: false } : {}), // vale anche se poi il tavolo passa a un altro menù
      ...(item.coversIncluded ? { coversIncluded: true } : {}),
    });
  }
  return next;
}

/** Il contrario («Annulla» dopo un comando a voce): toglie quei piatti, se non sono già stati inviati. */
export function withoutDishes(draft, dishes) {
  let next = draft;
  for (const { item, quantity = 1, notes = "" } of dishes) {
    next = next.map((l) => (isSameOrder(l, item.id, notes) ? { ...l, quantity: l.quantity - quantity } : l)).filter((l) => l.quantity > 0);
  }
  return next;
}

/** Quanti piatti di questo tavolo aspettano di essere inviati (riquadri dei Tavoli). */
export function pendingDishes(order) {
  return loadOrderDraft(order.id, order.items).reduce((n, l) => n + l.quantity, 0);
}

export const pendingLabel = (n) => `${n} ${n === 1 ? "piatto" : "piatti"} da inviare`;

/** Toglie le bozze dei tavoli chiusi da tempo (una volta, all'apertura della sala). */
export function pruneOrderDrafts() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(PREFIX)) continue;
      let savedAt = 0;
      try { savedAt = JSON.parse(localStorage.getItem(key))?.savedAt || 0; } catch { /* illeggibile: si toglie */ }
      if (Date.now() - savedAt > MAX_AGE_MS) localStorage.removeItem(key);
    }
  } catch { /* storage non disponibile */ }
}
