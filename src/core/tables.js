// I tavoli occupati da una prenotazione o da una comanda: uno solo, o più
// tavoli uniti, che per chi lavora sono UN tavolo con il numero più piccolo. È l'UNICO posto dove sta scritto chi siede dove; la piantina
// (floorPlan.js) salva solo la posizione dei tavoli, così le due cose non
// possono contraddirsi.
//
//   tableNumber  il numero che si legge ovunque: il più piccolo dei tavoli uniti
//   tables       tutti i tavoli, in ordine (servono per separarli)
// Puro: usato dall'app e dall'assistente.

/** Numeri validi, senza doppioni, dal più piccolo: il primo è il numero del tavolo. */
export const tableList = (list) => [...new Set((list || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);

/**
 * Tavoli di un documento. Se `tables` non contiene `tableNumber`, il numero è
 * stato cambiato da chi non conosce i tavoli uniti (documento vecchio, versione
 * precedente dell'app ancora aperta): vale il numero.
 */
export function tablesOf(doc) {
  const first = Number(doc?.tableNumber) || null;
  if (!first) return [];
  const tables = tableList(doc.tables);
  return tables.includes(first) ? tables : [first];
}

/** I campi da salvare: sempre tutti e due, insieme. */
export function tableFields(tables) {
  const list = tableList(tables);
  return { tableNumber: list[0] ?? null, tables: list };
}

export const tablesText = (tables) => (tables || []).join(" + ");
/** "Tavolo 6" (il 10 e l'11 uniti sono il "Tavolo 10"), "" senza tavolo. */
export function tablesLabel(doc) {
  const [number] = tablesOf(doc);
  return number ? `Tavolo ${number}` : "";
}
/** "2 tavoli uniti", "" se è uno solo. Quali non si dice: chi lavora legge un numero solo. */
export const joinedText = (tables) => (tables.length > 1 ? `${tables.length} tavoli uniti` : "");
/** "10", o "10 (2 tavoli uniti)". */
export const numberText = (tables) => (tables.length > 1 ? `${tables[0]} (${joinedText(tables)})` : String(tables[0] ?? ""));

/** La comanda aperta che occupa uno di questi tavoli (esclusa `exceptId`), o null. */
export function openOrderAt(orders, tables, exceptId = null) {
  return (orders || []).find((o) => o.id !== exceptId && tablesOf(o).some((n) => tables.includes(n))) || null;
}

/**
 * I tavoli scelti con il numero: quello di un tavolo unito (`joined`: i gruppi
 * di tavoli liberi già attaccati) li prende tutti, come quello della
 * prenotazione che si avvia; con un altro numero vale solo quello.
 */
export function chosenTables(number, reservation = null, joined = []) {
  if (!number) return [];
  return [tablesOf(reservation), ...joined].find((tables) => tables.includes(number)) || [number];
}
