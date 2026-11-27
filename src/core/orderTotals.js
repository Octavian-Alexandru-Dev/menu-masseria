// Totali di una comanda (righe + coperto), in centesimi. Logica pura:
// orders.js la riesporta, il bot la usa per il riepilogo dei tavoli.
import { parsePriceToCents } from "./money.js";

export function itemsTotalCents(order) {
  return (order.items || []).reduce((sum, line) => sum + parsePriceToCents(line.price) * line.quantity, 0);
}

export function copertoTotalCents(order) {
  const adults = order.covers?.adults || 0;
  const children = order.covers?.children || 0;
  return parsePriceToCents(order.coperto?.adults) * adults + parsePriceToCents(order.coperto?.children) * children;
}

export function orderTotalCents(order) {
  return itemsTotalCents(order) + copertoTotalCents(order);
}
