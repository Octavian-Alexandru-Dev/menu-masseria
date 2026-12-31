// Come si usa l'interfaccia: quali pulsanti si toccano, quali si vedono e non
// si toccano mai, in quali punti dello schermo non arriva nessuno. Puro: chi
// ascolta i tocchi è ../usageTracking.js, chi li salva ../usageData.js.
//
// Si contano i pulsanti, non le persone: un documento per settimana e per tipo
// di dispositivo, con le somme di tutti. Niente nome, ruolo, ora, né altri testi
// oltre ai nomi dei pulsanti scritti nel codice (scripts/usage/labels.js).
import { dayKeyOf } from "./service.js";

export const DEVICES = { phone: "Telefono", till: "Cassa" };
export const SCREENS = { waiter: "Tavoli e comanda", reservations: "Prenotazioni", history: "Storico", admin: "Menù e impostazioni", stats: "Statistiche", staff: "Personale" };
export const COLUMNS = 6;
export const ROWS = 10;
export const USAGE_KEEP_WEEKS = 26;
/** Un tocco su qualcosa che cambia da un tavolo all'altro: un piatto, un cliente, un tavolo. */
export const LISTED = "Voce di un elenco";
const SEEN_ENOUGH = 20; // sotto, è presto per dire che non serve a nessuno
const RARE = 0.02;

/** Il nome da scrivere per un pulsante, o LISTED se il testo non viene dal codice. */
export function controlName(text, { labels, heads }) {
  const label = String(text || "").replace(/\s+/g, " ").trim();
  const bare = label.replace(/[\d.,€%()]+/g, " ").replace(/\s+/g, " ").replace(/[:,«·\s]+$/, "").trim();
  if (labels.has(label)) return label;
  if (labels.has(bare)) return bare;
  const head = heads.filter((h) => label === h || label.startsWith(`${h} `) || label.startsWith(`${h}:`)).sort((a, b) => b.length - a.length)[0];
  return head || LISTED;
}

/** Il punto toccato, su una griglia: "c2r7". */
export const cellOf = ({ x, y, width, height }) => {
  const place = (v, size, n) => Math.min(n - 1, Math.max(0, Math.floor((v / size) * n)));
  return `c${place(x, width, COLUMNS)}r${place(y, height, ROWS)}`;
};

/** Il lunedì della settimana: "2026-12-28". */
export function weekStart(date) {
  const d = new Date(date);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKeyOf(d);
}
export const usageId = (week, device) => `${week}_${device}`;

const bump = (map, key) => { map[key] = (map[key] || 0) + 1; };

/** Le somme in attesa di essere salvate. */
export function createTally() {
  let screens = {};
  const of = (screen) => { screens[screen] ||= { touches: {}, seen: {}, cells: {}, empty: 0 }; return screens[screen]; };
  return {
    /** name null: toccato dove non c'è niente. */
    touch(screen, name, cell) { const s = of(screen); bump(s.cells, cell); if (name) bump(s.touches, name); else s.empty += 1; },
    seen(screen, name) { bump(of(screen).seen, name); },
    take() { const out = screens; screens = {}; return Object.keys(out).length > 0 ? out : null; },
  };
}

const add = (into, from = {}) => { for (const [k, n] of Object.entries(from)) into[k] = (into[k] || 0) + n; };

/** docs: le settimane salvate → ciò che si vede per una schermata (null: tutte). */
export function usageReport(docs, { device, screen = null }) {
  const sum = { touches: {}, seen: {}, cells: {}, empty: 0 };
  for (const d of docs.filter((x) => x.device === device)) {
    for (const [key, s] of Object.entries(d.screens || {})) {
      if (screen && key !== screen) continue;
      add(sum.touches, s.touches); add(sum.seen, s.seen); add(sum.cells, s.cells);
      sum.empty += s.empty || 0;
    }
  }
  const total = Object.values(sum.touches).reduce((a, b) => a + b, 0);
  const named = Object.entries(sum.touches).filter(([name]) => name !== LISTED).map(([name, count]) => ({ name, count, share: total > 0 ? count / total : 0 })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const shown = Object.entries(sum.seen).filter(([name, n]) => name !== LISTED && n >= SEEN_ENOUGH);
  const max = Math.max(0, ...Object.values(sum.cells));
  return {
    total, listed: sum.touches[LISTED] || 0,
    most: named.slice(0, 8),
    never: shown.filter(([name]) => !sum.touches[name]).map(([name, seen]) => ({ name, seen })).sort((a, b) => b.seen - a.seen || a.name.localeCompare(b.name)),
    rare: shown.filter(([name, n]) => sum.touches[name] > 0 && sum.touches[name] / n < RARE).map(([name, seen]) => ({ name, seen, count: sum.touches[name] })).sort((a, b) => a.count / a.seen - b.count / b.seen),
    empty: sum.empty, emptyShare: total + sum.empty > 0 ? sum.empty / (total + sum.empty) : 0,
    grid: Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLUMNS }, (__, c) => (max > 0 ? (sum.cells[`c${c}r${r}`] || 0) / max : 0))),
  };
}
export const expiredUsage = (docs, now) => {
  const limit = weekStart(new Date(Number(now) - USAGE_KEEP_WEEKS * 7 * 86_400_000));
  return docs.filter((d) => d.week < limit);
};
