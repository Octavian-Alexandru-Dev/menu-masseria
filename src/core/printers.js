// Le stampanti del locale. Puro. Quella "della cassa" c'è sempre ed è scritta
// nel programma della cassa (menu Cassa › Impostazioni stampante): qui le altre
// (cucina, bar…), registrate in Impostazioni › Stampanti:
//   config/printers { printers: [{ id, name, host, port, prints }] }
// prints: cosa esce da quella stampante (chiavi di PRINT_KINDS); quello che
// nessuna ha scelto esce alla cassa. Le raggiunge la cassa, dalla rete del locale.
export const TILL_PRINTER = { id: "", name: "Stampante della cassa" };
export const DEFAULT_PORT = 9100;
export const MAX_PRINTERS = 10;

// Una stampa nuova è una voce qui (key = printJobs.type).
export const PRINT_KINDS = [
  { key: "kitchen", label: "Comande" },
  { key: "receipt", label: "Preconti" },
  { key: "prospetto", label: "Prospetto" },
  { key: "room", label: "Sala" },
  { key: "haccp", label: "Stato HACCP" },
];
const KINDS = new Set(PRINT_KINDS.map((k) => k.key));

/** Solo indirizzi della rete del locale: 192.168.x.x, 10.x.x.x, 172.16–31.x.x (127: prove su questo computer). */
export function isLocalAddress(host) {
  const parts = String(host || "").split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return false;
  const [a, b] = parts.map(Number);
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}
const isPort = (p) => Number.isInteger(p) && p >= 1 && p <= 65535;

export function normalizePrinters(data) {
  return (Array.isArray(data?.printers) ? data.printers : [])
    .filter((p) => p?.id && p.name && isLocalAddress(p.host))
    .map((p) => ({ id: p.id, name: p.name, host: p.host, port: isPort(p.port) ? p.port : DEFAULT_PORT, prints: (Array.isArray(p.prints) ? p.prints : []).filter((k) => KINDS.has(k)) }));
}

/** Dal modulo alla stampante da salvare. → { error, value } */
export function parsePrinter(form, others = []) {
  const value = { id: form.id, name: String(form.name || "").trim(), host: String(form.host || "").trim(), port: Number(form.port), prints: form.prints || [] };
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const rest = others.filter((p) => p.id !== value.id);
  const fail = (error) => ({ error, value: null });
  if (!value.name) return fail("Scrivi il nome della stampante, per esempio Cucina.");
  if (same(value.name, TILL_PRINTER.name) || rest.some((p) => same(p.name, value.name))) return fail("C'è già una stampante con questo nome.");
  if (!isLocalAddress(value.host)) return fail("Indirizzo non valido: è quello della rete del locale, per esempio 192.168.1.50.");
  if (!isPort(value.port)) return fail("Porta non valida: di solito è 9100.");
  if (rest.some((p) => p.host === value.host && p.port === value.port)) return fail("C'è già una stampante con questo indirizzo.");
  if (rest.length >= MAX_PRINTERS) return fail(`Al massimo ${MAX_PRINTERS} stampanti.`);
  return { error: null, value };
}

/** Una stampa esce da una stampante sola: scelta qui, si toglie dalle altre. */
export const withPrinter = (printers, printer) => {
  const others = printers.map((p) => (p.id === printer.id ? printer : { ...p, prints: p.prints.filter((k) => !printer.prints.includes(k)) }));
  return printers.some((p) => p.id === printer.id) ? others : [...others, printer];
};
export const withoutPrinter = (printers, id) => printers.filter((p) => p.id !== id);

/** Dove va una stampa: la stampante chiesta, o quella scelta per quel tipo; null = quella della cassa. */
export const printerFor = (printers, { type, printerId }) => printers.find((p) => (printerId ? p.id === printerId : p.prints.includes(type))) || null;

/** Cosa resta alla stampante della cassa. */
export const printsAtTill = (printers) => PRINT_KINDS.filter((k) => !printers.some((p) => p.prints.includes(k.key)));
export const printsText = (keys) => PRINT_KINDS.filter((k) => keys.includes(k.key)).map((k) => k.label).join(", ");
/** Per scegliere dove stampare: [{ value: id, label }], la cassa per prima. */
export const printerOptions = (printers) => [TILL_PRINTER, ...printers].map((p) => ({ value: p.id, label: p.name }));
