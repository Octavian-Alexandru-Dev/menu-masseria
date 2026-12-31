// Le aree dell'app: Sala, HACCP, Assistente. Per chi lavora sono un'app sola,
// anche se ognuna è un progetto a sé. Un'area nuova è una voce di AREAS più il
// suo indirizzo in ogni app: barre, collegamenti e app Android la trovano da sé.
//
// offline: si apre anche senza rete (l'HACCP ha la sua copia sul dispositivo).
//
// Puro: niente DOM, React o Firebase. Gli indirizzi li dà chi chiama.
export const AREAS = [
  { id: "menu", label: "Sala", icon: "utensils" },
  { id: "haccp", label: "HACCP", icon: "clipboard", offline: true },
  { id: "assistente", label: "Assistente", icon: "sparkles" },
];

/** Le aree che hanno un indirizzo, nell'ordine di sempre. urls: { menu, haccp, … } */
export const areasWith = (urls) => AREAS.filter((a) => urls[a.id]).map((a) => ({ ...a, href: urls[a.id] }));

/**
 * Stesso sito di `here`? Allora l'accesso è già in comune: si va e basta, senza
 * chiedere un codice (appAccess.js).
 */
export function sameSite(href, here) {
  try { return new URL(href, here).origin === new URL(here).origin; } catch { return false; }
}
