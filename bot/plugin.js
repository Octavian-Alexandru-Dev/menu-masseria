// Strumenti del menù e cassa per l'assistente (interfaccia comune v1.1,
// Automation-BOT/contract/README.md).
//
// Questo file è dell'app, non del bot: chi cambia l'app aggiorna qui gli
// strumenti nello stesso commit. Stesse regole del plugin di HACCP:
// nessun import di Firebase o React (solo `ctx.db`, Firestore REST con il
// token della persona, quindi valgono firestore.rules), logica condivisa in
// src/core/, nessuna scrittura diretta (solo bozze da confermare).
import manifest from "./menu.manifest.json" with { type: "json" };
import { parsePriceToCents, formatCentsAsPrice } from "../src/core/money.js";
import { orderTotalCents } from "../src/core/orderTotals.js";
import { coversLabel, isBooked, buildReservation } from "../src/core/reservations.js";
import { buildOrderLine } from "../src/core/orderLine.js";
import { buildKitchenTicketPayload } from "../src/core/kitchenTicket.js";

const normalize = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const euro = (cents) => `€ ${formatCentsAsPrice(cents)}`;
const tsDate = (t) => (t && typeof t.toDate === "function" ? t.toDate() : t ? new Date(t) : null);
const STATUS = { confirmed: "confermata", pending: "confermata", started: "arrivati (tavolo aperto)", cancelled: "disdetta", no_show: "non presentati", rejected: "rifiutata" };

const handlers = {
  async menu_piatti_cerca({ testo, categoria }, ctx) {
    const menu = await ctx.db.get("menu/data");
    if (!menu) throw new ctx.ToolError("NOT_FOUND", "Il menù non è ancora stato pubblicato.");
    const n = normalize(testo);
    const c = normalize(categoria);
    const out = [];
    for (const cat of menu.categories || []) {
      if (c && !normalize(cat.name).includes(c)) continue;
      for (const item of cat.items || []) {
        const hay = normalize(`${item.name} ${item.description || ""} ${item.searchTags || ""} ${cat.name}`);
        if (n && !hay.includes(n)) continue;
        const cents = parsePriceToCents(item.price);
        out.push({
          id: item.id, nome: item.name, categoria: cat.name,
          prezzo: cents > 0 ? euro(cents) : item.price || "", descrizione: item.description || "",
          visibileAiClienti: item.visible !== false && cat.visible !== false && !item.staffOnly, soloStaff: !!item.staffOnly,
        });
      }
    }
    return ctx.ok({ totale: out.length, piatti: out.slice(0, 40), categorie: (menu.categories || []).map((x) => x.name) });
  },

  async menu_tavoli_riepilogo(_input, ctx) {
    const orders = await ctx.db.query("orders", { where: [["status", "==", "open"]] });
    const tavoli = orders
      .sort((a, b) => (a.tableNumber || 0) - (b.tableNumber || 0))
      .map((o) => {
        const opened = tsDate(o.openedAt);
        return {
          tavolo: o.tableNumber, nome: o.tableName || "", coperti: coversLabel(o.covers), cameriere: o.waiterName || "",
          apertoAlle: opened ? ctx.clock.formatTime(opened) : null,
          righe: (o.items || []).reduce((s, l) => s + (l.quantity || 0), 0),
          totaleProvvisorio: euro(orderTotalCents(o)),
        };
      });
    const total = orders.reduce((s, o) => s + orderTotalCents(o), 0);
    return ctx.ok({ tavoliAperti: tavoli.length, totaleProvvisorio: euro(total), tavoli });
  },

  async menu_prenotazioni_cerca({ data, al }, ctx) {
    const from = data || ctx.clock.today;
    const to = al || from;
    if (![from, to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) throw new ctx.ToolError("INVALID_INPUT", "Date nel formato AAAA-MM-GG.");
    // Stessa query dell'app (subscribeReservationsForRange): niente indice composito.
    const list = await ctx.db.query("reservations", { where: [["date", ">=", from], ["date", "<=", to]], orderBy: [["date", "asc"]] });
    const rows = list
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
      .map((r) => ({
        id: r.id, data: r.date, ora: r.time || "", nome: r.name, coperti: coversLabel(r.covers), tavolo: r.tableNumber || null,
        note: r.notes || "", stato: STATUS[r.status] || r.status,
      }));
    const booked = list.filter(isBooked);
    const people = booked.reduce((s, r) => s + (r.covers?.adults || 0) + (r.covers?.children || 0), 0);
    return ctx.ok({ dal: from, al: to, prenotazioniAttive: booked.length, persone: people, prenotazioni: rows });
  },

  async menu_prenotazione_prepara({ data, ora, nome, adulti, bambini = 0, telefono = "", note = "", tavolo = null }, ctx) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new ctx.ToolError("INVALID_INPUT", "La data va nel formato AAAA-MM-GG.");
    if (!/^\d{1,2}:\d{2}$/.test(ora)) throw new ctx.ToolError("INVALID_INPUT", "L'ora va nel formato HH:MM.");
    if (!(adulti >= 1)) throw new ctx.ToolError("INVALID_INPUT", "Serve almeno un adulto.");
    const time = ora.padStart(5, "0");
    const warnings = [];
    if (data < ctx.clock.today) warnings.push(`La data ${data} è già passata.`);
    const sameDay = await ctx.db.query("reservations", { where: [["date", ">=", data], ["date", "<=", data]], orderBy: [["date", "asc"]] });
    const dup = sameDay.find((r) => isBooked(r) && normalize(r.name) === normalize(nome));
    if (dup) warnings.push(`C'è già una prenotazione a nome ${dup.name} lo stesso giorno alle ${dup.time}.`);
    if (tavolo && sameDay.some((r) => isBooked(r) && r.tableNumber === tavolo && r.time === time)) warnings.push(`Il tavolo ${tavolo} è già prenotato alle ${time}.`);
    const covers = { adults: adulti, children: bambini || 0 };
    const doc = buildReservation({
      date: data, time, name: nome.trim(), phone: telefono.trim(), covers, notes: note.trim(), tableNumber: tavolo || null,
      createdByUid: ctx.user.uid, createdByName: ctx.user.name, via: ctx.via, conversationId: ctx.conversationId,
    }, ctx.db.SERVER_TIME);
    const [y, m, d] = data.split("-");
    return ctx.draft({
      summary: `Prenotazione: ${nome.trim()} · ${d}/${m}/${y} alle ${time} · ${coversLabel(covers)}${tavolo ? ` · tavolo ${tavolo}` : ""}${note.trim() ? ` · ${note.trim()}` : ""}`,
      preview: { data, ora: time, nome: nome.trim(), coperti: coversLabel(covers), tavolo: tavolo || null, note: note.trim() },
      warnings,
      writes: [{ op: "create", path: `reservations/${ctx.db.newId()}`, data: doc }],
    });
  },

  // Piatti aggiunti alla comanda di un tavolo già aperto, con lo scontrino per
  // la cucina: stesse scritture di "Invia comanda" (sala-shared.jsx →
  // sendOrderLinesWithKitchenTicket), in un'unica conferma. Le righe
  // esistenti restano identiche; se il tavolo cambia tra bozza e conferma
  // (un'altra comanda, una riga tolta) la conferma fallisce e si ripropone.
  async menu_comanda_prepara({ tavolo, righe }, ctx) {
    if (!Number.isInteger(tavolo) || tavolo < 1) throw new ctx.ToolError("INVALID_INPUT", "Serve il numero del tavolo.");
    if (!Array.isArray(righe) || righe.length === 0) throw new ctx.ToolError("INVALID_INPUT", "Quali piatti vanno in comanda?");
    const open = (await ctx.db.query("orders", { where: [["status", "==", "open"]] })).filter((o) => o.tableNumber === tavolo);
    if (open.length === 0) throw new ctx.ToolError("NOT_FOUND", `Il tavolo ${tavolo} non è aperto: aprilo dalla cassa o dal telefono, poi manda la comanda.`);
    if (open.length > 1) throw new ctx.ToolError("AMBIGUOUS", `Ci sono ${open.length} tavoli ${tavolo} aperti: quale?`, { candidates: open.map((o) => ({ id: o.id, nome: o.tableName || `Tavolo ${tavolo}` })) });
    const { doc: order, updateTime } = await ctx.db.get(`orders/${open[0].id}`, { meta: true });
    if (!order || order.status !== "open") throw new ctx.ToolError("NOT_FOUND", `Il tavolo ${tavolo} non è più aperto.`);
    const menu = await ctx.db.get("menu/data");
    if (!menu) throw new ctx.ToolError("NOT_FOUND", "Il menù non è ancora stato pubblicato.");
    const costs = (await ctx.db.get("menuCosts/data")) || {};
    // Piatti che il cameriere vede in sala: visibili, anche quelli "solo staff".
    const dishes = (menu.categories || []).flatMap((c) => (c.items || []).filter((i) => i.visible !== false).map((i) => ({ item: i, category: c })));

    const sentAt = ctx.clock.now;
    const lines = righe.map((r) => {
      const quantity = r.quantita == null ? 1 : r.quantita;
      if (!Number.isInteger(quantity) || quantity < 1) throw new ctx.ToolError("INVALID_INPUT", `Quantità non valida per "${r.piatto}".`);
      const { item, category } = findDish(ctx, dishes, r.piatto);
      return buildOrderLine({
        lineId: ctx.db.newId().slice(0, 8), menuItemId: item.id, name: item.name, price: item.price, quantity,
        categoryId: category.id, categoryName: category.name, notes: String(r.note || "").trim(), cost: costs[item.id] ?? null,
        sentBy: { uid: ctx.user.uid, name: ctx.user.name }, via: ctx.via,
      }, sentAt);
    });

    const writes = [{ op: "update", path: `orders/${order.id}`, ifUpdateTime: updateTime, fields: ["items"], data: { items: [...(order.items || []), ...lines] } }];
    const payload = buildKitchenTicketPayload(order, lines, menu, { now: sentAt, senderName: ctx.user.name, timeZone: ctx.clock.timeZone });
    if (payload) {
      writes.push({ op: "create", path: `printJobs/${ctx.db.newId()}`, data: {
        type: "kitchen", orderId: order.id, payload, status: "pending", createdAt: ctx.db.SERVER_TIME,
        requestedBy: { uid: ctx.user.uid, email: null }, claimedBy: null, claimedAt: null, finishedAt: null, error: null,
      } });
    }
    const label = order.tableName ? `${order.tableName} (tavolo ${tavolo})` : `Tavolo ${tavolo}`;
    const text = lines.map((l) => `${l.quantity}× ${l.name}${l.notes ? ` (${l.notes})` : ""}`).join(", ");
    const cents = lines.reduce((s, l) => s + parsePriceToCents(l.price) * l.quantity, 0);
    const warnings = [];
    if (!payload) warnings.push("Nessuno di questi piatti va in cucina: niente scontrino, solo il conto del tavolo.");
    if (payload?.addition) warnings.push("Il tavolo ha già piatti in cucina: lo scontrino esce come AGGIUNTA.");
    return ctx.draft({
      summary: `Comanda ${label}: ${text} · ${euro(cents)}`,
      preview: { tavolo, nome: order.tableName || "", righe: lines.map((l) => ({ piatto: l.name, quantita: l.quantity, note: l.notes, prezzo: l.price })), totaleRighe: euro(cents), scontrinoCucina: !!payload },
      warnings,
      writes,
    });
  },
};

// Un piatto per nome: esatto, poi "contiene" (come resolveOne del plugin HACCP).
function findDish(ctx, dishes, text) {
  const n = normalize(text);
  if (!n) throw new ctx.ToolError("INVALID_INPUT", "Manca il nome di un piatto.");
  const exact = dishes.filter((d) => normalize(d.item.name) === n);
  if (exact.length === 1) return exact[0];
  const partial = exact.length ? exact : dishes.filter((d) => normalize(d.item.name).includes(n) || (n.length > 3 && n.includes(normalize(d.item.name))));
  if (partial.length === 1) return partial[0];
  const candidates = (partial.length ? partial : dishes).slice(0, 8).map((d) => ({ id: d.item.id, nome: d.item.name }));
  if (partial.length > 1) throw new ctx.ToolError("AMBIGUOUS", `Più piatti corrispondono a "${text}": quale?`, { candidates });
  throw new ctx.ToolError("NOT_FOUND", `Nessun piatto del menù corrisponde a "${text}".`, { candidates });
}

// Ruolo e nome dal documento staff/{uid} (useStaffSession in staff-shared.jsx).
async function identify({ db, uid, email }) {
  const staff = await db.get(`staff/${uid}`);
  if (!staff?.role || !manifest.roles.includes(staff.role)) return null;
  return { role: staff.role, name: staff.name || staff.username || email || "" };
}

export default { manifest, handlers, identify };
