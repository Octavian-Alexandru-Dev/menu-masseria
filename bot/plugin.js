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
};

// Ruolo e nome dal documento staff/{uid} (useStaffSession in staff-shared.jsx).
async function identify({ db, uid, email }) {
  const staff = await db.get(`staff/${uid}`);
  if (!staff?.role || !manifest.roles.includes(staff.role)) return null;
  return { role: staff.role, name: staff.name || staff.username || email || "" };
}

export default { manifest, handlers, identify };
