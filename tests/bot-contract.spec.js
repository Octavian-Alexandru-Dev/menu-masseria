import { test, expect } from "@playwright/test";
import { readFile, readdir, stat } from "node:fs/promises";
import { validateManifest, validatePlugin } from "../bot/contract/validateManifest.js";
import plugin from "../bot/plugin.js";
import { buildReservation } from "../src/core/reservations.js";
import { buildOrderLine } from "../src/core/orderLine.js";
import { buildKitchenTicketPayload } from "../src/core/kitchenTicket.js";
import { buildOpenOrder } from "../src/core/openOrder.js";
import { analyzeSales, aggregateOrders, dayRangeIn } from "../src/core/salesStats.js";

// Contratto dell'interfaccia comune del bot (Automation-BOT/contract,
// copia in bot/contract/): manifest e plugin del menù la rispettano, e ciò
// che l'assistente prepara ha la stessa forma di ciò che scrive l'app.
// Nessun browser: test di contratto puri. Firma delle bozze e Firestore
// REST sull'emulatore: Automation-BOT/test.
const manifest = JSON.parse(await readFile(new URL("../bot/menu.manifest.json", import.meta.url), "utf8"));
const keys = (o) => Object.keys(o).sort();

function fakeCtx(collections) {
  class ToolError extends Error { constructor(code, message, data) { super(message); this.code = code; this.data = data; } }
  const now = new Date("2026-11-27T18:00:00Z");
  let n = 0;
  return {
    db: {
      SERVER_TIME: { __serverTime: true },
      newId: () => `id${++n}`,
      get: async (path, { meta = false } = {}) => {
        const [c, id] = path.split("/");
        const doc = collections[path] || (collections[c] || []).find((d) => d.id === id) || null;
        return meta ? { doc, updateTime: doc ? "t1" : null } : doc;
      },
      query: async (c, { where = [] } = {}) => (collections[c] || []).filter((d) => where.every(([f, op, v]) => {
        const x = f.split(".").reduce((o, k) => o?.[k], d);
        return op === "==" ? x === v : op === ">=" ? x >= v : op === "<=" ? x <= v : true;
      })),
    },
    user: { uid: "w1", name: "Cameriere di test", role: "waiter" },
    now,
    clock: { now, today: "2026-11-27", timeZone: "Europe/Rome", formatTime: () => "19:00" },
    via: "assistente",
    conversationId: "conv-1",
    ToolError,
    ok: (data) => ({ ok: true, data, draft: null, warnings: [], error: null }),
    fail: (code, message, data = null) => ({ ok: false, data, draft: null, warnings: [], error: { code, message } }),
    draft: async (d) => ({ ok: true, data: {}, draft: { draftId: "x", ...d }, warnings: [], error: null }),
  };
}

test.describe("Interfaccia comune del bot", () => {
  test("manifest e plugin del menù rispettano l'interfaccia", () => {
    expect(validateManifest(manifest)).toEqual([]);
    expect(validatePlugin(plugin)).toEqual([]);
    expect(manifest.app).toBe("menu");
  });

  test("plugin e moduli condivisi non importano Firebase né React", async () => {
    const { files } = JSON.parse(await readFile(new URL("../bot/files.json", import.meta.url), "utf8"));
    const sources = ["bot/plugin.js"];
    for (const f of files) {
      const p = new URL(`../${f}`, import.meta.url);
      if ((await stat(p)).isDirectory()) sources.push(...(await readdir(p)).filter((x) => x.endsWith(".js")).map((x) => `${f}/${x}`));
      else sources.push(f);
    }
    for (const s of sources) {
      const code = await readFile(new URL(`../${s}`, import.meta.url), "utf8");
      expect(code, s).not.toMatch(/from "(firebase|react)/);
    }
  });

  test("una prenotazione preparata dal bot è identica a quella della cassa, senza scrivere", async () => {
    const ctx = fakeCtx({ reservations: [{ id: "r0", date: "2026-11-28", time: "20:00", name: "Rossi", status: "confirmed", covers: { adults: 2 } }] });
    const res = await plugin.handlers.menu_prenotazione_prepara({ data: "2026-11-28", ora: "20:30", nome: "Rossi", adulti: 3, bambini: 1, telefono: "333" }, ctx);
    expect(res.ok).toBe(true);
    expect(res.draft.summary).toBe("Prenotazione: Rossi · 28/11/2026 alle 20:30 · 3 adulti, 1 bambino");
    expect(res.draft.warnings.join(" ")).toMatch(/già una prenotazione a nome Rossi/);
    const [w] = res.draft.writes;
    expect(w).toMatchObject({ op: "create", path: "reservations/id1" });
    const fromTill = buildReservation({ date: "2026-11-28", time: "20:30", name: "Rossi", covers: { adults: 3, children: 1 }, createdByUid: "w1", createdByName: "x" }, "t");
    expect(keys(w.data)).toEqual(keys({ ...fromTill, via: 1, conversationId: 1 }));
    expect(w.data).toMatchObject({ status: "confirmed", phone: "333", covers: { adults: 3, children: 1 }, via: "assistente", createdBy: { uid: "w1" } });
  });

  test("ora o data in formato sbagliato → INVALID_INPUT", async () => {
    const err = await plugin.handlers.menu_prenotazione_prepara({ data: "domani", ora: "20", nome: "X", adulti: 2 }, fakeCtx({})).catch((e) => e);
    expect(err.code).toBe("INVALID_INPUT");
  });

  test("prenotazioni del giorno senza telefono, piatti e tavoli aperti con i totali della cassa", async () => {
    const ctx = fakeCtx({
      reservations: [{ id: "r1", date: "2026-11-27", time: "20:00", name: "Bianchi", phone: "333 1234567", status: "confirmed", covers: { adults: 4, children: 0 } }],
      "menu/data": { categories: [{ name: "Antipasti", items: [{ id: "i1", name: "Burrata", price: "9,50", visible: true }, { id: "i2", name: "Tagliere", price: "14,00", visible: false }] }] },
      orders: [{ id: "o1", status: "open", tableNumber: 4, covers: { adults: 2 }, coperto: { adults: "2,00" }, items: [{ price: "9,50", quantity: 2 }] }],
    });
    const p = await plugin.handlers.menu_prenotazioni_cerca({}, ctx);
    expect(p.data).toMatchObject({ prenotazioniAttive: 1, persone: 4 });
    expect(JSON.stringify(p.data)).not.toContain("333");
    const piatti = await plugin.handlers.menu_piatti_cerca({ testo: "burr" }, ctx);
    expect(piatti.data.piatti).toEqual([expect.objectContaining({ nome: "Burrata", prezzo: "€ 9,50", visibileAiClienti: true })]);
    const tavoli = await plugin.handlers.menu_tavoli_riepilogo({}, ctx);
    expect(tavoli.data.tavoli[0]).toMatchObject({ tavolo: 4, totaleProvvisorio: "€ 23,00" });
  });
  // Comanda dal bot (menu_comanda_prepara): righe con la stessa forma di
  // "Invia comanda" (src/core/orderLine.js) più chi l'ha mandata, righe
  // esistenti intatte, scontrino cucina come sendOrderLinesWithKitchenTicket.
  test("comanda dal bot: stesse righe e stesso scontrino della sala, solo su un tavolo aperto", async () => {
    const menu = { categories: [
      { id: "c1", name: "Primi", items: [{ id: "i1", name: "Carbonara", price: "12,00" }, { id: "i2", name: "Carbonara vegetariana", price: "11,00" }] },
      { id: "c2", name: "Bevande", items: [{ id: "i3", name: "Acqua", price: "2,00", kitchenTicket: false }, { id: "i4", name: "Vino nascosto", price: "5,00", visible: false }] },
    ] };
    const existing = { lineId: "old1", menuItemId: "i3", name: "Acqua", price: "2,00", quantity: 1, status: "sent" };
    const ctx = fakeCtx({
      "menu/data": menu, "menuCosts/data": { i1: 3.5 },
      orders: [{ id: "o1", status: "open", tableNumber: 4, tableName: "Rossi", covers: { adults: 2 }, waiterName: "Anna", items: [existing] }],
    });
    const res = await plugin.handlers.menu_comanda_prepara({ tavolo: 4, righe: [{ piatto: "carbonara", quantita: 2, note: "senza pepe" }] }, ctx);
    expect(res.ok).toBe(true);
    expect(res.draft.summary).toBe("Comanda Rossi (tavolo 4): 2× Carbonara (senza pepe) · € 24,00");
    const [upd, job] = res.draft.writes;
    expect(upd).toMatchObject({ op: "update", path: "orders/o1", ifUpdateTime: "t1", fields: ["items"] });
    expect(upd.data.items[0]).toEqual(existing);
    const line = upd.data.items[1];
    const fromApp = buildOrderLine({ lineId: "x", menuItemId: "i1", name: "Carbonara", price: "12,00", quantity: 2 }, "t");
    expect(keys(line)).toEqual(keys({ ...fromApp, sentBy: 1, via: 1 }));
    expect(line).toMatchObject({ menuItemId: "i1", quantity: 2, notes: "senza pepe", cost: 3.5, categoryName: "Primi", status: "sent", sentBy: { uid: "w1", name: "Cameriere di test" }, via: "assistente" });
    expect(job).toMatchObject({ op: "create", data: { type: "kitchen", orderId: "o1", status: "pending" } });
    // Payload uguale a quello della sala; l'acqua già servita non va in cucina, quindi non è un'aggiunta.
    const order = { id: "o1", status: "open", tableNumber: 4, tableName: "Rossi", covers: { adults: 2 }, waiterName: "Anna", items: [existing] };
    expect(job.data.payload).toEqual(buildKitchenTicketPayload(order, [line], menu, { now: ctx.clock.now, senderName: "Cameriere di test", timeZone: "Europe/Rome" }));
    expect(job.data.payload).toMatchObject({ addition: false, timeLabel: "19:00", waiterName: "Cameriere di test", groups: [{ categoryName: "Primi", lines: [{ quantity: 2, name: "Carbonara", notes: "senza pepe" }] }] });

    // Solo bevande: niente scontrino, con avviso.
    const drinks = await plugin.handlers.menu_comanda_prepara({ tavolo: 4, righe: [{ piatto: "acqua" }] }, ctx);
    expect(drinks.draft.writes).toHaveLength(1);
    expect(drinks.draft.warnings.join(" ")).toMatch(/niente scontrino/);
    // Tavolo chiuso, piatto nascosto, nome ambiguo.
    expect((await plugin.handlers.menu_comanda_prepara({ tavolo: 9, righe: [{ piatto: "carbonara" }] }, ctx).catch((e) => e)).code).toBe("NOT_FOUND");
    expect((await plugin.handlers.menu_comanda_prepara({ tavolo: 4, righe: [{ piatto: "vino nascosto" }] }, ctx).catch((e) => e)).code).toBe("NOT_FOUND");
    const amb = await plugin.handlers.menu_comanda_prepara({ tavolo: 4, righe: [{ piatto: "carbo" }] }, ctx).catch((e) => e);
    expect(amb.code).toBe("AMBIGUOUS");
    expect(amb.data.candidates.map((c) => c.nome)).toEqual(["Carbonara", "Carbonara vegetariana"]);
  });
});

// Tavolo aperto dall'assistente con la prima comanda (menu_tavolo_prepara):
// stesso documento di "Nuovo tavolo" (src/core/openOrder.js, usato da
// openOrder in orders.js), righe e scontrino come la sala, primo numero
// libero, prenotazione di oggi avviata. Piatti detti a voce: plurali,
// trattini, sinonimi.
test.describe("Assistente: tavoli, comande composte, incassi", () => {
  const menu = { coperto: { adults: "2,00", children: "1,00" }, categories: [
    { id: "c-pizze", name: "Pizze", items: [{ id: "p1", name: "Margherita", price: "7,00" }, { id: "p2", name: "Margherita bufala", price: "9,00" }] },
    { id: "c-bev", name: "Bevande", items: [{ id: "b1", name: "Acqua frizzante", price: "2,00", kitchenTicket: false }, { id: "b2", name: "Coca Cola 33cl", price: "3,00", kitchenTicket: false }] },
  ] };

  test("\"tavolo Rossi, sei posti, 2 acque frizzanti, 3 coca-cola, 3 margherite\": una bozza con tavolo, righe e scontrino", async () => {
    const ctx = fakeCtx({
      "menu/data": menu,
      orders: [{ id: "o1", status: "open", tableNumber: 1, items: [] }, { id: "o2", status: "open", tableNumber: 2, items: [] }],
      reservations: [],
    });
    const res = await plugin.handlers.menu_tavolo_prepara({ nome: "Rossi", adulti: 6, righe: [{ piatto: "acque frizzanti", quantita: 2 }, { piatto: "coca-cola", quantita: 3 }, { piatto: "margherite", quantita: 3 }] }, ctx);
    expect(res.draft.summary).toBe("Apro Rossi (tavolo 3) · 6 adulti · comanda: 2× Acqua frizzante, 3× Coca Cola 33cl, 3× Margherita · € 34,00");
    const [create, job] = res.draft.writes;
    expect(create.op).toBe("create");
    const fromApp = buildOpenOrder({ tableNumber: 3, tableName: "Rossi", adults: 6, waiterUid: "w1", waiterName: "x" }, "t");
    expect(keys(create.data)).toEqual(keys({ ...fromApp, via: 1, conversationId: 1 }));
    expect(create.data).toMatchObject({ tableNumber: 3, tableName: "Rossi", status: "open", covers: { adults: 6, children: 0 }, coperto: { adults: "2,00", children: "1,00" }, waiterUid: "w1", via: "assistente" });
    expect(create.data.items.map((l) => [l.name, l.quantity])).toEqual([["Acqua frizzante", 2], ["Coca Cola 33cl", 3], ["Margherita", 3]]);
    expect(job.data.payload).toMatchObject({ tableNumber: 3, addition: false, groups: [{ categoryName: "Pizze", lines: [{ quantity: 3, name: "Margherita" }] }] });
  });

  test("numero già aperto → CONFLICT; prenotazione di oggi → avviata; persone mancanti → chiede", async () => {
    const ctx = fakeCtx({
      "menu/data": menu,
      orders: [{ id: "o1", status: "open", tableNumber: 5, tableName: "Bianchi", items: [] }],
      reservations: [{ id: "r1", date: "2026-11-27", time: "20:00", name: "Verdi", status: "confirmed", tableNumber: 9, covers: { adults: 4 } }],
    });
    expect((await plugin.handlers.menu_tavolo_prepara({ nome: "X", adulti: 2, tavolo: 5 }, ctx).catch((e) => e)).code).toBe("CONFLICT");
    expect((await plugin.handlers.menu_tavolo_prepara({ nome: "X" }, ctx).catch((e) => e)).code).toBe("NEEDS_ACTION");
    const res = await plugin.handlers.menu_tavolo_prepara({ nome: "verdi", adulti: 4 }, ctx);
    expect(res.draft.summary).toBe("Apro verdi (tavolo 9) · 4 adulti · prenotazione delle 20:00");
    expect(res.draft.writes[1]).toMatchObject({ op: "update", path: "reservations/r1", fields: ["status", "orderId", "startedAt"], data: { status: "started" } });
    // Comanda al tavolo per nome.
    const byName = await plugin.handlers.menu_comanda_prepara({ nome: "tavolo Bianchi", righe: [{ piatto: "margherita" }] }, ctx);
    expect(byName.draft.summary).toBe("Comanda Bianchi (tavolo 5): 1× Margherita · € 7,00");
    expect((await plugin.handlers.menu_comanda_prepara({ nome: "Neri", righe: [{ piatto: "margherita" }] }, ctx).catch((e) => e)).code).toBe("NOT_FOUND");
  });

  test("incassi: numeri da src/core/salesStats.js, uguali alla Dashboard; per cameriere, piatto, giorni di Roma", async () => {
    const line = (id, name, price, quantity, categoryName) => ({ menuItemId: id, name, price, quantity, categoryName });
    const at = (iso) => ({ toDate: () => new Date(iso) });
    const orders = [
      { id: "a", status: "closed", waiterName: "Anna", covers: { adults: 2 }, coperto: { adults: "2,00" }, items: [line("p1", "Margherita", "7,00", 2, "Pizze")], openedAt: at("2026-11-23T19:00:00Z"), closedAt: new Date("2026-11-23T20:00:00Z") },
      { id: "b", status: "closed", waiterName: "Anna", covers: { adults: 1 }, coperto: { adults: "2,00" }, items: [line("b2", "Coca Cola 33cl", "3,00", 1, "Bevande")], openedAt: at("2026-11-24T22:30:00Z"), closedAt: new Date("2026-11-24T23:30:00Z") },
      { id: "c", status: "auto_closed", waiterName: "Marco", covers: { adults: 4 }, coperto: { adults: "2,00" }, items: [line("p1", "Margherita", "7,00", 4, "Pizze")], openedAt: at("2026-11-25T19:00:00Z"), closedAt: new Date("2026-11-26T19:00:00Z") },
    ];
    const out = analyzeSales(orders, { raggruppa: "cameriere", ordina: "scontrini" }, { timeZone: "Europe/Rome" });
    const dash = aggregateOrders(orders);
    expect(out.totale.incassoCents).toBe(dash.revenueCents);
    expect(out.totale.scontrini).toBe(dash.ordersCount);
    expect(out.gruppi.map((g) => [g.etichetta, g.scontrini, g.incassoCents])).toEqual(dash.perWaiter.map((w) => [w.waiterName, w.ordersCount, w.revenueCents]).sort((x, y) => y[1] - x[1]));
    const dishes = analyzeSales(orders, { raggruppa: "piatto" }, { timeZone: "Europe/Rome" });
    expect(dishes.gruppi.map((g) => [g.etichetta, g.quantita])).toEqual([["Margherita", 6], ["Coca Cola 33cl", 1]]);
    // 22:30 UTC del 24/11 = 23:30 a Roma, ancora martedì.
    const days = analyzeSales(orders, { raggruppa: "giorno_settimana" }, { timeZone: "Europe/Rome" });
    expect(days.gruppi.map((g) => g.etichetta)).toEqual(["lunedì", "martedì", "mercoledì"]);
    expect(analyzeSales(orders, { includiChiusureAutomatiche: false }).totale.scontrini).toBe(2);
    expect(dayRangeIn("2026-03-29", "2026-03-29", "Europe/Rome")).toEqual({ start: new Date("2026-03-28T23:00:00Z"), end: new Date("2026-03-29T21:59:59.999Z") });

    // Lo strumento: solo titolare/amministratore (manifest), periodo massimo, date valide.
    const ctx = fakeCtx({ orders });
    const res = await plugin.handlers.menu_incassi_riepilogo({ dal: "2026-11-23", al: "2026-11-29", raggruppa: "cameriere", ordina: "scontrini" }, ctx);
    expect(res.data.gruppi[0]).toMatchObject({ etichetta: "Anna", scontrini: 2, incasso: "€ 23,00" });
    expect(manifest.tools.find((t) => t.name === "menu_incassi_riepilogo").roles).toEqual(["owner", "admin"]);
    expect((await plugin.handlers.menu_incassi_riepilogo({ dal: "2026-01-01", al: "2026-12-31" }, ctx).catch((e) => e)).code).toBe("INVALID_INPUT");
  });
});
