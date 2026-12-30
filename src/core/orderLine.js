// Riga di una comanda (orders/{id}.items[]): stessa forma dall'app (cassa e
// telefoni dei camerieri, src/orders.js) e dall'assistente (bot/plugin.js).
// Puro: `sentAt` lo passa chi chiama (l'app Timestamp.now(), il bot una Date),
// perché arrayUnion e gli elementi di un array non accettano serverTimestamp().
//
// originalPrice/priceNote: impostati quando il prezzo cambia alla cassa (un
// piatto offerto, uno sconto — vedi TillSala.jsx): `price` resta il prezzo
// davvero applicato, così ogni totale (preconto, storico, statistiche) torna
// senza casi speciali; originalPrice tiene il prezzo del menù e priceNote il
// motivo stampato sul preconto ("Offerto", "Sconto 20%").
// sentBy/via: facoltativi, solo per le righe mandate dall'assistente.
// kitchenTicket: solo per le righe fuori menù (senza menuItemId) che non
// passano dalla cucina (es. una bottiglia portata dal cliente): false le
// tiene fuori dallo scontrino della cucina (kitchenTicket.js).
// coversIncluded: un prezzo fisso che comprende il coperto (orderTotals.js); sta
// sulla riga, così un conto già iniziato non cambia se poi cambia il menù.
export function buildOrderLine({ lineId, menuItemId, name, price, quantity, categoryId, categoryName, notes, cost, originalPrice, priceNote, sentBy, via, kitchenTicket, coversIncluded }, sentAt) {
  const line = {
    lineId,
    menuItemId: menuItemId || null,
    name,
    price,
    quantity,
    categoryId: categoryId || null,
    categoryName: categoryName || "",
    notes: notes || "",
    cost: cost || null,
    originalPrice: originalPrice || null,
    priceNote: priceNote || null,
    status: "sent",
    sentAt,
    outAt: null,
  };
  if (kitchenTicket === false) line.kitchenTicket = false;
  if (coversIncluded) line.coversIncluded = true;
  if (sentBy) line.sentBy = sentBy;
  if (via) line.via = via;
  return line;
}
