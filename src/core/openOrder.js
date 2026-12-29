// Comanda di un tavolo appena aperto (orders/{id}): stessa forma dall'app
// (openOrder in src/orders.js, cassa e telefoni) e dall'assistente
// (menu_tavolo_prepara in bot/plugin.js). Puro: `serverTime` è il segnaposto
// dell'ora del server di chi scrive (serverTimestamp() nell'app, quello del
// bot nel bot). `items`: righe già pronte (buildOrderLine) se il tavolo si
// apre insieme alla prima comanda, come fa l'assistente.
import { tableFields, tablesOf } from "./tables.js";

// `tables`: tutti i tavoli, se il gruppo ne occupa più d'uno (core/tables.js).
export function buildOpenOrder({ tableNumber, tables, tableName, adults, children, notes, waiterUid, waiterName, coperto, guestMarks = [], items = [], via = null, conversationId = null }, serverTime) {
  return {
    ...tableFields(tables?.length ? tables : [tableNumber]),
    tableName: tableName || "",
    covers: { adults: adults || 0, children: children || 0 },
    coperto: { adults: coperto?.adults || "0,00", children: coperto?.children || "0,00" },
    notes: notes || "",
    ...(guestMarks.length > 0 ? { guestMarks } : {}), // core/seatKinds.js
    waiterUid,
    waiterName,
    status: "open",
    openedAt: serverTime,
    closedAt: null,
    expireAt: null,
    items,
    ...(via ? { via, conversationId: conversationId || null } : {}),
  };
}

// Primo numero di tavolo libero (nessuna comanda aperta con quel numero).
export function firstFreeTable(openOrders) {
  const used = new Set(openOrders.flatMap(tablesOf));
  let n = 1;
  while (used.has(n)) n += 1;
  return n;
}
