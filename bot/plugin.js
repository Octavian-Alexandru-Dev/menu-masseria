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
import { buildKitchenTicketPayload, itemGoesToKitchen, defaultKitchenTicketForCategory } from "../src/core/kitchenTicket.js";
import { menuEdits, combineEdits, MenuEditError, ON_REQUEST_PRICE, isOnRequestPrice } from "../src/core/menuEdit.js";
import { buildOpenOrder, firstFreeTable } from "../src/core/openOrder.js";
import { chosenTables, openOrderAt, tablesLabel, tablesOf } from "../src/core/tables.js";
import { analyzeSales, compareAggregates, aggregateOrders, dayRangeIn, SALES_GROUPS, SALES_SORTS } from "../src/core/salesStats.js";
import { defaultRepeatableForCategory } from "../src/core/orderingOptions.js";
import { tableSuggestions, drinkPairings, menuEntries } from "../src/core/upsell.js";
import { DISH_KINDS, guessKind, kindLabel, kindOf, parseKind } from "../src/core/dishKinds.js";
import { normalizeNews, buildNewsDoc, newsStatus, newsOnSite, newsForStaff, newsKindLabel, NEWS_STATUS_LABEL } from "../src/core/siteNews.js";

const normalize = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const euro = (cents) => `€ ${formatCentsAsPrice(cents)}`;
const tsDate = (t) => (t && typeof t.toDate === "function" ? t.toDate() : t ? new Date(t) : null);
const STATUS = { confirmed: "confermata", pending: "confermata", started: "arrivati (tavolo aperto)", cancelled: "disdetta", no_show: "non presentati", rejected: "rifiutata" };

// Novità del sito: nomi italiani dello strumento ↔ campi del documento news.
const NEWS_KIND_IN = { serata: "event", offerta: "offer", avviso: "news" };
const NEWS_KIND_OUT = { event: "serata", offer: "offerta", news: "avviso" };
const dmy = (day) => (day ? day.split("-").reverse().join("/") : "");
const newsRow = (n, today) => ({
  id: n.id, tipo: NEWS_KIND_OUT[n.kind] || "avviso", titolo: n.title, testo: n.text || "", dataSerata: n.eventDate || null,
  prezzo: n.price || "", dal: n.showFrom || null, al: n.showUntil || null, pubblicata: n.published !== false,
  stato: NEWS_STATUS_LABEL[newsStatus(n, today)],
});
// Solo i campi da mostrare ai clienti (niente autori, niente bozze).
const newsPublic = (n) => ({
  id: n.id, kind: n.kind, title: n.title, text: n.text || "", eventDate: n.eventDate || null,
  price: n.price || "", showFrom: n.showFrom || null, showUntil: n.showUntil || null, published: true,
});

const handlers = {
  async menu_novita_cerca({ testo }, ctx) {
    const all = await ctx.db.query("news");
    const n = normalize(testo);
    const found = n ? all.filter((x) => normalize(`${x.title} ${x.text || ""}`).includes(n)) : all;
    const rows = newsForStaff(found, ctx.clock.today).map((x) => newsRow(x, ctx.clock.today));
    return ctx.ok({ totale: rows.length, sulSitoOra: newsOnSite(all, ctx.clock.today).map((x) => x.title), novita: rows.slice(0, 30) });
  },

  // Una novità per la sezione "In evidenza" della landing: nuova, o (con id)
  // cambiata / tolta dal sito. Stessi controlli e stesso documento di
  // Impostazioni > Novità sul sito (src/core/siteNews.js).
  async menu_novita_prepara({ id, tipo, titolo, testo, data_serata, prezzo, dal, al, pubblicata }, ctx) {
    const today = ctx.clock.today;
    let existing = null;
    if (id) {
      existing = await ctx.db.get(`news/${id}`);
      if (!existing) throw new ctx.ToolError("NOT_FOUND", "Questa novità non c'è più: cercala di nuovo con menu_novita_cerca.");
    }
    if (tipo != null && !NEWS_KIND_IN[tipo]) throw new ctx.ToolError("INVALID_INPUT", "tipo: serata, offerta o avviso.");
    const pick = (v, old) => (v === undefined ? old : v);
    const input = {
      kind: tipo ? NEWS_KIND_IN[tipo] : existing?.kind || (data_serata ? "event" : "news"),
      title: pick(titolo, existing?.title),
      text: pick(testo, existing?.text),
      eventDate: pick(data_serata, existing?.eventDate),
      price: pick(prezzo, existing?.price),
      showFrom: pick(dal, existing ? existing.showFrom : today),
      showUntil: pick(al, existing?.showUntil),
      published: pick(pubblicata, existing ? existing.published !== false : true),
    };
    const { values, errors } = normalizeNews(input);
    if (errors.length) throw new ctx.ToolError("INVALID_INPUT", errors.join(" "));

    const warnings = [];
    if (values.eventDate && values.eventDate < today) warnings.push(`La data della serata (${dmy(values.eventDate)}) è già passata.`);
    if (values.showUntil && values.showUntil < today) warnings.push("La data di fine è già passata: sul sito non si vedrà.");
    const status = newsStatus(values, today);
    const where = { live: "sul sito da subito", scheduled: `sul sito dal ${dmy(values.showFrom)}`, draft: "non pubblicata (tolta dal sito)", expired: "finita, non si vedrà" }[status];
    const doc = buildNewsDoc(values, { uid: ctx.user.uid, name: ctx.user.name, via: ctx.via, conversationId: ctx.conversationId }, ctx.db.SERVER_TIME);
    const path = existing ? `news/${existing.id}` : `news/${ctx.db.newId()}`;
    // In modifica si riscrivono i campi della novità; chi e quando l'ha
    // creata restano (createdAt fuori dai dati: sarebbe di nuovo l'ora del server).
    const changes = Object.fromEntries(Object.entries(doc).filter(([k]) => k !== "createdAt" && k !== "createdBy"));
    const write = existing
      ? { op: "update", path, fields: Object.keys(changes), data: changes }
      : { op: "create", path, data: doc };
    const when = values.eventDate ? ` · ${dmy(values.eventDate)}` : "";
    return ctx.draft({
      summary: `${existing ? "Novità sul sito, modifica" : "Novità sul sito"}: ${newsKindLabel(values.kind)} «${values.title}»${when}${values.price ? ` · ${values.price}` : ""} · ${where}`,
      preview: {
        chiave: existing ? `novita:${existing.id}` : undefined,
        tipo: NEWS_KIND_OUT[values.kind], titolo: values.title, testo: values.text, dataSerata: values.eventDate, prezzo: values.price,
        dal: values.showFrom, al: values.showUntil, pubblicata: values.published,
      },
      warnings,
      writes: [write],
      result: { id: path.split("/")[1] },
    });
  },

  async menu_piatti_cerca({ testo, categoria }, ctx) {
    const menu = await ctx.db.get("menu/data");
    if (!menu) throw new ctx.ToolError("NOT_FOUND", "Il menù non è ancora stato pubblicato.");
    // Il costo interno solo a chi gestisce il menù (come la cassa: TillMenu è per gli admin).
    const costs = MENU_ADMINS.includes(ctx.user.role) ? (await ctx.db.get("menuCosts/data")) || {} : null;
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
          id: item.id, nome: item.name, categoria: cat.name, categoriaId: cat.id,
          prezzo: cents > 0 ? euro(cents) : item.price || "", descrizione: item.description || "",
          visibileAiClienti: item.visible !== false && cat.visible !== false && !item.staffOnly, soloStaff: !!item.staffOnly,
          nascosto: item.visible === false, inComanda: itemGoesToKitchen(item),
          tipo: kindOf(item, cat), etichetta: item.tag || "", paroleChiave: item.searchTags || "", foto: !!item.image,
          ...(costs ? { costo: costs[item.id] ? `€ ${costs[item.id]}` : null } : {}),
        });
      }
    }
    return ctx.ok({
      totale: out.length, piatti: out.slice(0, 40),
      categorie: (menu.categories || []).map((x) => ({ id: x.id, nome: x.name, sottotitolo: x.subtitle || "", visibile: x.visible !== false, piatti: (x.items || []).length })),
    });
  },

  // Impostazioni del menù (MenuSettings.jsx > Locale e grafica, Coperto e
  // ricerca, Link e social): com'è adesso, per cambiarle con menu_carta_prepara.
  async menu_carta_leggi(_input, ctx) {
    const menu = await ctx.db.get("menu/data");
    if (!menu) throw new ctx.ToolError("NOT_FOUND", "Il menù non è ancora stato pubblicato.");
    const link = (g, k) => ({ url: menu[g]?.[k]?.url || "", visibile: menu[g]?.[k]?.visible === true });
    return ctx.ok({
      nomeLocale: menu.restaurantName || "", luogo: menu.location || "", sottotitolo: menu.tagline || "", notaPiePagina: menu.footerNote || "",
      tema: menu.theme || "minimal", temi: Object.keys(THEMES_IT),
      copertoAdulti: menu.coperto?.adults || "", copertoBambini: menu.coperto?.children || "", ricerca: menu.searchEnabled !== false,
      link: Object.fromEntries(LINKS.map(([g, k]) => [k, link(g, k)])),
      lingue: Object.keys(menu.translations || {}),
      categorie: (menu.categories || []).map((x) => ({ id: x.id, nome: x.name, sottotitolo: x.subtitle || "", visibile: x.visible !== false, piatti: (x.items || []).length })),
    });
  },

  // Gestione menù dalla chat: piatti, categorie e impostazioni in UNA bozza
  // (il menù è un solo documento: due bozze non si possono unire). Stesse
  // modifiche della cassa (src/core/menuEdit.js), applicate al menù com'è
  // sul server; la conferma fallisce se nel frattempo è cambiato.
  async menu_carta_prepara({ piatti = [], categorie = [], impostazioni = null }, ctx) {
    if (!MENU_ADMINS.includes(ctx.user.role)) throw new ctx.ToolError("FORBIDDEN", "Il menù lo modificano solo il proprietario e gli amministratori.");
    if (!piatti.length && !categorie.length && !impostazioni) throw new ctx.ToolError("INVALID_INPUT", "Nessuna modifica indicata.");
    const { doc: menu, updateTime } = await ctx.db.get("menu/data", { meta: true });
    if (!menu) throw new ctx.ToolError("NOT_FOUND", "Il menù non esiste ancora: crealo da un backup nella cassa.");
    const costsMeta = await ctx.db.get("menuCosts/data", { meta: true });
    const plan = planMenuChanges(ctx, menu, { piatti, categorie, impostazioni });

    let next;
    try {
      next = combineEdits(...plan.edits)(menu);
    } catch (err) {
      if (err instanceof MenuEditError) throw new ctx.ToolError("INVALID_INPUT", err.message);
      throw err;
    }
    const nextData = { ...next };
    delete nextData.id; // aggiunto dalla lettura, non è un campo del documento
    if (JSON.stringify(nextData).length > MAX_MENU_BYTES) throw new ctx.ToolError("INVALID_INPUT", "Il menù diventerebbe troppo grande per essere salvato.");
    const fields = Object.keys(nextData).filter((k) => JSON.stringify(nextData[k]) !== JSON.stringify(menu[k]));
    const writes = [];
    if (fields.length) writes.push({ op: "update", path: "menu/data", ifUpdateTime: updateTime, fields, data: Object.fromEntries(fields.map((k) => [k, nextData[k]])) });
    if (Object.keys(plan.costs).length) {
      writes.push(costsMeta.doc
        ? { op: "update", path: "menuCosts/data", ifUpdateTime: costsMeta.updateTime, fields: Object.keys(plan.costs).map(fieldPath), data: plan.costs }
        : { op: "create", path: "menuCosts/data", data: plan.costs });
    }
    if (!writes.length) throw new ctx.ToolError("INVALID_INPUT", "Il menù è già così: nessuna modifica da fare.");
    return ctx.draft({
      summary: `Menù: ${plan.lines.join(" · ")}`.slice(0, 1500),
      preview: { chiave: "carta", modifiche: plan.lines },
      warnings: plan.warnings,
      writes,
      result: plan.created.length ? { nuovi: plan.created } : {},
    });
  },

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

  async menu_prenotazioni_cerca({ data, al }, ctx) {
    const from = data || ctx.clock.today;
    const to = al || from;
    if (![from, to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) throw new ctx.ToolError("INVALID_INPUT", "Date nel formato AAAA-MM-GG.");
    // Stessa query dell'app (subscribeReservationsForRange): niente indice composito.
    const list = await ctx.db.query("reservations", { where: [["date", ">=", from], ["date", "<=", to]], orderBy: [["date", "asc"]] });
    const rows = list
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
      .map((r) => ({
        id: r.id, data: r.date, ora: r.time || "", nome: r.name, coperti: coversLabel(r.covers), tavolo: r.tableNumber || null, ...(tablesOf(r).length > 1 ? { tavoliUniti: tablesOf(r) } : {}),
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
    if (tavolo && sameDay.some((r) => isBooked(r) && tablesOf(r).includes(tavolo) && r.time === time)) warnings.push(`Il tavolo ${tavolo} è già prenotato alle ${time}.`);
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
  // Il tavolo si indica col numero o col nome ("il tavolo Rossi").
  async menu_comanda_prepara({ tavolo, nome, righe }, ctx) {
    if (!(Number.isInteger(tavolo) && tavolo >= 1) && !String(nome || "").trim()) throw new ctx.ToolError("INVALID_INPUT", "Serve il numero o il nome del tavolo.");
    if (!Array.isArray(righe) || righe.length === 0) throw new ctx.ToolError("INVALID_INPUT", "Quali piatti vanno in comanda?");
    const openOrders = await ctx.db.query("orders", { where: [["status", "==", "open"]] });
    const found = findOpenTable(ctx, openOrders, { tavolo, nome });
    const { doc: order, updateTime } = await ctx.db.get(`orders/${found.id}`, { meta: true });
    if (!order || order.status !== "open") throw new ctx.ToolError("NOT_FOUND", `${tableText(found)} non è più aperto.`);
    const { menu, lines } = await prepareLines(ctx, righe);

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
    if (booking && [null, undefined, booking.tableNumber].includes(tavolo) && openOrderAt(openOrders, tablesOf(booking))) {
      throw new ctx.ToolError("CONFLICT", `La prenotazione di ${booking.name} è ${tablesOf(booking).length > 1 ? `ai ${tablesLabel(booking).toLowerCase()}, che però sono occupati` : `al ${tablesLabel(booking).toLowerCase()}, che però è già aperto`}: a che tavolo li metto?`, { tavoloLibero: firstFreeTable(openOrders) });
    }

    const { menu, lines } = Array.isArray(righe) && righe.length ? await prepareLines(ctx, righe) : { menu: await ctx.db.get("menu/data"), lines: [] };
    const id = ctx.db.newId();
    const data = buildOpenOrder({
      tableNumber: number, tables: chosenTables(number, booking), tableName: name, adults: adulti, children: bambini, notes: String(note || "").trim(),
      waiterUid: ctx.user.uid, waiterName: ctx.user.name, coperto: menu?.coperto, items: lines, via: ctx.via, conversationId: ctx.conversationId,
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
    const menu = await ctx.db.get("menu/data");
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

  // Analisi delle vendite sulle comande chiuse (le stesse della Dashboard
  // statistiche): periodo, raggruppamento, filtri, confronto. I numeri li
  // calcola src/core/salesStats.js, mai il modello.
  async menu_incassi_riepilogo(input, ctx) {
    const { dal, al, raggruppa = "nessuno", ordina, limite = 10, cameriere, piatto, categoria, confronta_dal: cDal, confronta_al: cAl, chiusure_automatiche: auto = true } = input;
    const from = dal || ctx.clock.today;
    const to = al || from;
    checkRange(ctx, from, to);
    if (!!cDal !== !!cAl) throw new ctx.ToolError("INVALID_INPUT", "Per il confronto servono confronta_dal e confronta_al.");
    if (cDal) checkRange(ctx, cDal, cAl);
    if (raggruppa && !SALES_GROUPS.includes(raggruppa)) throw new ctx.ToolError("INVALID_INPUT", `raggruppa: uno tra ${SALES_GROUPS.join(", ")}.`);
    if (ordina && !SALES_SORTS.includes(ordina)) throw new ctx.ToolError("INVALID_INPUT", `ordina: uno tra ${SALES_SORTS.join(", ")}.`);
    const spec = { raggruppa, ordina, limite, filtro: { cameriere, piatto, categoria }, includiChiusureAutomatiche: auto !== false };
    const tz = ctx.clock.timeZone;
    const period = async (a, b) => {
      const orders = await closedOrders(ctx, a, b);
      return { orders, out: analyzeSales(orders, spec, { timeZone: tz }) };
    };
    const main = await period(from, to);
    const note = [
      "Incasso = totale dei conti chiusi (piatti + coperto), come nella Dashboard statistiche; con un filtro su piatto o categoria conta solo quelle righe.",
      "Il cameriere è chi ha aperto il tavolo: l'app non registra chi chiude il conto.",
    ];
    if (main.out.chiusureAutomatiche) note.push(`${main.out.chiusureAutomatiche} tavoli sono stati chiusi in automatico dopo 24 ore (inclusi${auto === false ? " no, esclusi" : ""}).`);
    const res = { dal: from, al: to, totale: money(main.out.totale), raggruppatoPer: main.out.raggruppa, ordinatoPer: main.out.ordinatoPer, gruppi: main.out.gruppi.map(money), altriGruppi: main.out.altriGruppi };
    if (main.orders.length === 0) note.push("Nessun conto chiuso nel periodo.");
    if (cDal) {
      const other = await period(cDal, cAl);
      const k = compareAggregates(aggregateOrders(other.orders), aggregateOrders(main.orders)).kpi;
      const d = (x, isMoney) => ({ prima: isMoney ? euro(x.a) : x.a, dopo: isMoney ? euro(x.b) : x.b, differenza: isMoney ? euro(x.delta) : x.delta, percentuale: Number.isFinite(x.deltaPct) ? `${Math.round(x.deltaPct * 1000) / 10}%` : "—" });
      res.confronto = {
        periodoPrecedente: { dal: cDal, al: cAl, totale: money(other.out.totale) },
        differenze: { incasso: d(k.revenueCents, true), scontrini: d(k.ordersCount), coperti: d(k.coversCount), scontrinoMedio: d(k.avgReceiptCents, true) },
      };
    }
    res.note = note;
    return ctx.ok(res);
  },
};

const MAX_DAYS = 93;
function checkRange(ctx, from, to) {
  if (![from, to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ""))) throw new ctx.ToolError("INVALID_INPUT", "Date nel formato AAAA-MM-GG.");
  if (to < from) throw new ctx.ToolError("INVALID_INPUT", "La data finale è prima di quella iniziale.");
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000 + 1;
  if (days > MAX_DAYS) throw new ctx.ToolError("INVALID_INPUT", `Al massimo ${MAX_DAYS} giorni per volta: per periodi più lunghi usa le Statistiche nell'app (Menù e cassa → Statistiche).`);
}

// Comande chiuse con closedAt nel periodo (giorni interi nel fuso del
// locale): stessa query della Dashboard (fetchClosedOrdersInRange), nessun
// indice composito.
async function closedOrders(ctx, from, to) {
  const { start, end } = dayRangeIn(from, to, ctx.clock.timeZone);
  return ctx.db.query("orders", { where: [["closedAt", ">=", start], ["closedAt", "<=", end]], orderBy: [["closedAt", "asc"]] });
}

function money(r) {
  const out = { ...r };
  for (const [k, v] of Object.entries(r)) {
    if (!k.endsWith("Cents")) continue;
    delete out[k];
    out[k.slice(0, -5)] = v == null ? null : euro(v);
  }
  return out;
}

const tableText = (o) => (o.tableName ? `${o.tableName} (${tablesLabel(o).toLowerCase()})` : tablesLabel(o));
const linesCents = (lines) => lines.reduce((s, l) => s + parsePriceToCents(l.price) * l.quantity, 0);
const previewLines = (lines) => lines.map((l) => ({
  piatto: l.name, quantita: l.quantity, note: l.notes, prezzo: l.price,
  ...(l.originalPrice ? { prezzoMenu: l.originalPrice, motivo: l.priceNote } : {}),
  ...(l.menuItemId ? {} : { fuoriMenu: true }),
}));
const linesText = (lines) => lines.map((l) => `${l.quantity}× ${l.name}${l.menuItemId ? "" : " (fuori menù)"}${l.originalPrice ? ` a € ${l.price} (${l.priceNote})` : ""}${l.notes ? ` (${l.notes})` : ""}`).join(", ");

// Tavolo aperto per numero o per nome (contiene, senza accenti).
function findOpenTable(ctx, openOrders, { tavolo, nome }) {
  let list = [];
  if (Number.isInteger(tavolo) && tavolo >= 1) list = openOrders.filter((o) => tablesOf(o).includes(tavolo));
  else {
    const n = normalize(nome).replace(/^(tavolo|tav\.?)\s+/, "");
    list = openOrders.filter((o) => normalize(o.tableName) === n);
    if (!list.length) list = openOrders.filter((o) => n && normalize(o.tableName).includes(n));
  }
  const what = Number.isInteger(tavolo) ? `Il tavolo ${tavolo}` : `Il tavolo "${nome}"`;
  if (list.length === 0) {
    throw new ctx.ToolError("NOT_FOUND", `${what} non è aperto: posso aprirlo io (con i coperti) e mandare la comanda insieme.`, { candidates: openOrders.map((o) => ({ id: o.id, nome: tableText(o) })).slice(0, 8) });
  }
  if (list.length > 1) throw new ctx.ToolError("AMBIGUOUS", `Ci sono ${list.length} tavoli aperti che corrispondono: quale?`, { candidates: list.map((o) => ({ id: o.id, nome: tableText(o) })) });
  return list[0];
}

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
async function prepareLines(ctx, righe) {
  const menu = await ctx.db.get("menu/data");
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
    const onRequest = parsePriceToCents(item.price) <= 0;
    if (onRequest && cents == null) throw new ctx.ToolError("NEEDS_ACTION", `«${item.name}» è ${String(item.price || "").toLowerCase() || "senza prezzo"}: a che prezzo lo metto?`);
    const changed = cents != null && !onRequest && cents !== parsePriceToCents(item.price);
    return buildOrderLine({
      ...common, menuItemId: item.id, name: item.name,
      price: cents == null ? item.price : formatCentsAsPrice(cents),
      categoryId: category.id, categoryName: category.name, cost: costs[item.id] ?? null,
      originalPrice: changed ? item.price : null,
      priceNote: changed ? String(r.motivo || "").trim() || (cents === 0 ? "Offerto" : "Prezzo concordato") : null,
    }, sentAt);
  });
  return { menu, lines };
}

// Prezzo detto dalla persona, in euro (numero o "18,50"): centesimi, o null
// se non c'è. Mai negativo, mai assurdo.
function euroToCents(ctx, value, what) {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/[€\s]/g, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 5000) throw new ctx.ToolError("INVALID_INPUT", `Prezzo non valido${what ? ` per "${what}"` : ""}.`);
  return Math.round(n * 100);
}

function kitchenJob(ctx, order, lines, menu) {
  const payload = buildKitchenTicketPayload(order, lines, menu, { now: ctx.clock.now, senderName: ctx.user.name, timeZone: ctx.clock.timeZone });
  if (!payload) return null;
  return { payload, write: { op: "create", path: `printJobs/${ctx.db.newId()}`, data: {
    type: "kitchen", orderId: order.id, payload, status: "pending", createdAt: ctx.db.SERVER_TIME,
    requestedBy: { uid: ctx.user.uid, email: null }, claimedBy: null, claimedAt: null, finishedAt: null, error: null,
  } } };
}

// Un piatto per nome, come lo dice un cameriere: senza accenti né trattini,
// singolare o plurale ("margherite" → Margherita, "acque frizzanti" →
// Acqua frizzante, "coca-cola" → Coca Cola), qualche sinonimo (gassata =
// frizzante). Prima il nome esatto, poi le stesse parole, poi "contiene".
const SYNONYMS = { gassata: "frizzante", gasata: "frizzante", gassate: "frizzante", liscia: "naturale", lisce: "naturale", cocacola: "coca cola", coke: "coca cola" };
const words = (t) => normalize(t).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean)
  .flatMap((w) => (SYNONYMS[w] || w).split(" "))
  .map((w) => (w.length > 3 ? w.replace(/[aeiou]$/, "") : w));
const sameWords = (a, b) => a.length === b.length && a.every((w) => b.includes(w));
const covers = (q, d) => q.every((w) => d.some((x) => x === w || (w.length >= 3 && x.startsWith(w))));

function findDish(ctx, dishes, text, where = "nel menù") {
  const n = normalize(text);
  if (!n) throw new ctx.ToolError("INVALID_INPUT", "Manca il nome di un piatto.");
  const pick = (list) => (list.length === 1 ? list[0] : null);
  const exact = dishes.filter((d) => normalize(d.item.name) === n);
  if (exact.length === 1) return exact[0];
  const q = words(text);
  const same = dishes.filter((d) => sameWords(q, words(d.item.name)));
  if (pick(same)) return same[0];
  const partial = dishes.filter((d) => covers(q, words(d.item.name)) || normalize(d.item.name).includes(n) || (n.length > 3 && n.includes(normalize(d.item.name))));
  if (pick(partial)) return partial[0];
  const pool = exact.length > 1 ? exact : same.length > 1 ? same : partial;
  const candidates = (pool.length ? pool : dishes).slice(0, 8).map((d) => ({ id: d.item.id, nome: d.item.name }));
  if (pool.length > 1) throw new ctx.ToolError("AMBIGUOUS", `Più piatti corrispondono a "${text}": quale?`, { candidates });
  throw new ctx.ToolError("NOT_FOUND", where === "nel menù"
    ? `Nessun piatto del menù corrisponde a "${text}". Se è un piatto della casa o di un menù concordato, dimmi il prezzo e lo metto fuori menù.`
    : `Nessun piatto "${text}" ${where}.`, { candidates });
}

/* ------------------------- gestione menù (carta) ------------------------- */

const MENU_ADMINS = ["owner", "admin"];
const MAX_MENU_BYTES = 900_000; // come MenuApp.jsx: il limite di Firestore è 1 MiB
// Temi del menù (THEMES in shared.jsx, che importa React: qui solo i nomi).
const THEMES_IT = {
  rustica: "Calabria Rustica", ciro: "Cirò", uliveto: "Uliveto", minimal: "Minimal",
  bianco_terracotta: "Bianco e terracotta", bianco_oliva: "Bianco e oliva", bianco_vino: "Bianco e vino",
};
const LINKS = [["reviewLinks", "google"], ["reviewLinks", "tripadvisor"], ["socialLinks", "instagram"], ["socialLinks", "facebook"], ["socialLinks", "shop"]];
const fieldPath = (k) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : `\`${k.replace(/[`\\]/g, "\\$&")}\``);
const priceText = (p) => (isOnRequestPrice(p) ? "su richiesta" : `€ ${p || "0,00"}`);
const yesNo = (v, what) => {
  if (v === undefined || v === null) return undefined;
  if (typeof v === "boolean") return v;
  const n = normalize(v);
  if (["si", "true", "1"].includes(n)) return true;
  if (["no", "false", "0"].includes(n)) return false;
  throw new Error(what);
};

// Prezzo del menù: numero o "12,50" → "12,50"; "su richiesta" → SU RICHIESTA.
function menuPrice(ctx, value, what) {
  if (typeof value === "string" && isOnRequestPrice(value)) return ON_REQUEST_PRICE;
  const cents = euroToCents(ctx, value, what);
  if (cents == null) throw new ctx.ToolError("INVALID_INPUT", `Prezzo mancante per "${what}".`);
  return formatCentsAsPrice(cents);
}

function findCategory(ctx, categories, text) {
  const t = String(text || "").trim();
  if (!t) throw new ctx.ToolError("INVALID_INPUT", "Manca la categoria.");
  const byId = categories.find((c) => c.id === t);
  if (byId) return byId;
  const n = normalize(t);
  const stem = (x) => words(x).join(" ");
  const exact = categories.filter((c) => normalize(c.name) === n || stem(c.name) === stem(t));
  if (exact.length === 1) return exact[0];
  const partial = categories.filter((c) => normalize(c.name).includes(n) || n.includes(normalize(c.name)));
  if (partial.length === 1) return partial[0];
  const candidates = (partial.length ? partial : categories).slice(0, 10).map((c) => ({ id: c.id, nome: c.name }));
  if (partial.length > 1) throw new ctx.ToolError("AMBIGUOUS", `Più categorie corrispondono a "${t}": quale?`, { candidates });
  throw new ctx.ToolError("NOT_FOUND", `Nessuna categoria "${t}" nel menù.`, { candidates });
}

// Le richieste della persona → modifiche di menuEdit.js (in ordine:
// categorie, piatti, impostazioni), righe leggibili per la conferma, avvisi
// e costi interni (menuCosts/data, documento a parte).
function planMenuChanges(ctx, menu, { piatti, categorie, impostazioni }) {
  const edits = [];
  const lines = [];
  const warnings = [];
  const costs = {};
  const created = [];
  // Copia di lavoro: una categoria creata qui si può già usare per un piatto.
  let work = menu;
  const apply = (edit) => { edits.push(edit); work = edit(work); };
  const bool = (v, what) => {
    try { return yesNo(v, what); } catch { throw new ctx.ToolError("INVALID_INPUT", `${what}: sì o no.`); }
  };
  // Tipo del piatto o della categoria (core/dishKinds.js); "" lo toglie.
  const kind = (v) => {
    if (v === undefined || v === null) return undefined;
    const key = parseKind(v);
    if (key === null) throw new ctx.ToolError("INVALID_INPUT", `Tipo «${v}» sconosciuto: ${DISH_KINDS.map((k) => k.label).join(", ")}.`);
    return key;
  };
  const setKind = (target, value, fields, parts) => {
    const key = kind(value);
    if (key === undefined || key === (target.kind || "")) return;
    fields.kind = key;
    parts.push(key ? `tipo: ${kindLabel(key)}` : "senza tipo");
  };
  const staleTranslations = (catId, itemId, name) => {
    const langs = Object.entries(menu.translations || {}).filter(([, tr]) => (itemId ? tr?.categories?.[catId]?.items?.[itemId] : tr?.categories?.[catId])).map(([l]) => l);
    if (langs.length) warnings.push(`Traduzioni di «${name}» (${langs.join(", ")}) da rivedere: Menù › Impostazioni › Traduzioni.`);
  };

  for (const c of categorie) {
    if (c.nuova) {
      const name = String(c.nome || "").trim();
      if (!name) throw new ctx.ToolError("INVALID_INPUT", "Manca il nome della nuova categoria.");
      if (work.categories.some((x) => normalize(x.name) === normalize(name))) throw new ctx.ToolError("INVALID_INPUT", `La categoria «${name}» c'è già.`);
      const id = `cat-${ctx.db.newId().slice(0, 8).toLowerCase()}`;
      apply(menuEdits.addCategory({ id, name, subtitle: String(c.sottotitolo || "").trim(), visible: bool(c.visibile, "visibile") ?? true, ...(kind(c.tipo) ? { kind: kind(c.tipo) } : {}), items: [] }));
      lines.push(`nuova categoria «${name}»`);
      created.push({ categoria: name, id });
      continue;
    }
    const cat = findCategory(ctx, work.categories, c.categoria);
    if (c.elimina) {
      apply(menuEdits.removeCategory(cat.id));
      lines.push(`ELIMINA la categoria «${cat.name}»${cat.items.length ? ` con i suoi ${cat.items.length} piatti` : ""}`);
      warnings.push(`Eliminare «${cat.name}» la toglie dal menù dei clienti e dai piatti da ordinare${cat.items.length ? `, con ${cat.items.length} piatti` : ""}. Le comande già fatte non cambiano.`);
      continue;
    }
    const fields = {};
    const parts = [];
    if (c.nome !== undefined && String(c.nome).trim() && c.nome.trim() !== cat.name) { fields.name = c.nome.trim(); parts.push(`nome → «${fields.name}»`); }
    if (c.sottotitolo !== undefined && String(c.sottotitolo).trim() !== (cat.subtitle || "")) { fields.subtitle = String(c.sottotitolo).trim(); parts.push(fields.subtitle ? `sottotitolo «${fields.subtitle}»` : "senza sottotitolo"); }
    const vis = bool(c.visibile, "visibile");
    if (vis !== undefined && vis !== (cat.visible !== false)) { fields.visible = vis; parts.push(vis ? "visibile ai clienti" : "nascosta ai clienti"); }
    setKind(cat, c.tipo, fields, parts);
    if (Object.keys(fields).length) apply(menuEdits.updateCategory(cat.id, fields));
    if (fields.name || fields.subtitle !== undefined) staleTranslations(cat.id, null, cat.name);
    const kitchen = bool(c.inComanda, "inComanda");
    if (kitchen !== undefined) { apply(menuEdits.setCategoryKitchenTicket(cat.id, kitchen)); parts.push(kitchen ? "tutti i piatti in comanda" : "nessun piatto in comanda"); }
    if (c.sposta) {
      const dir = c.sposta === "prima" ? -1 : c.sposta === "dopo" ? 1 : 0;
      if (!dir) throw new ctx.ToolError("INVALID_INPUT", "sposta: prima o dopo.");
      apply(menuEdits.moveCategory(cat.id, dir)); parts.push(`spostata ${c.sposta}`);
    }
    if (!parts.length) continue;
    lines.push(`categoria «${cat.name}»: ${parts.join(", ")}`);
  }

  for (const p of piatti) {
    if (p.nuovo) {
      const name = String(p.nome || "").trim();
      if (!name) throw new ctx.ToolError("INVALID_INPUT", "Manca il nome del nuovo piatto.");
      if (p.prezzo === undefined || p.prezzo === null || p.prezzo === "") throw new ctx.ToolError("NEEDS_ACTION", `A che prezzo metto «${name}»? (o "su richiesta")`);
      if (!p.categoria) throw new ctx.ToolError("NEEDS_ACTION", `In quale categoria metto «${name}»?`, { categorie: work.categories.map((c) => c.name) });
      const cat = findCategory(ctx, work.categories, p.categoria);
      const all = work.categories.flatMap((c) => c.items);
      if (all.some((i) => normalize(i.name) === normalize(name))) warnings.push(`C'è già un piatto «${name}» nel menù.`);
      const id = ctx.db.newId().slice(0, 10).toLowerCase();
      const kitchen = bool(p.inComanda, "inComanda");
      const item = {
        id, name, price: menuPrice(ctx, p.prezzo, name),
        kitchenTicket: kitchen ?? defaultKitchenTicketForCategory(cat), repeatable: defaultRepeatableForCategory(cat),
        visible: bool(p.visibile, "visibile") ?? true, staffOnly: bool(p.fuoriMenu, "fuoriMenu") ?? false,
        description: String(p.descrizione || "").trim(), tag: String(p.etichetta || "").trim(),
        searchTags: String(p.paroleChiave || "").trim(), image: "", ...(kind(p.tipo) ? { kind: kind(p.tipo) } : {}),
      };
      apply(menuEdits.addItem(cat.id, item));
      lines.push(`nuovo piatto «${name}» in ${cat.name} a ${priceText(item.price)}${item.staffOnly ? " (fuori menù, solo staff)" : ""}${item.kitchenTicket ? "" : " (non in comanda)"}`);
      created.push({ piatto: name, id });
      if (p.costo !== undefined && p.costo !== null && p.costo !== "") costs[id] = formatCentsAsPrice(euroToCents(ctx, p.costo, name));
      continue;
    }
    const dishes = work.categories.flatMap((c) => c.items.map((item) => ({ item, category: c })));
    const { item, category } = findDish(ctx, dishes, p.piatto);
    if (p.elimina) {
      apply(menuEdits.removeItem(item.id));
      lines.push(`ELIMINA «${item.name}» (${category.name})`);
      warnings.push(`«${item.name}» sparisce dal menù dei clienti e dai piatti da ordinare. Le comande già fatte non cambiano. Per toglierlo solo per oggi basta nasconderlo.`);
      continue;
    }
    const fields = {};
    const parts = [];
    const setText = (key, input, label) => {
      if (input === undefined || input === null) return;
      const v = String(input).trim();
      if (v === (item[key] || "")) return;
      fields[key] = v;
      parts.push(v ? `${label} «${v}»` : `senza ${label}`);
    };
    if (p.nome !== undefined && String(p.nome).trim() && p.nome.trim() !== item.name) { fields.name = p.nome.trim(); parts.push(`nome → «${fields.name}»`); }
    if (p.prezzo !== undefined && p.prezzo !== null && p.prezzo !== "") {
      const price = menuPrice(ctx, p.prezzo, item.name);
      if (price !== item.price) {
        fields.price = price;
        parts.push(`prezzo ${priceText(item.price)} → ${priceText(price)}`);
        const before = parsePriceToCents(item.price);
        if (before > 0 && parsePriceToCents(price) > before * 2) warnings.push(`Il prezzo di «${item.name}» più che raddoppia (${priceText(item.price)} → ${priceText(price)}): controlla.`);
      }
    }
    setText("description", p.descrizione, "descrizione");
    setText("tag", p.etichetta, "etichetta");
    setText("searchTags", p.paroleChiave, "parole di ricerca");
    const vis = bool(p.visibile, "visibile");
    if (vis !== undefined && vis !== (item.visible !== false)) { fields.visible = vis; parts.push(vis ? "di nuovo disponibile" : "nascosto (non si vede e non si ordina)"); }
    const staff = bool(p.fuoriMenu, "fuoriMenu");
    if (staff !== undefined && staff !== !!item.staffOnly) { fields.staffOnly = staff; parts.push(staff ? "fuori menù (solo staff)" : "nel menù dei clienti"); }
    const kitchen = bool(p.inComanda, "inComanda");
    if (kitchen !== undefined && kitchen !== itemGoesToKitchen(item)) { fields.kitchenTicket = kitchen; parts.push(kitchen ? "va in comanda" : "non va in comanda"); }
    setKind(item, p.tipo, fields, parts);
    if (Object.keys(fields).length) apply(menuEdits.updateItem(item.id, fields));
    if (fields.name || fields.description !== undefined || fields.tag !== undefined) staleTranslations(category.id, item.id, item.name);
    if (p.categoria) {
      const to = findCategory(ctx, work.categories, p.categoria);
      if (to.id !== category.id) { apply(menuEdits.moveItemToCategory(item.id, to.id)); parts.push(`spostato in ${to.name}`); }
    }
    if (p.sposta) {
      const dir = p.sposta === "prima" ? -1 : p.sposta === "dopo" ? 1 : 0;
      if (!dir) throw new ctx.ToolError("INVALID_INPUT", "sposta: prima o dopo.");
      apply(menuEdits.moveItem(item.id, dir)); parts.push(`spostato ${p.sposta} nella categoria`);
    }
    if (p.costo !== undefined && p.costo !== null && p.costo !== "") {
      costs[item.id] = formatCentsAsPrice(euroToCents(ctx, p.costo, item.name));
      parts.push(`costo interno € ${costs[item.id]}`);
    }
    if (!parts.length) continue;
    lines.push(`«${item.name}»: ${parts.join(", ")}`);
  }

  if (impostazioni) {
    const s = impostazioni;
    const fields = {};
    const parts = [];
    const text = (key, input, label) => {
      if (input === undefined || input === null) return;
      const v = String(input).trim();
      if (v === (menu[key] || "")) return;
      fields[key] = v;
      parts.push(`${label} «${v}»`);
    };
    text("restaurantName", s.nomeLocale, "nome del locale");
    text("location", s.luogo, "luogo");
    text("tagline", s.sottotitolo, "frase d'apertura");
    text("footerNote", s.notaPiePagina, "nota a piè di pagina");
    if (s.tema !== undefined && s.tema !== null) {
      const key = Object.keys(THEMES_IT).find((k) => k === s.tema || normalize(THEMES_IT[k]) === normalize(s.tema));
      if (!key) throw new ctx.ToolError("INVALID_INPUT", `Tema sconosciuto. Temi: ${Object.entries(THEMES_IT).map(([k, v]) => `${k} (${v})`).join(", ")}.`);
      if (key !== (menu.theme || "minimal")) { fields.theme = key; parts.push(`grafica ${THEMES_IT[key]}`); }
    }
    if (s.copertoAdulti !== undefined || s.copertoBambini !== undefined) {
      const coperto = { adults: menu.coperto?.adults || "", children: menu.coperto?.children || "" };
      if (s.copertoAdulti !== undefined) coperto.adults = formatCentsAsPrice(euroToCents(ctx, s.copertoAdulti, "coperto adulti") ?? 0);
      if (s.copertoBambini !== undefined) coperto.children = formatCentsAsPrice(euroToCents(ctx, s.copertoBambini, "coperto bambini") ?? 0);
      if (JSON.stringify(coperto) !== JSON.stringify({ adults: menu.coperto?.adults || "", children: menu.coperto?.children || "" })) {
        fields.coperto = { ...(menu.coperto || {}), ...coperto };
        parts.push(`coperto adulti € ${coperto.adults || "—"}, bambini € ${coperto.children || "—"}`);
      }
    }
    const search = bool(s.ricerca, "ricerca");
    if (search !== undefined && search !== (menu.searchEnabled !== false)) { fields.searchEnabled = search; parts.push(search ? "ricerca dei piatti attiva" : "ricerca dei piatti spenta"); }
    if (Object.keys(fields).length) apply(menuEdits.updateFields(fields));
    for (const [k, v] of Object.entries(s.link || {})) {
      const entry = LINKS.find(([, key]) => key === k);
      if (!entry) throw new ctx.ToolError("INVALID_INPUT", `Link sconosciuto "${k}": ${LINKS.map(([, key]) => key).join(", ")}.`);
      const [group] = entry;
      const cur = menu[group]?.[k] || {};
      const change = {};
      if (v?.url !== undefined && String(v.url).trim() !== (cur.url || "")) {
        const url = String(v.url).trim();
        if (url && !/^https:\/\/[^\s]+$/.test(url)) throw new ctx.ToolError("INVALID_INPUT", `Link ${k}: serve un indirizzo che inizia con https://.`);
        change.url = url;
      }
      const vis = bool(v?.visibile, `link ${k}`);
      if (vis !== undefined && vis !== (cur.visible === true)) change.visible = vis;
      if (!Object.keys(change).length) continue;
      apply(menuEdits.updateLink(group, k, change));
      parts.push(`link ${k}${change.url !== undefined ? ` ${change.url || "tolto"}` : ""}${change.visible !== undefined ? (change.visible ? " (visibile)" : " (nascosto)") : ""}`);
    }
    if (parts.length) lines.push(`impostazioni: ${parts.join(", ")}`);
  }

  if (!lines.length) throw new ctx.ToolError("INVALID_INPUT", "Il menù è già così: nessuna modifica da fare.");
  return { edits, lines, warnings, costs, created };
}

// Ruolo e nome dal documento staff/{uid} (useStaffSession in staff-shared.jsx).
async function identify({ db, uid, email }) {
  const staff = await db.get(`staff/${uid}`);
  if (!staff?.role || !manifest.roles.includes(staff.role)) return null;
  return { role: staff.role, name: staff.name || staff.username || email || "" };
}

// Dati pubblici (GET /api/pubblico/menu/<nome> sul Worker dell'assistente,
// senza account): le novità da mostrare oggi sul sito, solo campi pubblici.
// La query rispetta firestore.rules (chi non è collegato legge solo le
// pubblicate).
const feeds = {
  async novita({ db, clock }) {
    const published = await db.query("news", { where: [["published", "==", true]], limit: 50 });
    return { oggi: clock.today, novita: newsOnSite(published, clock.today).map(newsPublic) };
  },
};

export default { manifest, handlers, identify, feeds };
