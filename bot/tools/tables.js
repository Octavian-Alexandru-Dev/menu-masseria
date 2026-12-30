// Tavoli aperti e comande: riepilogo, aprire, ordinare, cambiare un prezzo, cosa proporre.
import { parsePriceToCents, formatCentsAsPrice } from "../../src/core/money.js";
import { orderTotalCents } from "../../src/core/orderTotals.js";
import { coversLabel, isBooked } from "../../src/core/reservations.js";
import { buildOrderLine } from "../../src/core/orderLine.js";
import { buildKitchenTicketPayload } from "../../src/core/kitchenTicket.js";
import { buildOpenOrder, firstFreeTable } from "../../src/core/openOrder.js";
import { marksOf } from "../../src/core/seatKinds.js";
import { chosenTables, openOrderAt, tablesLabel, tablesOf } from "../../src/core/tables.js";
import { tableSuggestions, drinkPairings, menuEntries } from "../../src/core/upsell.js";
import { guessKind, kindOf } from "../../src/core/dishKinds.js";
import { normalize, euro, tsDate, tableText, linesCents, previewLines, linesText, euroToCents } from "../text.js";
import { findDish, findOpenTable } from "../find.js";
import { currentMenu } from "../menus.js";
import { isIncluded } from "../../src/core/menus.js";

// Righe della comanda dai nomi detti a voce: piatti che il cameriere vede in
// sala (visibili, anche quelli "solo staff").
// Per riga, oltre a piatto/quantita/note:
// - prezzo (euro, numero): prezzo diverso da quello del menù (concordato con
//   un gruppo, offerto = 0) con il motivo (default "Prezzo concordato"), come
//   la modifica della riga in cassa; obbligatorio per i piatti "su richiesta".
// - fuori_menu: piatto che non è nel menù (della casa, concordato): riga
//   senza menuItemId, categoria "Fuori menù", prezzo obbligatorio; cucina:
//   false se non va sullo scontrino della cucina (bevande, extra).
const OFF_MENU = "Fuori menù";

async function prepareLines(ctx, righe, order = null) {
  const menu = await currentMenu(ctx, { order, forOrder: true });
  if (!menu) throw new ctx.ToolError("NOT_FOUND", "Il menù non è ancora stato pubblicato.");
  const costs = (await ctx.db.get("menuCosts/data")) || {};
  const dishes = (menu.categories || []).flatMap((c) => (c.items || []).filter((i) => i.visible !== false).map((i) => ({ item: i, category: c })));
  const sentAt = ctx.clock.now;
  const lines = righe.map((r) => {
    const quantity = r.quantita == null ? 1 : r.quantita;
    if (!Number.isInteger(quantity) || quantity < 1) throw new ctx.ToolError("INVALID_INPUT", `Quantità non valida per "${r.piatto}".`);
    const cents = euroToCents(ctx, r.prezzo, r.piatto);
    const common = { lineId: ctx.db.newId().slice(0, 8), quantity, notes: String(r.note || "").trim(), sentBy: { uid: ctx.user.uid, name: ctx.user.name }, via: ctx.via };
    if (r.fuori_menu) {
      const name = String(r.piatto || "").trim().replace(/^./, (c) => c.toUpperCase());
      if (!name) throw new ctx.ToolError("INVALID_INPUT", "Manca il nome del piatto fuori menù.");
      if (cents == null) throw new ctx.ToolError("NEEDS_ACTION", `«${name}» è fuori menù: a che prezzo lo metto?`);
      return buildOrderLine({ ...common, menuItemId: null, name, price: formatCentsAsPrice(cents), categoryId: null, categoryName: OFF_MENU, cost: null, kitchenTicket: r.cucina === false ? false : undefined }, sentAt);
    }
    const { item, category } = findDish(ctx, dishes, r.piatto);
    const onRequest = !isIncluded(menu, item) && parsePriceToCents(item.price) <= 0;
    if (onRequest && cents == null) throw new ctx.ToolError("NEEDS_ACTION", `«${item.name}» è ${String(item.price || "").toLowerCase() || "senza prezzo"}: a che prezzo lo metto?`);
    const changed = cents != null && !onRequest && cents !== parsePriceToCents(item.price);
    return buildOrderLine({
      ...common, menuItemId: item.id, name: item.name,
      price: cents == null ? item.price : formatCentsAsPrice(cents),
      categoryId: category.id, categoryName: category.name, cost: costs[item.id] ?? null, coversIncluded: item.coversIncluded,
      originalPrice: changed ? item.price : null,
      priceNote: changed ? String(r.motivo || "").trim() || (cents === 0 ? "Offerto" : "Prezzo concordato") : null,
    }, sentAt);
  });
  return { menu, lines };
}

function kitchenJob(ctx, order, lines, menu) {
  const payload = buildKitchenTicketPayload(order, lines, menu, { now: ctx.clock.now, senderName: ctx.user.name, timeZone: ctx.clock.timeZone });
  if (!payload) return null;
  return { payload, write: { op: "create", path: `printJobs/${ctx.db.newId()}`, data: {
    type: "kitchen", orderId: order.id, payload, status: "pending", createdAt: ctx.db.SERVER_TIME,
    requestedBy: { uid: ctx.user.uid, email: null }, claimedBy: null, claimedAt: null, finishedAt: null, error: null,
  } } };
}

export const tablesTools = {
  async menu_tavoli_riepilogo(_input, ctx) {
    const orders = await ctx.db.query("orders", { where: [["status", "==", "open"]] });
    const tavoli = orders
      .sort((a, b) => (a.tableNumber || 0) - (b.tableNumber || 0))
      .map((o) => {
        const opened = tsDate(o.openedAt);
        return {
          tavolo: o.tableNumber, ...(tablesOf(o).length > 1 ? { tavoliUniti: tablesOf(o) } : {}), nome: o.tableName || "", coperti: coversLabel(o.covers), cameriere: o.waiterName || "",
          apertoAlle: opened ? ctx.clock.formatTime(opened) : null,
          righe: (o.items || []).reduce((s, l) => s + (l.quantity || 0), 0),
          totaleProvvisorio: euro(orderTotalCents(o)),
        };
      });
    const total = orders.reduce((s, o) => s + orderTotalCents(o), 0);
    return ctx.ok({ tavoliAperti: tavoli.length, totaleProvvisorio: euro(total), tavoli });
  },

  // Piatti aggiunti alla comanda di un tavolo già aperto, con lo scontrino per
  // la cucina: stesse scritture di "Invia comanda" (sala-shared.jsx →
  // sendOrderLinesWithKitchenTicket), in un'unica conferma. Le righe
  // esistenti restano identiche; se il tavolo cambia tra bozza e conferma
  // (un'altra comanda, una riga tolta) la conferma fallisce e si ripropone.
  // Il tavolo si indica col numero o col nome ("il tavolo Rossi").
  async menu_comanda_prepara({ tavolo, nome, righe }, ctx) {
    if (!(Number.isInteger(tavolo) && tavolo >= 1) && !String(nome || "").trim()) throw new ctx.ToolError("INVALID_INPUT", "Serve il numero o il nome del tavolo.");
    if (!Array.isArray(righe) || righe.length === 0) throw new ctx.ToolError("INVALID_INPUT", "Quali piatti vanno in comanda?");
    const openOrders = await ctx.db.query("orders", { where: [["status", "==", "open"]] });
    const found = findOpenTable(ctx, openOrders, { tavolo, nome });
    const { doc: order, updateTime } = await ctx.db.get(`orders/${found.id}`, { meta: true });
    if (!order || order.status !== "open") throw new ctx.ToolError("NOT_FOUND", `${tableText(found)} non è più aperto.`);
    const { menu, lines } = await prepareLines(ctx, righe, order);

    const writes = [{ op: "update", path: `orders/${order.id}`, ifUpdateTime: updateTime, fields: ["items"], data: { items: [...(order.items || []), ...lines] } }];
    const ticket = kitchenJob(ctx, order, lines, menu);
    if (ticket) writes.push(ticket.write);
    const text = linesText(lines);
    const cents = linesCents(lines);
    const warnings = [];
    if (!ticket) warnings.push("Nessuno di questi piatti va in cucina: niente scontrino, solo il conto del tavolo.");
    const proposte = tableSuggestions({ menu, lines: [...(order.items || []), ...lines], adults: order.covers?.adults || 0, children: order.covers?.children || 0 });
    if (ticket?.payload.addition) warnings.push("Il tavolo ha già piatti in cucina: lo scontrino esce come AGGIUNTA.");
    return ctx.draft({
      summary: `Comanda ${tableText(order)}: ${text} · ${euro(cents)}`,
      // chiave: una bozza nuova per lo stesso tavolo sostituisce quella non
      // ancora confermata (l'assistente la rifà con tutte le righe).
      preview: { chiave: `comanda:${order.id}`, tavolo: order.tableNumber, nome: order.tableName || "", righe: previewLines(lines), totaleRighe: euro(cents), scontrinoCucina: !!ticket },
      warnings,
      writes,
      result: { tavolo: order.tableNumber },
      info: { proposte },
    });
  },

  // Apre un tavolo (come "Nuovo tavolo" in sala) e, se ci sono, manda insieme
  // la prima comanda: una sola conferma, scritture atomiche (comanda nuova
  // con le righe + scontrino per la cucina + prenotazione di oggi avviata).
  // Numero libero scelto da sé se non viene detto.
  async menu_tavolo_prepara({ nome = "", tavolo = null, adulti, bambini = 0, note = "", righe = [] }, ctx) {
    const name = String(nome || "").trim();
    if (!(Number.isInteger(adulti) && adulti >= 1)) throw new ctx.ToolError("NEEDS_ACTION", "Quante persone ci sono al tavolo?");
    if (!(Number.isInteger(bambini) && bambini >= 0)) throw new ctx.ToolError("INVALID_INPUT", "Numero di bambini non valido.");
    if (tavolo != null && !(Number.isInteger(tavolo) && tavolo >= 1)) throw new ctx.ToolError("INVALID_INPUT", "Numero del tavolo non valido.");
    const openOrders = await ctx.db.query("orders", { where: [["status", "==", "open"]] });
    if (tavolo != null) {
      const busy = openOrderAt(openOrders, [tavolo]);
      if (busy) throw new ctx.ToolError("CONFLICT", `Il tavolo ${tavolo} è già aperto${busy.tableName ? ` (${busy.tableName})` : ""}: per aggiungere piatti manda una comanda a quel tavolo, oppure scegli un altro numero.`, { tavoloLibero: firstFreeTable(openOrders) });
    }
    const warnings = [];
    const sameName = name && openOrders.find((o) => normalize(o.tableName) === normalize(name));
    if (sameName) warnings.push(`C'è già un tavolo aperto a nome ${sameName.tableName} (tavolo ${sameName.tableNumber}): se è lo stesso, annulla e manda la comanda a quello.`);

    // Prenotazione di oggi con lo stesso nome: si avvia come dalla sala
    // (startReservation in reservationsData.js).
    const today = await ctx.db.query("reservations", { where: [["date", ">=", ctx.clock.today], ["date", "<=", ctx.clock.today]], orderBy: [["date", "asc"]] });
    const booking = name ? today.filter(isBooked).find((r) => normalize(r.name) === normalize(name)) : null;
    let bookingMeta = null;
    if (booking) bookingMeta = await ctx.db.get(`reservations/${booking.id}`, { meta: true });
    const number = tavolo ?? booking?.tableNumber ?? firstFreeTable(openOrders);
    if (booking && (tavolo == null || tablesOf(booking).includes(tavolo)) && openOrderAt(openOrders, tablesOf(booking))) {
      throw new ctx.ToolError("CONFLICT", `La prenotazione di ${booking.name} è al ${tablesLabel(booking).toLowerCase()}, che però è già aperto: a che tavolo li metto?`, { tavoloLibero: firstFreeTable(openOrders) });
    }

    const { menu, lines } = Array.isArray(righe) && righe.length ? await prepareLines(ctx, righe) : { menu: await currentMenu(ctx, { forOrder: true }), lines: [] };
    const id = ctx.db.newId();
    const data = buildOpenOrder({
      tableNumber: number, tables: chosenTables(number, booking), tableName: name, adults: adulti, children: bambini, notes: String(note || "").trim(),
      waiterUid: ctx.user.uid, waiterName: ctx.user.name, coperto: menu?.coperto, guestMarks: marksOf(booking), items: lines, via: ctx.via, conversationId: ctx.conversationId,
    }, ctx.db.SERVER_TIME);
    const writes = [{ op: "create", path: `orders/${id}`, data }];
    const order = { id, ...data, items: [] };
    const ticket = lines.length ? kitchenJob(ctx, order, lines, menu) : null;
    if (ticket) writes.push(ticket.write);
    if (booking && bookingMeta?.doc) {
      writes.push({ op: "update", path: `reservations/${booking.id}`, ifUpdateTime: bookingMeta.updateTime, fields: ["status", "orderId", "startedAt"], data: { status: "started", orderId: id, startedAt: ctx.db.SERVER_TIME } });
    }
    const covers = coversLabel({ adults: adulti, children: bambini });
    const cents = linesCents(lines);
    const proposte = tableSuggestions({ menu, lines, adults: adulti, children: bambini, booking });
    if (lines.length && !ticket) warnings.push("Nessuno di questi piatti va in cucina: niente scontrino, solo il conto del tavolo.");
    const label = name ? `${name} (tavolo ${number})` : `Tavolo ${number}`;
    return ctx.draft({
      summary: `Apro ${label} · ${covers}${booking ? ` · prenotazione delle ${booking.time || "—"}` : ""}${lines.length ? ` · comanda: ${linesText(lines)} · ${euro(cents)}` : ""}`,
      preview: { chiave: `tavolo:${normalize(name) || number}`, tavolo: number, nome: name, coperti: covers, prenotazione: booking ? booking.time || true : null, righe: previewLines(lines), totaleRighe: lines.length ? euro(cents) : null, scontrinoCucina: !!ticket },
      warnings,
      writes,
      result: { tavolo: number },
      info: { proposte, prenotazione: booking ? { ora: booking.time || "", coperti: coversLabel(booking.covers), note: booking.notes || "" } : null },
    });
  },

  // Cambia il prezzo di un piatto già in comanda su un tavolo aperto (menù
  // concordato con un gruppo, piatto offerto, sconto): come la modifica della
  // riga in cassa (OrderUi.jsx), price = prezzo applicato, originalPrice =
  // prezzo del menù, priceNote = motivo stampato sul preconto. Vale per
  // tutte le righe di quel piatto sul tavolo.
  async menu_prezzo_prepara({ tavolo, nome, piatto, prezzo, motivo = "" }, ctx) {
    if (!(Number.isInteger(tavolo) && tavolo >= 1) && !String(nome || "").trim()) throw new ctx.ToolError("INVALID_INPUT", "Serve il numero o il nome del tavolo.");
    const cents = euroToCents(ctx, prezzo, piatto);
    if (cents == null) throw new ctx.ToolError("NEEDS_ACTION", `A che prezzo metto ${piatto ? `«${piatto}»` : "il piatto"}?`);
    const openOrders = await ctx.db.query("orders", { where: [["status", "==", "open"]] });
    const found = findOpenTable(ctx, openOrders, { tavolo, nome });
    const { doc: order, updateTime } = await ctx.db.get(`orders/${found.id}`, { meta: true });
    if (!order || order.status !== "open") throw new ctx.ToolError("NOT_FOUND", `${tableText(found)} non è più aperto.`);
    const items = order.items || [];
    const names = [...new Set(items.map((l) => l.name))];
    const dish = findDish(ctx, names.map((n) => ({ item: { id: n, name: n }, category: {} })), piatto, `al ${tableText(order)}`);
    const target = dish.item.name;
    const first = items.find((l) => l.name === target);
    const menuCents = parsePriceToCents(first.originalPrice || first.price);
    const back = cents === menuCents;
    const price = formatCentsAsPrice(cents);
    const note = String(motivo || "").trim() || (cents === 0 ? "Offerto" : "Prezzo concordato");
    let before = 0;
    let qty = 0;
    const updated = items.map((l) => {
      if (l.name !== target) return l;
      before += parsePriceToCents(l.price) * l.quantity;
      qty += l.quantity;
      return { ...l, price, originalPrice: back ? null : l.originalPrice || l.price, priceNote: back ? null : note };
    });
    return ctx.draft({
      summary: `Prezzo ${tableText(order)}: ${qty}× ${target} a € ${price}${back ? " (prezzo del menù)" : ` (${note})`} · ${euro(before)} → ${euro(cents * qty)}`,
      preview: { tavolo: order.tableNumber, nome: order.tableName || "", piatto: target, quantita: qty, prezzo: `€ ${price}`, motivo: back ? null : note, prima: euro(before), dopo: euro(cents * qty) },
      warnings: cents > menuCents ? ["Il prezzo nuovo è più alto di quello del menù."] : [],
      writes: [{ op: "update", path: `orders/${order.id}`, ifUpdateTime: updateTime, fields: ["items"], data: { items: updated } }],
      result: { tavolo: order.tableNumber },
    });
  },

  // Cosa proporre da bere (e la linea della casa: Menù completo, menù
  // bambini) per dei piatti o per un tavolo aperto. Solo lettura, dalle
  // descrizioni del menù (src/core/upsell.js).
  async menu_abbinamenti_cerca({ piatti = [], tavolo, nome }, ctx) {
    const menu = await currentMenu(ctx, { forOrder: true });
    if (!menu) throw new ctx.ToolError("NOT_FOUND", "Il menù non è ancora stato pubblicato.");
    if ((Number.isInteger(tavolo) && tavolo >= 1) || String(nome || "").trim()) {
      const openOrders = await ctx.db.query("orders", { where: [["status", "==", "open"]] });
      const order = findOpenTable(ctx, openOrders, { tavolo, nome });
      return ctx.ok({
        tavolo: tableText(order), coperti: coversLabel(order.covers),
        proposte: tableSuggestions({ menu, lines: order.items || [], adults: order.covers?.adults || 0, children: order.covers?.children || 0 }) || {},
      });
    }
    const entries = menuEntries(menu);
    const kinds = (Array.isArray(piatti) ? piatti : []).map((p) => {
      try { const d = findDish(ctx, entries, p); return kindOf(d.item, d.category); } catch { return guessKind({ name: p }); }
    });
    return ctx.ok({ piatti, bevande: drinkPairings(menu, kinds) });
  },
};
