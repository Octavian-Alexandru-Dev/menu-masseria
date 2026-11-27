// Prezzi in formato italiano ("12,50") ↔ centesimi. Logica pura, senza
// Firebase né React: usata dall'app (shared.jsx la riesporta) e dal bot
// (bot/plugin.js).
export function parsePriceToCents(price) {
  const n = parseFloat(String(price ?? "0").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function formatCentsAsPrice(cents) {
  return (cents / 100).toFixed(2).replace(".", ",");
}
