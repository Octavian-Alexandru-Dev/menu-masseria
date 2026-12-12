import { test, expect } from "@playwright/test";
import { readFile, readdir, stat } from "node:fs/promises";
import { validateManifest, validatePlugin } from "../bot/contract/validateManifest.js";
import plugin from "../bot/plugin.js";
import { buildReservation } from "../src/core/reservations.js";
import { buildOrderLine } from "../src/core/orderLine.js";
import { buildKitchenTicketPayload } from "../src/core/kitchenTicket.js";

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
