// Incassi (src/core/salesStats.js).
import { analyzeSales, compareAggregates, aggregateOrders, dayRangeIn, SALES_GROUPS, SALES_SORTS } from "../../src/core/salesStats.js";
import { euro } from "../text.js";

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
const MAX_ORDERS_QUERY = 2000;
async function closedOrders(ctx, from, to) {
  const { start, end } = dayRangeIn(from, to, ctx.clock.timeZone);
  return ctx.db.query("orders", { where: [["closedAt", ">=", start], ["closedAt", "<=", end]], orderBy: [["closedAt", "asc"]], limit: MAX_ORDERS_QUERY });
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

export const salesTools = {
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
