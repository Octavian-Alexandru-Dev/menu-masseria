// "Ripeti": ordering again something already sent to the table ("altre due
// birre") without looking for it in the menu. Dishes marked "Ripetibile" in
// Gestione menù (item.repeatable, typically drinks) have their own row above
// the menu (OrderUi.jsx > RepeatRow); any other is repeated from its line's
// editor. Always today's menu price: a discount or an "Offerto" was
// for that one only. Pure functions.
import { isRepeatable } from "./core/orderingOptions.js";

const MAX_IN_ROW = 5;
const sameNote = (a, b) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

/** The line's dish as it is on the menu now: { item, category }, or null if it can't be ordered any more. */
export function orderableDish(line, menu) {
  if (!line.menuItemId) return null;
  for (const category of menu?.categories || []) {
    const item = category.items.find((i) => i.id === line.menuItemId);
    if (item) return item.visible === false ? null : { item, category };
  }
  return null;
}

/** Same dish, same note, at the menu's price: one more goes on that line instead of a new one. */
export const isSameOrder = (line, itemId, notes = "") => line.menuItemId === itemId && !line.priceNote && sameNote(line.notes, notes);

/** Repeatable dishes already sent to the table, last ordered first: [{ key, item, category, notes }]. */
export function repeatableDishes(sentLines, menu) {
  const out = [];
  for (const line of [...(sentLines || [])].reverse()) {
    const dish = orderableDish(line, menu);
    if (!dish || !isRepeatable(dish.item)) continue;
    const notes = (line.notes || "").trim();
    if (out.some((d) => d.item.id === dish.item.id && sameNote(d.notes, notes))) continue;
    out.push({ key: `${dish.item.id}|${notes.toLowerCase()}`, ...dish, notes });
  }
  return out.slice(0, MAX_IN_ROW);
}
