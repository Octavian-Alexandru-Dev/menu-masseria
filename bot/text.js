// Testi, prezzi e date degli strumenti, come li legge e li dice una persona.
import { parsePriceToCents, formatCentsAsPrice } from "../src/core/money.js";
import { tablesLabel } from "../src/core/tables.js";

export const normalize = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export const euro = (cents) => `€ ${formatCentsAsPrice(cents)}`;

export const tsDate = (t) => (t && typeof t.toDate === "function" ? t.toDate() : t ? new Date(t) : null);

export const dmy = (day) => (day ? day.split("-").reverse().join("/") : "");

export const tableText = (o) => (o.tableName ? `${o.tableName} (${tablesLabel(o).toLowerCase()})` : tablesLabel(o));

export const linesCents = (lines) => lines.reduce((s, l) => s + parsePriceToCents(l.price) * l.quantity, 0);

export const previewLines = (lines) => lines.map((l) => ({
  piatto: l.name, quantita: l.quantity, note: l.notes, prezzo: l.price,
  ...(l.originalPrice ? { prezzoMenu: l.originalPrice, motivo: l.priceNote } : {}),
  ...(l.menuItemId ? {} : { fuoriMenu: true }),
}));

export const linesText = (lines) => lines.map((l) => `${l.quantity}× ${l.name}${l.menuItemId ? "" : " (fuori menù)"}${l.originalPrice ? ` a € ${l.price} (${l.priceNote})` : ""}${l.notes ? ` (${l.notes})` : ""}`).join(", ");

// Prezzo detto dalla persona, in euro (numero o "18,50"): centesimi, o null
// se non c'è. Mai negativo, mai assurdo.
export function euroToCents(ctx, value, what) {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/[€\s]/g, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 5000) throw new ctx.ToolError("INVALID_INPUT", `Prezzo non valido${what ? ` per "${what}"` : ""}.`);
  return Math.round(n * 100);
}
