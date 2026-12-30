// Totali di una comanda (righe + coperto), in centesimi. Logica pura:
// orders.js la riesporta, il bot la usa per il riepilogo dei tavoli.
import { parsePriceToCents } from "./money.js";

export function itemsTotalCents(order) {
  return (order.items || []).reduce((sum, line) => sum + parsePriceToCents(line.price) * line.quantity, 0);
}

/**
 * Per quante persone si paga il coperto: ogni prezzo fisso che lo comprende
 * (`coversIncluded` sulla riga, core/menus.js) ne toglie una, prima gli adulti.
 */
export function chargedCovers(order) {
  const adults = order.covers?.adults || 0;
  const children = order.covers?.children || 0;
  const included = (order.items || []).reduce((n, line) => n + (line.coversIncluded ? line.quantity : 0), 0);
  return { adults: Math.max(0, adults - included), children: Math.max(0, children - Math.max(0, included - adults)) };
}

export function copertoTotalCents(order) {
  const { adults, children } = chargedCovers(order);
  return parsePriceToCents(order.coperto?.adults) * adults + parsePriceToCents(order.coperto?.children) * children;
}

export function orderTotalCents(order) {
  return itemsTotalCents(order) + copertoTotalCents(order);
}
