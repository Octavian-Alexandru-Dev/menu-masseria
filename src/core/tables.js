// I tavoli occupati da una prenotazione o da una comanda: uno solo, o più
// tavoli uniti. È l'UNICO posto dove sta scritto chi siede dove; la piantina
// (floorPlan.js) salva solo la posizione dei tavoli, così le due cose non
// possono contraddirsi.
//
//   tableNumber  il primo tavolo (c'era già prima dei tavoli uniti)
//   tables       tutti i tavoli, il primo compreso
// Puro: usato dall'app e dall'assistente.

const clean = (list) => [...new Set((list || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];

/**
 * Tavoli di un documento. Se `tables` non contiene `tableNumber`, il numero è
 * stato cambiato da chi non conosce i tavoli uniti (documento vecchio, versione
 * precedente dell'app ancora aperta): vale il numero.
 */
export function tablesOf(doc) {
  const first = Number(doc?.tableNumber) || null;
  if (!first) return [];
  const tables = clean(doc.tables);
  return tables.includes(first) ? tables : [first];
}

/** I campi da salvare: sempre tutti e due, insieme. */
export function tableFields(tables) {
  const list = clean(tables);
  return { tableNumber: list[0] ?? null, tables: list };
}

export const tablesText = (tables) => (tables || []).join(" + ");
/** "Tavolo 6", "Tavoli 10 + 11", "" senza tavolo. */
export function tablesLabel(doc) {
  const tables = tablesOf(doc);
  if (tables.length === 0) return "";
  return `${tables.length > 1 ? "Tavoli" : "Tavolo"} ${tablesText(tables)}`;
}

/** La comanda aperta che occupa uno di questi tavoli (esclusa `exceptId`), o null. */
export function openOrderAt(orders, tables, exceptId = null) {
  return (orders || []).find((o) => o.id !== exceptId && tablesOf(o).some((n) => tables.includes(n))) || null;
}

/**
 * I tavoli scelti con il numero: avviando una prenotazione con il suo numero
 * restano tutti i suoi tavoli uniti; con un altro numero vale solo quello.
 */
export const chosenTables = (number, reservation = null) => (reservation && number === reservation.tableNumber ? tablesOf(reservation) : number ? [number] : []);
