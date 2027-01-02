import { test, expect } from "./helpers/test.js";
import { readFile, readdir, stat } from "node:fs/promises";
import { validateManifest, validatePlugin } from "../bot/contract/validateManifest.js";
import plugin from "../bot/plugin.js";
import { buildReservation } from "../src/core/reservations.js";
import { ROOM } from "./helpers/roomPlan.js";
import { buildOrderLine } from "../src/core/orderLine.js";
import { buildKitchenTicketPayload } from "../src/core/kitchenTicket.js";
import { buildOpenOrder } from "../src/core/openOrder.js";
import { analyzeSales, aggregateOrders, dayRangeIn } from "../src/core/salesStats.js";
import { tableSuggestions, drinkPairings } from "../src/core/upsell.js";
import { DISH_KINDS, guessKind, kindOf, parseKind } from "../src/core/dishKinds.js";
import { lineGoesToKitchen } from "../src/core/kitchenTicket.js";
import { menuEdits, combineEdits } from "../src/core/menuEdit.js";
import { normalizeCustomerAssistant } from "../src/core/customerAssistant.js";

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
    // Come il registro di Automation-BOT: `info` va al modello in data, non nella bozza firmata.
    draft: async ({ info = {}, ...d }) => ({ ok: true, data: { ...info, result: d.result || {} }, draft: { draftId: "x", ...d }, warnings: [], error: null }),
  };
}

test.describe("Interfaccia comune del bot", () => {
  test("account comuni: i report e chi gestisce chi seguono i permessi dell'app", async () => {
    const { db, clock } = fakeCtx({ staff: [{ id: "o", role: "owner" }, { id: "a", role: "admin" }, { id: "a2", role: "admin", denied: ["staff.accounts"] }, { id: "w", role: "waiter", mustChangePassword: true }], reservations: [{ id: "r", date: "2026-11-27", time: "20:00", covers: { adults: 3 }, status: "confirmed" }], customerRequests: [], orders: [] });
    const allowed = (uid, key) => plugin.reports[key].allowed({ db, uid });
    expect([await allowed("w", "mattino"), await allowed("w", "settimana"), await allowed("a", "settimana"), await allowed("nessuno", "mattino")]).toEqual([true, false, true, false]);
    expect((await plugin.reports.mattino.run({ db, clock })).lines[0]).toBe("Cena: 3 persone, 1 prenotazione.");
    expect((await plugin.reports.settimana.run({ db, clock })).lines).toHaveLength(1);
    const manages = (uid, target) => plugin.people.canManage({ db, uid, target });
    expect([await manages("a", "w"), await manages("a", "o"), await manages("a", "a2"), await manages("a2", "w"), await manages("w", "a"), await manages("a", "nessuno")]).toEqual([true, false, false, false, false, false]);
    expect(await plugin.people.state({ db, uid: "w" })).toEqual({ mustChangePassword: true });
  });

  test("manifest e plugin del menù rispettano l'interfaccia", () => {
    expect(validateManifest(manifest)).toEqual([]);
    expect(validatePlugin(plugin)).toEqual([]);
    expect(manifest.app).toBe("menu");
  });

  test("plugin e moduli condivisi non importano Firebase né React", async () => {
    const { files } = JSON.parse(await readFile(new URL("../bot/files.json", import.meta.url), "utf8"));
    const sources = [];
    for (const f of ["bot", "bot/tools", ...files]) {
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

  test("seggioloni e celiaci detti a voce diventano gli stessi segni del modulo; se non bastano avvisa, un tipo che non c'è si rifiuta", async () => {
    const seatKinds = [{ id: "highchair", name: "Seggiolone", color: "orange", icon: "highchair", stock: 2 }, { id: "celiac", name: "Celiaco", color: "yellow", icon: "celiac" }];
    const other = { id: "r0", date: "2026-11-28", time: "20:00", name: "Neri", status: "confirmed", covers: { adults: 2, children: 1 }, guestMarks: ["highchair"] };
    const ask = (ospiti) => plugin.handlers.menu_prenotazione_prepara({ data: "2026-11-28", ora: "20:30", nome: "Greco", adulti: 4, bambini: 2, ospiti }, fakeCtx({ reservations: [other], "menu/data": { seatKinds } }));
    const { draft } = await ask([{ tipo: "seggiolone", quanti: 2 }, { tipo: "Celiaco", quanti: 1 }]);
    expect(draft.writes[0].data.guestMarks).toEqual(["highchair", "highchair", "celiac"]);
    expect(draft.warnings).toContain("Seggiolone: ne servono 3, ne avete 2.");
    expect(draft.summary).toContain("Seggiolone ×2, Celiaco");
    const err = await ask([{ tipo: "astronauta", quanti: 1 }]).catch((e) => e);
    expect(err.message).toContain("Ci sono: Seggiolone, Celiaco");
  });

  // Senza tavolo detto lo sceglie come l'app (src/core/tablePlanner.js), con i motivi.
  test("la prenotazione dal bot sceglie il tavolo migliore, dice perché e sposta solo chi aveva messo l'app", async () => {
    const small = { id: "r0", date: "2026-11-28", time: "20:30", name: "Neri", status: "confirmed", covers: { adults: 2, children: 0 }, tableNumber: 202, tables: [202], tablesAuto: true };
    const ask = (collections, more = {}) => plugin.handlers.menu_prenotazione_prepara({ data: "2026-11-28", ora: "20:30", nome: "Rossi", adulti: 18, ...more }, fakeCtx({ "config/floorPlan": ROOM, ...collections }));
    const res = await ask({ reservations: [small] });
    expect(res.draft.summary).toContain("tavolo 201 (3 tavoli uniti)");
    expect(res.draft.preview.perche).toContain("Sono già accostati".toLowerCase());
    expect(res.draft.warnings).toContain("Per fare posto cambia tavolo: Neri dal 202 al 204.");
    expect(res.data.tavoloScelto).toMatchObject({ tavolo: "201 (3 tavoli uniti)", spostati: ["Neri dal 202 al 204"], numeriCambiati: [] });
    const [created, moved, day] = res.draft.writes;
    expect(created.data).toMatchObject({ tableNumber: 201, tables: [201, 205, 206], tablesAuto: true });
    expect(moved).toMatchObject({ op: "update", path: "reservations/r0", ifUpdateTime: "t1", data: { tables: [204], tablesAuto: true } });
    expect(day).toMatchObject({ op: "create", path: "floorDays/2026-11-28", data: { tables: { 204: { from: 206 }, 205: { from: 202 } }, updatedBy: { uid: "w1" } } });
    expect(moved.fields.sort()).toEqual(["tableNumber", "tables", "tablesAuto", "tablesWhy"]);

    const byHand = await ask({ reservations: [{ ...small, tablesAuto: false }] });
    // Chi è stato messo a mano resta dov'è: si scrivono la prenotazione nuova e i numeri della sala.
    expect(byHand.draft.writes.map((w) => w.path)).toEqual(["reservations/id1", "floorDays/2026-11-28"]);
    expect(byHand.draft.writes[0].data.tables).not.toContain(202);
    expect(Object.keys(byHand.draft.writes[1].data.tables)).not.toContain("202");
    const said = await ask({}, { adulti: 2, tavolo: 205 });
    expect(said.draft.writes[0].data).toMatchObject({ tableNumber: 205 });
    expect(said.draft.writes[0].data).not.toHaveProperty("tablesAuto");
    const full = await ask({}, { adulti: 90 });
    expect(full.draft.writes[0].data.tables).toEqual([]);
    expect(full.draft.warnings.join()).toContain("Nessun tavolo libero basta per tutti");
    const off = await ask({ "menu/data": { tablePlanning: { auto: false } } }, { adulti: 2 });
    expect(off.draft.writes[0].data).not.toHaveProperty("tablesAuto");
  });

  test("sposta e aggiungi persone in una richiesta sola: una bozza con i soli campi cambiati, mai sopra il lavoro di un collega", async () => {
    const rossi = { id: "r1", date: "2026-11-27", time: "20:00", name: "Famiglia Rossi", status: "confirmed", covers: { adults: 4, children: 1 }, notes: "torta", tables: [205], tableNumber: 205 };
    const change = (input, list = [rossi], more = {}) => plugin.handlers.menu_prenotazione_modifica_prepara(input, fakeCtx({ reservations: list, ...more }));
    const { draft } = await change({ nome: "i Rossi", ora: "21:00", aggiungi_adulti: 2 });
    expect(draft.summary).toBe("Modifica prenotazione Famiglia Rossi · 27/11/2026 20:00 · 4 adulti, 1 bambino: ora 20:00 → 21:00 · persone 4 adulti, 1 bambino → 6 adulti, 1 bambino");
    expect(draft.writes).toEqual([{ op: "update", path: "reservations/r1", ifUpdateTime: "t1", fields: ["time", "covers"], data: { time: "21:00", covers: { adults: 6, children: 1 } } }]);
    expect(draft.warnings.join(" ")).toContain("l'ha scelto una persona e resta quello");
    expect((await change({ prenotazioneId: "r1", aggiungi_nota: "un cane" })).draft.writes[0].data).toEqual({ notes: "torta · un cane" });
    expect((await change({ nome: "Rossi", tavolo: 7 })).draft.writes[0].data).toEqual({ tableNumber: 7, tables: [7], tablesAuto: false, tablesWhy: "" });
    expect((await change({ nome: "Rossi", ora: "21:00" }, [rossi, { ...rossi, id: "r2", name: "Neri", time: "20:30" }])).draft.warnings.join(" ")).toContain("è anche di Neri alle 20:30");

    const fails = async (input, list) => { const e = await change(input, list).catch((x) => x); return [e.code, e.message, e.data?.candidates?.map((c) => c.id)]; };
    expect(await fails({ nome: "Rossi", ora: "21:00" }, [rossi, { ...rossi, id: "r2", date: "2026-11-29" }])).toEqual(["AMBIGUOUS", expect.stringContaining("prenotazioneId"), ["r1", "r2"]]);
    expect(await fails({ nome: "Colombo", ora: "21:00" })).toEqual(["NOT_FOUND", expect.stringContaining("Colombo"), ["r1"]]);
    expect(await fails({ nome: "Rossi", ora: "20:00" })).toEqual(["INVALID_INPUT", expect.stringContaining("è già così"), undefined]);
    expect(await fails({ nome: "Rossi", aggiungi_adulti: -4 })).toEqual(["INVALID_INPUT", expect.stringContaining("nessun adulto"), undefined]);
    expect(await fails({ nome: "Rossi", ora: "21:00" }, [{ ...rossi, status: "started" }])).toEqual(["CONFLICT", expect.stringContaining("già a tavola"), undefined]);
  });

  test("se il tavolo l'aveva scelto l'app, con più persone ne sceglie uno nuovo e dice perché", async () => {
    const rossi = { id: "r1", date: "2026-11-28", time: "20:30", name: "Rossi", status: "confirmed", covers: { adults: 2, children: 0 }, tables: [202], tableNumber: 202, tablesAuto: true };
    const ask = (input) => plugin.handlers.menu_prenotazione_modifica_prepara({ nome: "Rossi", ...input }, fakeCtx({ "config/floorPlan": ROOM, reservations: [rossi] }));
    const more = await ask({ adulti: 18 });
    expect(more.draft.writes[0].data).toMatchObject({ covers: { adults: 18, children: 0 }, tablesAuto: true });
    expect(more.draft.writes[0].data.tables.length).toBeGreaterThan(1);
    expect(more.data.tavoloScelto.perche.length).toBeGreaterThan(0);
    const full = await ask({ adulti: 90 });
    expect(full.draft.writes[0].data).toMatchObject({ tables: [], tableNumber: null, tablesAuto: false });
    expect(full.draft.warnings.join()).toContain("Nessun tavolo libero basta per tutti");
    expect((await ask({ aggiungi_nota: "compleanno" })).draft.writes[0].fields).toEqual(["notes"]);
  });

  test("disdetta: gli stessi campi dell'app; un nome sentito male si trova e si dice", async () => {
    const list = [{ id: "r1", date: "2026-11-27", time: "20:00", name: "Cacciatore", status: "confirmed", covers: { adults: 2, children: 0 }, tables: [4], tableNumber: 4 }, { id: "r2", date: "2026-11-27", time: "20:00", name: "Verdi", status: "confirmed", covers: { adults: 2 } }];
    const res = await plugin.handlers.menu_disdetta_prepara({ nome: "caciatori" }, fakeCtx({ reservations: list }));
    expect(res.draft.summary).toBe("Disdetta: Cacciatore · 27/11/2026 20:00 · 2 adulti · si libera il tavolo 4");
    expect(res.draft.warnings.join()).toContain("Ho sentito «caciatori»");
    expect(res.draft.writes).toMatchObject([{ op: "update", path: "reservations/r1", ifUpdateTime: "t1", data: { status: "cancelled", cancelledBy: { uid: "w1" }, expireAt: new Date("2026-12-27T18:00:00Z") } }]);
    const source = await readFile(new URL("../src/reservationsData.js", import.meta.url), "utf8");
    const fields = /cancelledFields = [^{]*\{([^}]*)\}/.exec(source)[1].split(",").map((x) => x.split(":")[0].trim()).filter(Boolean).sort();
    expect(keys(res.draft.writes[0].data)).toEqual(fields);
    const found = await plugin.handlers.menu_prenotazioni_cerca({ nome: "i Verdi" }, fakeCtx({ reservations: list }));
    expect(found.data.prenotazioni.map((r) => r.id)).toEqual(["r2"]);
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

  test("tavoli uniti: occupati tutti, trovati da ogni numero; la prenotazione avviata porta i suoi tavoli", async () => {
    const ctx = fakeCtx({
      "menu/data": menu,
      orders: [{ id: "o1", status: "open", tableNumber: 10, tables: [10, 11], tableName: "Bianchi", items: [] }],
      reservations: [
        { id: "r1", date: "2026-11-27", time: "20:00", name: "Verdi", status: "confirmed", tableNumber: 5, tables: [5, 6], covers: { adults: 9 }, guestMarks: ["highchair"] },
        { id: "r2", date: "2026-11-27", time: "20:00", name: "Neri", status: "confirmed", tableNumber: 9, tables: [9, 11], covers: { adults: 9 } },
      ],
    });
    expect((await plugin.handlers.menu_tavolo_prepara({ nome: "X", adulti: 2, tavolo: 11 }, ctx).catch((e) => e)).code).toBe("CONFLICT");
    expect((await plugin.handlers.menu_tavolo_prepara({ nome: "neri", adulti: 9 }, ctx).catch((e) => e)).code).toBe("CONFLICT");
    const opened = await plugin.handlers.menu_tavolo_prepara({ nome: "verdi", adulti: 9 }, ctx);
    expect(opened.draft.writes[0].data).toMatchObject({ tableNumber: 5, tables: [5, 6], guestMarks: ["highchair"] }); // anche chi sono (core/seatKinds.js)
    const added = await plugin.handlers.menu_comanda_prepara({ tavolo: 11, righe: [{ piatto: "margherita" }] }, ctx);
    expect(added.draft.summary).toContain("Bianchi (tavolo 10)");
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
    expect(manifest.tools.find((t) => t.name === "menu_incassi_riepilogo").roles).toEqual(["owner", "admin", "developer"]);
    expect((await plugin.handlers.menu_incassi_riepilogo({ dal: "2026-01-01", al: "2026-12-31" }, ctx).catch((e) => e)).code).toBe("INVALID_INPUT");
  });
});

test.describe("Assistente: proposte al tavolo, fuori menù e prezzi concordati", () => {
  // Come il menù vero: menù della casa, menù baby, carta dei vini con gli abbinamenti nelle descrizioni.
  const menu = { coperto: { adults: "2,00", children: "1,00" }, categories: [
    { id: "c-menu", name: "I Nostri Menù", items: [
      { id: "m1", name: "Menù completo ", price: "22,00", description: "Antipasto completo + Primo del giorno + Grigliata mista" },
      { id: "m2", name: "Menù Primo", price: "16,00", description: "Antipasto completo + Primo del giorno" },
      { id: "m3", name: "Menù della domenica", price: "25,00", staffOnly: true, visible: false },
    ] },
    { id: "c-baby", name: "Menù Baby", items: [{ id: "k1", name: "Menu baby completo", price: "12,00", description: "Penne al pomodoro, cotoletta e patatine." }, { id: "k2", name: "Penne al pomodoro", price: "5,00" }] },
    { id: "c-primi", name: "Primi", items: [{ id: "p1", name: "Paccheri freschi con ragù di salsiccia", price: "6,00" }] },
    { id: "c-sec", name: "Secondi", items: [{ id: "s1", name: "Tagliata (280 gr. ca)", price: "18,00" }, { id: "s2", name: "Grigliata mista", price: "8,00" }] },
    { id: "c-pren", name: "Su Prenotazione", items: [{ id: "x1", name: "Agnello al forno con patate", price: "SU RICHIESTA" }] },
    { id: "c-bev", name: "Bibite e Birre", items: [
      { id: "b1", name: "Acqua Minerale 75cl", price: "2,00", kitchenTicket: false }, { id: "b2", name: "Coca-Cola 33cl", price: "2,00", kitchenTicket: false },
      { id: "b3", name: "Birra Paulaner alla spina media (50cl)", price: "5,00", kitchenTicket: false },
    ] },
    { id: "c-vini", name: "Carta dei Vini", items: [
      { id: "v1", name: "Gaglioppo IGT — Statti", price: "18,00", kitchenTicket: false, description: "100% Gaglioppo, di rara eleganza. Perfetto con primi piatti importanti, carni arrosto e di cavallo." },
      { id: "v2", name: "Critone Cirò Bianco IGT", price: "15,00", kitchenTicket: false, description: "Fresco e sapido. Ideale con antipasti, formaggi freschi e verdure." },
      { id: "v3", name: "Vino della casa (Rosso o Bianco) 1L", price: "6,00", kitchenTicket: false },
    ] },
  ] };

  test("proposte: Menù completo per tutti gli adulti, menù baby per i bambini, bevande tutte insieme con il vino abbinato", () => {
    expect(kindOf({ name: "Menù completo" }, { name: "I Nostri Menù" })).toBe("menu");
    expect(kindOf({ name: "Penne al pomodoro" }, { name: "Menù Baby" })).toBe("bambini");
    expect(kindOf({ name: "Coca-Cola 33cl" }, { name: "Bibite e Birre" })).toBe("bibita");
    expect(kindOf({ name: "Agnello" }, { name: "" })).toBe("secondo");
    const out = tableSuggestions({ menu, adults: 4, children: 2, lines: [{ menuItemId: "p1", name: "Paccheri", quantity: 2 }, { menuItemId: "s1", name: "Tagliata", quantity: 2 }] });
    expect(out.menuCompleto).toMatchObject({ nome: "Menù completo", prezzo: "€ 22,00", comprende: "Antipasto completo + Primo del giorno + Grigliata mista", daProporre: 4 });
    expect(out.menuCompleto.alternative.map((a) => a.nome)).toEqual(["Menù Primo"]); // il menù della domenica è nascosto
    expect(out.menuBambini).toMatchObject({ nome: "Menu baby completo", daProporre: 2 });
    expect(out.bevande.vini[0]).toEqual({ nome: "Gaglioppo IGT — Statti", prezzo: "€ 18,00", perche: "Perfetto con primi piatti importanti, carni arrosto e di cavallo." });
    expect(out.bevande.vinoDellaCasa[0].nome).toBe("Vino della casa (Rosso o Bianco) 1L");
    expect(out.bevande.acqua[0].nome).toBe("Acqua Minerale 75cl");
    expect(out.bevande.bibite[0].nome).toBe("Coca-Cola 33cl");
    expect(out.bevande.birre[0].nome).toMatch(/Paulaner/);
    // Con l'acqua ma senza vino: solo il vino; con menù e bevande per tutti: niente.
    expect(Object.keys(tableSuggestions({ menu, adults: 2, lines: [{ menuItemId: "m1", quantity: 2 }, { menuItemId: "b1", quantity: 1 }, { menuItemId: "p1", quantity: 1 }] }))).toEqual(["vino"]);
    expect(tableSuggestions({ menu, adults: 2, lines: [{ menuItemId: "m1", quantity: 2 }, { menuItemId: "v3", quantity: 1 }] })).toBe(null);
    // Antipasti → il bianco che li cita.
    expect(drinkPairings(menu, ["antipasto"]).vini[0].nome).toBe("Critone Cirò Bianco IGT");
  });

  test("il tipo scelto dal ristoratore vince sulle parole del nome: prima il piatto, poi la categoria", () => {
    const altro = { categories: [
      { id: "c1", name: "Cantina", kind: "vino", items: [{ id: "a", name: "Etichetta nera", price: "20,00", description: "Ideale con antipasti." }] },
      { id: "c2", name: "Da bere", kind: "bibita", items: [{ id: "b", name: "Sorgente 1L", price: "2,00", kind: "acqua" }, { id: "c", name: "Pasta di mandorle", price: "3,00" }] },
    ] };
    const proposte = drinkPairings(altro, ["antipasto"]);
    expect(proposte.vini.map((v) => v.nome)).toEqual(["Etichetta nera"]);
    expect(proposte.acqua.map((v) => v.nome)).toEqual(["Sorgente 1L"]);
    expect(proposte.bibite.map((v) => v.nome)).toEqual(["Pasta di mandorle"]);
    // Un valore che non esiste non conta: si torna a intuire dal nome.
    expect(kindOf({ name: "Tiramisù", kind: "boh" }, { name: "Fine pasto" })).toBe("dolce");
    expect(guessKind({ name: "Tiramisù" })).toBe("dolce");
    expect(["Vino", "caffè", "Menù a prezzo fisso", "", "boh"].map(parseKind)).toEqual(["vino", "caffe", "menu", "", null]);
  });

  test("gruppo con menù concordato nelle note della prenotazione: niente Menù completo, il concordato arriva al modello", async () => {
    const ctx = fakeCtx({
      "menu/data": menu, orders: [],
      reservations: [{ id: "r1", date: "2026-11-27", time: "13:00", name: "Comunione Bianchi", status: "confirmed", notes: "Menù concordato 25€ a persona: antipasto della casa, paccheri, grigliata", covers: { adults: 20, children: 6 } }],
    });
    const res = await plugin.handlers.menu_tavolo_prepara({ nome: "Comunione Bianchi", adulti: 20, bambini: 6, righe: [
      { piatto: "Menù concordato", quantita: 20, prezzo: 25, fuori_menu: true, note: "antipasto della casa, paccheri, grigliata" },
      { piatto: "menu baby completo", quantita: 6 },
    ] }, ctx);
    expect(res.data.prenotazione).toEqual({ ora: "13:00", coperti: "20 adulti, 6 bambini", note: "Menù concordato 25€ a persona: antipasto della casa, paccheri, grigliata" });
    expect(res.data.proposte.menuConcordato.persone).toBe(26);
    expect(res.data.proposte.menuCompleto).toBeUndefined();
    expect(res.draft.preview.chiave).toBe("tavolo:comunione bianchi");
    expect(res.draft.summary).toBe("Apro Comunione Bianchi (tavolo 1) · 20 adulti, 6 bambini · prenotazione delle 13:00 · comanda: 20× Menù concordato (fuori menù) (antipasto della casa, paccheri, grigliata), 6× Menu baby completo · € 572,00");
    const [line] = res.draft.writes[0].data.items;
    expect(line).toMatchObject({ menuItemId: null, name: "Menù concordato", price: "25,00", categoryName: "Fuori menù", originalPrice: null });
    expect(res.draft.preview.righe[0]).toMatchObject({ fuoriMenu: true, prezzo: "25,00" });
  });

  test("righe fuori menù, prezzo concordato o offerto, piatti su richiesta: il prezzo lo dice la persona", async () => {
    const ctx = fakeCtx({ "menu/data": menu, orders: [{ id: "o1", status: "open", tableNumber: 4, tableName: "Rossi", covers: { adults: 2 }, items: [] }] });
    const res = await plugin.handlers.menu_comanda_prepara({ tavolo: 4, righe: [
      { piatto: "spumante della casa", prezzo: 12, fuori_menu: true, cucina: false },
      { piatto: "grigliata della casa", prezzo: "15,50", fuori_menu: true },
      { piatto: "menù completo", quantita: 2, prezzo: 20 },
      { piatto: "tagliata", prezzo: 0 },
      { piatto: "agnello", prezzo: 16 },
    ] }, ctx);
    const items = res.draft.writes[0].data.items;
    expect(items.map((l) => [l.name, l.price, l.originalPrice, l.priceNote, l.menuItemId])).toEqual([
      ["Spumante della casa", "12,00", null, null, null],
      ["Grigliata della casa", "15,50", null, null, null],
      ["Menù completo ", "20,00", "22,00", "Prezzo concordato", "m1"],
      ["Tagliata (280 gr. ca)", "0,00", "18,00", "Offerto", "s1"],
      ["Agnello al forno con patate", "16,00", null, null, "x1"],
    ]);
    expect(items[0].kitchenTicket).toBe(false);
    expect(lineGoesToKitchen(items[0], menu)).toBe(false);
    expect(lineGoesToKitchen(items[1], menu)).toBe(true);
    // Nello scontrino della cucina la grigliata della casa sì, lo spumante no.
    const job = res.draft.writes[1].data.payload;
    expect(job.groups.flatMap((g) => g.lines.map((l) => l.name))).toEqual(["Menù completo ", "Tagliata (280 gr. ca)", "Agnello al forno con patate", "Grigliata della casa"]);
    expect(res.draft.preview.chiave).toBe("comanda:o1");
    // Prezzi mancanti → chiede; prezzi assurdi → no; piatto sconosciuto → suggerisce il fuori menù.
    const ask = async (r) => (await plugin.handlers.menu_comanda_prepara({ tavolo: 4, righe: [r] }, ctx).catch((e) => e));
    expect((await ask({ piatto: "agnello" })).code).toBe("NEEDS_ACTION");
    expect((await ask({ piatto: "porchetta", fuori_menu: true })).code).toBe("NEEDS_ACTION");
    expect((await ask({ piatto: "tagliata", prezzo: -3 })).code).toBe("INVALID_INPUT");
    const unknown = await ask({ piatto: "porchetta" });
    expect(unknown.code).toBe("NOT_FOUND");
    expect(unknown.message).toMatch(/fuori menù/);
    // Lo spumante della casa conta come vino e i 2 menù coprono i 2 adulti: niente da proporre.
    expect(res.data.proposte).toBe(null);
    const water = await plugin.handlers.menu_comanda_prepara({ tavolo: 4, righe: [{ piatto: "acqua" }, { piatto: "paccheri" }] }, ctx);
    expect(Object.keys(water.data.proposte)).toEqual(["menuCompleto", "vino"]);
  });

  test("prezzo di un piatto già in comanda: tutte le sue righe, motivo sul preconto, ritorno al prezzo del menù", async () => {
    const line = (lineId, menuItemId, name, price, quantity) => buildOrderLine({ lineId, menuItemId, name, price, quantity, categoryId: "c-menu", categoryName: "I Nostri Menù" }, "t");
    const order = { id: "o1", status: "open", tableNumber: 6, tableName: "Bianchi", covers: { adults: 12 }, items: [line("a", "m1", "Menù completo ", "22,00", 8), line("b", "b1", "Acqua Minerale 75cl", "2,00", 4), line("c", "m1", "Menù completo ", "22,00", 4)] };
    const ctx = fakeCtx({ "menu/data": menu, orders: [order] });
    const res = await plugin.handlers.menu_prezzo_prepara({ nome: "Bianchi", piatto: "menù completo", prezzo: 20, motivo: "Menù concordato" }, ctx);
    expect(res.draft.summary).toBe("Prezzo Bianchi (tavolo 6): 12× Menù completo  a € 20,00 (Menù concordato) · € 264,00 → € 240,00");
    const [w] = res.draft.writes;
    expect(w).toMatchObject({ op: "update", path: "orders/o1", ifUpdateTime: "t1", fields: ["items"] });
    expect(w.data.items.map((l) => [l.lineId, l.price, l.originalPrice, l.priceNote])).toEqual([["a", "20,00", "22,00", "Menù concordato"], ["b", "2,00", null, null], ["c", "20,00", "22,00", "Menù concordato"]]);
    // Tornare al prezzo del menù toglie la nota; 0 = offerto.
    order.items = w.data.items;
    const back = await plugin.handlers.menu_prezzo_prepara({ tavolo: 6, piatto: "menu completo", prezzo: 22 }, ctx);
    expect(back.draft.writes[0].data.items[0]).toMatchObject({ price: "22,00", originalPrice: null, priceNote: null });
    const gift = await plugin.handlers.menu_prezzo_prepara({ tavolo: 6, piatto: "acqua", prezzo: 0 }, ctx);
    expect(gift.draft.writes[0].data.items[1]).toMatchObject({ price: "0,00", originalPrice: "2,00", priceNote: "Offerto" });
    expect((await plugin.handlers.menu_prezzo_prepara({ tavolo: 6, piatto: "tiramisù", prezzo: 3 }, ctx).catch((e) => e)).code).toBe("NOT_FOUND");
    expect((await plugin.handlers.menu_prezzo_prepara({ tavolo: 6, piatto: "acqua" }, ctx).catch((e) => e)).code).toBe("NEEDS_ACTION");
  });

  test("abbinamenti: per piatti detti o per un tavolo aperto, solo dal menù", async () => {
    const ctx = fakeCtx({ "menu/data": menu, orders: [{ id: "o1", status: "open", tableNumber: 5, covers: { adults: 2, children: 1 }, items: [{ menuItemId: "p1", name: "Paccheri", quantity: 2 }] }] });
    const byDish = await plugin.handlers.menu_abbinamenti_cerca({ piatti: ["tagliata", "paccheri"] }, ctx);
    expect(byDish.data.bevande.portate).toEqual(["secondo", "primo"]);
    expect(byDish.data.bevande.vini[0].nome).toBe("Gaglioppo IGT — Statti");
    const byTable = await plugin.handlers.menu_abbinamenti_cerca({ tavolo: 5 }, ctx);
    expect(Object.keys(byTable.data.proposte)).toEqual(["menuCompleto", "menuBambini", "bevande"]);
    for (const name of ["menu_prezzo_prepara", "menu_abbinamenti_cerca"]) expect(manifest.tools.find((t) => t.name === name).roles).toContain("waiter");
  });
});

// Gestione del menù dalla chat (menu_carta_prepara): stesse modifiche della
// cassa (src/core/menuEdit.js), una sola bozza, solo i campi cambiati con la
// precondizione sul menù letto, solo per proprietario e amministratori.
test.describe("Gestione menù dall'assistente", () => {
  const baseMenu = () => ({
    id: "data", restaurantName: "Masseria", coperto: { adults: "2,00", children: "1,00" }, theme: "rustica",
    categories: [
      { id: "cat-primi", name: "Primi", subtitle: "", visible: true, items: [
        { id: "item-carbonara", name: "Carbonara", price: "12,00", description: "Guanciale e pecorino", visible: true, staffOnly: false },
        { id: "item-paccheri", name: "Paccheri al ragù", price: "11,00", description: "", visible: true, staffOnly: false },
      ] },
      { id: "cat-bevande", name: "Bevande", subtitle: "", visible: true, items: [
        { id: "item-acqua", name: "Acqua naturale", price: "2,00", visible: true, staffOnly: false, kitchenTicket: false },
      ] },
    ],
    translations: { en: { categories: { "cat-primi": { name: "First courses", items: { "item-carbonara": { name: "Carbonara", description: "Guanciale and pecorino" } } } } } },
  });
  const admin = (collections) => ({ ...fakeCtx(collections), user: { uid: "a1", name: "Admin", role: "admin" } });

  test("finito, prezzo e piatto nuovo in una bozza: stesso menù che salverebbe la cassa", async () => {
    const menu = baseMenu();
    const ctx = admin({ "menu/data": menu });
    const res = await plugin.handlers.menu_carta_prepara({ piatti: [
      { piatto: "carbonara", prezzo: "13" },
      { piatto: "paccheri", visibile: false },
      { nuovo: true, nome: "Spritz", categoria: "bevande", prezzo: "6,50" },
    ] }, ctx);
    expect(res.ok).toBe(true);
    const [w] = res.draft.writes;
    expect(res.draft.writes).toHaveLength(1);
    expect(w).toMatchObject({ op: "update", path: "menu/data", ifUpdateTime: "t1", fields: ["categories"] });
    const spritzId = res.data.result.nuovi[0].id;
    const app = combineEdits(
      menuEdits.updateItem("item-carbonara", { price: "13,00" }),
      menuEdits.updateItem("item-paccheri", { visible: false }),
      menuEdits.addItem("cat-bevande", { id: spritzId, name: "Spritz", price: "6,50", kitchenTicket: false, repeatable: false, visible: true, staffOnly: false, description: "", tag: "", searchTags: "", image: "" }),
    )(baseMenu());
    expect(w.data.categories).toEqual(app.categories);
    expect(res.draft.summary).toMatch(/Carbonara.*€ 12,00 → € 13,00/);
    expect(res.draft.summary).toMatch(/Paccheri al ragù.*nascosto/);
    expect(res.draft.summary).toMatch(/nuovo piatto «Spritz» in Bevande a € 6,50 \(non in comanda\)/);
    expect(res.draft.preview.chiave).toBe("carta");
  });

  test("tipo di categoria e piatto dalla chat: stessi campi della cassa, tipo sconosciuto rifiutato, elenco del manifest allineato", async () => {
    const ctx = admin({ "menu/data": baseMenu() });
    const res = await plugin.handlers.menu_carta_prepara({ categorie: [{ categoria: "bevande", tipo: "Bibita" }], piatti: [{ piatto: "acqua", tipo: "acqua" }] }, ctx);
    const app = combineEdits(menuEdits.updateCategory("cat-bevande", { kind: "bibita" }), menuEdits.updateItem("item-acqua", { kind: "acqua" }))(baseMenu());
    expect(res.draft.writes[0].data.categories).toEqual(app.categories);
    expect(res.draft.summary).toMatch(/tipo: Bibita.*tipo: Acqua/);
    const wrong = await plugin.handlers.menu_carta_prepara({ categorie: [{ categoria: "bevande", tipo: "boh" }] }, ctx).catch((e) => e);
    expect(wrong.code).toBe("INVALID_INPUT");
    const { piatti, categorie } = manifest.tools.find((x) => x.name === "menu_carta_prepara").inputSchema.properties;
    for (const p of [piatti, categorie]) expect(p.items.properties.tipo.enum).toEqual([...DISH_KINDS.map((k) => k.key), ""]);
  });

  test("più menù: si cambia quello nominato, si avvisa se il piatto è anche altrove; comande e clienti usano quello del momento", async () => {
    const sunday = { id: "domenica", name: "Domenica", fixedPrice: "30,00", included: "tutto", categories: [{ ...baseMenu().categories[0], items: [{ ...baseMenu().categories[0].items[0], price: "0,00" }] }] };
    const plan = { now: { id: "domenica", until: "" }, days: {} };
    const collections = { "menu/data": { ...baseMenu(), menuPlan: plan }, menus: [sunday], orders: [{ id: "o1", status: "open", tableNumber: 5, tableName: "", covers: { adults: 2, children: 0 }, items: [] }, { id: "o2", status: "open", tableNumber: 6, menuId: "main", covers: { adults: 2, children: 0 }, items: [] }] };
    const ctx = admin(collections);
    const edit = await plugin.handlers.menu_carta_prepara({ menu: "menù della domenica", piatti: [{ piatto: "carbonara", visibile: false }] }, ctx);
    expect(edit.draft.writes[0]).toMatchObject({ op: "update", path: "menus/domenica", fields: ["categories"] });
    expect(edit.draft.summary).toMatch(/^Domenica: /);
    expect(edit.draft.warnings.join(" ")).toContain("«Carbonara» è anche in: Menù principale");
    const main = await plugin.handlers.menu_carta_prepara({ piatti: [{ piatto: "carbonara", visibile: false }] }, ctx);
    expect(main.draft.writes[0].path).toBe("menu/data");
    expect((await plugin.handlers.menu_carta_prepara({ menu: "natale", piatti: [{ piatto: "carbonara", visibile: false }] }, ctx).catch((e) => e)).message).toContain("Menù principale, Domenica");
    expect((await plugin.handlers.menu_carta_prepara({ menu: "domenica", impostazioni: { luogo: "Qui" } }, ctx).catch((e) => e)).code).toBe("INVALID_INPUT");

    const order = await plugin.handlers.menu_comanda_prepara({ tavolo: 5, righe: [{ piatto: "carbonara" }] }, ctx);
    expect(order.draft.writes[0].data.items[0]).toMatchObject({ name: "Carbonara", price: "0,00" });
    const fixed = await plugin.handlers.menu_comanda_prepara({ tavolo: 5, righe: [{ piatto: "domenica", quantita: 2 }] }, admin({ ...collections, menus: [{ ...sunday, coversIncluded: true }] }));
    expect(fixed.draft.writes[0].data.items[0]).toMatchObject({ name: "Domenica", quantity: 2, coversIncluded: true });
    const usual = await plugin.handlers.menu_comanda_prepara({ tavolo: 6, righe: [{ piatto: "carbonara" }] }, ctx);
    expect(usual.draft.writes[0].data.items[0].price).toBe("12,00");
  });

  test("piatto nuovo senza prezzo o categoria: si chiede, non si inventa", async () => {
    const ctx = admin({ "menu/data": baseMenu() });
    const noPrice = await plugin.handlers.menu_carta_prepara({ piatti: [{ nuovo: true, nome: "Tiramisù", categoria: "primi" }] }, ctx).catch((e) => e);
    expect(noPrice.code).toBe("NEEDS_ACTION");
    const noCat = await plugin.handlers.menu_carta_prepara({ piatti: [{ nuovo: true, nome: "Tiramisù", prezzo: "6" }] }, ctx).catch((e) => e);
    expect(noCat.code).toBe("NEEDS_ACTION");
  });

  test("categoria nuova e piatto nella stessa chiamata, coperto, eliminazioni con avviso, traduzioni da rivedere", async () => {
    const ctx = admin({ "menu/data": baseMenu() });
    const res = await plugin.handlers.menu_carta_prepara({
      categorie: [{ nuova: true, nome: "Dolci", sottotitolo: "Fatti in casa" }, { categoria: "bevande", sposta: "prima" }],
      piatti: [{ nuovo: true, nome: "Tiramisù", categoria: "Dolci", prezzo: "su richiesta" }, { piatto: "carbonara", descrizione: "Guanciale croccante e pecorino" }, { piatto: "acqua", elimina: true }],
      impostazioni: { copertoAdulti: 2.5, tema: "Minimal" },
    }, ctx);
    const data = res.draft.writes[0].data;
    expect(res.draft.writes[0].fields.sort()).toEqual(["categories", "coperto", "theme"]);
    expect(data.coperto).toEqual({ adults: "2,50", children: "1,00" });
    expect(data.theme).toBe("minimal");
    expect(data.categories.map((c) => c.name)).toEqual(["Bevande", "Primi", "Dolci"]);
    expect(data.categories[0].items).toEqual([]);
    expect(data.categories[2]).toMatchObject({ subtitle: "Fatti in casa", items: [{ name: "Tiramisù", price: "SU RICHIESTA", kitchenTicket: true }] });
    expect(res.draft.summary).toMatch(/ELIMINA «Acqua naturale»/);
    expect(res.draft.warnings.join(" ")).toMatch(/Traduzioni di «Carbonara» \(en\)/);
    expect(res.draft.warnings.join(" ")).toMatch(/Le comande già fatte non cambiano/);
  });

  test("costo interno: documento a parte, creato o aggiornato solo per il piatto (id con trattino quotato)", async () => {
    const created = await plugin.handlers.menu_carta_prepara({ piatti: [{ piatto: "carbonara", costo: 3.2 }] }, admin({ "menu/data": baseMenu() }));
    expect(created.draft.writes).toEqual([{ op: "create", path: "menuCosts/data", data: { "item-carbonara": "3,20" } }]);
    const updated = await plugin.handlers.menu_carta_prepara({ piatti: [{ piatto: "carbonara", costo: "3,5" }] }, admin({ "menu/data": baseMenu(), "menuCosts/data": { id: "data", "item-paccheri": "2,00" } }));
    expect(updated.draft.writes).toEqual([{ op: "update", path: "menuCosts/data", ifUpdateTime: "t1", fields: ["`item-carbonara`"], data: { "item-carbonara": "3,50" } }]);
  });

  test("un cameriere non cambia il menù; nessuna modifica reale → errore; nomi ambigui → candidati", async () => {
    const waiter = await plugin.handlers.menu_carta_prepara({ piatti: [{ piatto: "carbonara", visibile: false }] }, fakeCtx({ "menu/data": baseMenu() })).catch((e) => e);
    expect(waiter.code).toBe("FORBIDDEN");
    const same = await plugin.handlers.menu_carta_prepara({ piatti: [{ piatto: "carbonara", prezzo: "12" }] }, admin({ "menu/data": baseMenu() })).catch((e) => e);
    expect(same.code).toBe("INVALID_INPUT");
    const menu = baseMenu();
    menu.categories[0].items.push({ id: "item-scoglio", name: "Paccheri allo scoglio", price: "18,00", visible: true });
    const amb = await plugin.handlers.menu_carta_prepara({ piatti: [{ piatto: "paccheri", visibile: false }] }, admin({ "menu/data": menu })).catch((e) => e);
    expect(amb.code).toBe("AMBIGUOUS");
    expect(amb.data.candidates.map((c) => c.nome)).toEqual(["Paccheri al ragù", "Paccheri allo scoglio"]);
  });

  test("piatti_cerca dà id, stato e costo (solo agli admin); carta_leggi le impostazioni; la guida riconosce le frasi", async () => {
    const collections = { "menu/data": baseMenu(), "menuCosts/data": { id: "data", "item-carbonara": "3,20" } };
    const asAdmin = await plugin.handlers.menu_piatti_cerca({ testo: "carbonara" }, admin(collections));
    expect(asAdmin.data.piatti[0]).toMatchObject({ id: "item-carbonara", categoriaId: "cat-primi", nascosto: false, inComanda: true, costo: "€ 3,20" });
    const asWaiter = await plugin.handlers.menu_piatti_cerca({ testo: "carbonara" }, fakeCtx(collections));
    expect(asWaiter.data.piatti[0]).not.toHaveProperty("costo");
    const settings = await plugin.handlers.menu_carta_leggi({}, admin(collections));
    expect(settings.data).toMatchObject({ copertoAdulti: "2,00", tema: "rustica", lingue: ["en"] });
    const fold = (t) => ` ${t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()} `;
    const guideFor = (frase) => manifest.guides.filter((g) => g.match.some((r) => new RegExp(r, "i").test(fold(frase)))).map((g) => g.id);
    for (const frase of ["la burrata è finita", "porta la tagliata a 22 euro", "aggiungi tra i primi i paccheri", "il coperto passa a 2,50", "crea la categoria Pizze"]) {
      expect(guideFor(frase), frase).toContain("carta");
    }
  });
});

// Il profilo che parla con i clienti (bot/tools/public.js, docs/canali-clienti.md).
test.describe("Assistente dei clienti: strumenti", () => {
  const menu = {
    id: "data", restaurantName: "Trattoria", coperto: { adults: "2,00" },
    categories: [
      { id: "a", name: "Antipasti", items: [{ id: "1", name: "Bruschetta", price: "6,00", description: "Pomodoro" }, { id: "2", name: "Fuori carta", price: "9,00", staffOnly: true }, { id: "3", name: "Vecchio", visible: false }] },
      { id: "b", name: "Nascosta", visible: false, items: [{ id: "4", name: "Segreto" }] },
    ],
  };
  const reservations = [{ id: "r1", date: "2026-11-28", time: "20:30", name: "Rossi", phone: "333999", status: "confirmed", covers: { adults: 8, children: 0 } }];
  function publicCtx(more = {}) {
    const ctx = fakeCtx({ "menu/data": menu, menu: [menu], reservations });
    const written = [];
    Object.assign(ctx.db, { encodeWrites: (w) => w, commit: async (w) => { written.push(...w); } });
    return { ...ctx, written, clock: { ...ctx.clock, wall: new Date(2026, 10, 27, 19, 0) }, channel: "whatsapp", contact: "+393331234567", requestsLeft: 3, config: normalizeCustomerAssistant({ rules: { maxCoversPerSlot: 10 }, info: "C'è il parcheggio." }), ...more };
  }
  const tools = plugin.public.handlers;

  test("un profilo a parte: ogni strumento ha la sua descrizione e nessuno è tra quelli del personale", () => {
    const names = plugin.public.manifest.tools.map((t) => t.name);
    expect(names.sort()).toEqual(keys(tools));
    for (const n of names) {
      expect(n).toMatch(/^cliente_/);
      expect(plugin.handlers[n]).toBeUndefined();
    }
    expect(manifest.roles).not.toContain(plugin.public.manifest.role);
  });

  test("dice solo ciò che è pubblico: niente piatti nascosti, niente nomi né numeri di chi ha prenotato", async () => {
    const ctx = publicCtx();
    const all = [
      await tools.cliente_info_leggi({}, ctx), await tools.cliente_piatti_cerca({}, ctx),
      await tools.cliente_disponibilita_verifica({ data: "2026-11-28", ora: "20:30", persone: 4 }, ctx),
      await tools.cliente_disdetta_richiedi({ data: "2026-11-28", nome: "Rossi" }, ctx),
    ];
    const text = JSON.stringify(all);
    for (const secret of ["Fuori carta", "Vecchio", "Segreto", "333999"]) expect(text).not.toContain(secret);
    expect(all[1].data.piatti).toEqual([{ nome: "Bruschetta", categoria: "Antipasti", prezzo: "6,00", descrizione: "Pomodoro" }]);
    expect(all[0].data.informazioni).toBe("C'è il parcheggio.");
    expect(all[2].data).toEqual({ sipuo: false, risposta: "A cena a quell'ora non c'è posto.", orariVicini: ["20:00", "20:15", "20:45"] });
    expect(ctx.written).toEqual([]);
  });

  test("una prenotazione chiesta: prima il riepilogo, poi una richiesta (mai una prenotazione), con il numero da cui scrive", async () => {
    const ctx = publicCtx();
    const input = { data: "2026-11-28", ora: "21:00", adulti: 4, nome: "Bianchi", note: "Celiaca" };
    const first = await tools.cliente_prenotazione_richiedi(input, ctx);
    expect(first.data).toMatchObject({ registrata: false, riepilogo: "Bianchi, sabato 28 novembre alle 21:00 · 4 adulti, telefono +393331234567, note: Celiaca" });
    expect(ctx.written).toEqual([]);
    const done = await tools.cliente_prenotazione_richiedi({ ...input, confermato: true }, ctx);
    expect(done.data.registrata).toBe(true);
    expect(ctx.written).toHaveLength(1);
    expect(ctx.written[0].path).toMatch(/^customerRequests\//);
    expect(ctx.written[0].data).toMatchObject({ kind: "booking", status: "new", channel: "whatsapp", test: false, name: "Bianchi", notes: "Celiaca", covers: { adults: 4, children: 0 } });

    const full = await tools.cliente_prenotazione_richiedi({ ...input, ora: "20:30", confermato: true }, ctx);
    expect(full).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    const tooMany = await tools.cliente_messaggio_lascia({ messaggio: "Ciao", nome: "Bianchi", confermato: true }, publicCtx({ requestsLeft: 0 }));
    expect(tooMany.ok).toBe(false);
    await expect(tools.cliente_messaggio_lascia({ messaggio: "Ciao", nome: "Bianchi" }, publicCtx({ contact: "" }))).rejects.toThrow(/telefono/);
    expect(ctx.written).toHaveLength(1);
  });
});
