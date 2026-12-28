// Statistiche delle vendite: aggregazioni pure (senza Firebase né React) sulle
// comande chiuse. Le usa la Dashboard statistiche (statsData.js le riesporta,
// TillStats.jsx) e l'assistente (bot/plugin.js, menu_incassi_riepilogo), così
// i numeri del bot sono quelli dell'app.
import { orderTotalCents } from "./orderTotals.js";
import { parsePriceToCents } from "./money.js";
import { tablesLabel } from "./tables.js";

/* ============================== AGGREGATION ============================== */

const TOP_N = 10;
const WEEKDAY_LABELS = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

// Dish grouping key: prefers menuItemId (stable even if the dish is
// renamed), otherwise the name as a snapshot — never queries the current
// menu, consistent with the snapshot already saved on each line.
function dishKey(line) {
  return line.menuItemId ? `id:${line.menuItemId}` : `name:${line.name}`;
}

function emptyDishStat(line) {
  return { key: dishKey(line), name: line.name, categoryName: line.categoryName || "Altro", qty: 0, revenueCents: 0, marginCents: 0, qtyWithKnownCost: 0 };
}

function weekdayIndexMonFirst(date) {
  return (date.getDay() + 6) % 7; // getDay(): 0=Sunday → 0=Monday
}

// orders: raw array from fetchClosedOrdersInRange. includeAutoClosed=false
// excludes "auto_closed" statuses — pure recomputation, no new query.
export function aggregateOrders(orders, { includeAutoClosed = true } = {}) {
  const autoClosedCount = orders.filter((o) => o.status === "auto_closed").length;
  const included = includeAutoClosed ? orders : orders.filter((o) => o.status !== "auto_closed");

  let revenueCents = 0;
  let coversCount = 0;
  let dishesCount = 0;
  // Margin: only on lines with a snapshotted cost (line.cost, see
  // buildOrderLine in orders.js) — never on the cover charge, which has no
  // notion of dish cost. itemsRevenueCents (all lines) vs
  // marginRevenueCents (only those with a known cost) give the coverage %:
  // if a dish has no cost set in Gestione menù, or the order predates this
  // field, that line is excluded from the margin instead of being treated
  // as zero margin.
  let itemsRevenueCents = 0;
  let marginCents = 0;
  let marginRevenueCents = 0;
  const dishByKey = new Map();
  const categoryByName = new Map();
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, ordersCount: 0, revenueCents: 0 }));
  const weekday = WEEKDAY_LABELS.map((label, idx) => ({ weekday: idx, label, ordersCount: 0, revenueCents: 0 }));
  const waiterByName = new Map();

  for (const order of included) {
    const orderRevenue = orderTotalCents(order);
    revenueCents += orderRevenue;
    coversCount += (order.covers?.adults || 0) + (order.covers?.children || 0);

    const waiterName = order.waiterName || "—";
    if (!waiterByName.has(waiterName)) waiterByName.set(waiterName, { waiterName, ordersCount: 0, coversCount: 0, revenueCents: 0 });
    const waiterEntry = waiterByName.get(waiterName);
    waiterEntry.ordersCount += 1;
    waiterEntry.coversCount += (order.covers?.adults || 0) + (order.covers?.children || 0);
    waiterEntry.revenueCents += orderRevenue;

    const openedAtDate = order.openedAt?.toDate ? order.openedAt.toDate() : null;
    if (openedAtDate) {
      hourly[openedAtDate.getHours()].ordersCount += 1;
      hourly[openedAtDate.getHours()].revenueCents += orderRevenue;
      const wIdx = weekdayIndexMonFirst(openedAtDate);
      weekday[wIdx].ordersCount += 1;
      weekday[wIdx].revenueCents += orderRevenue;
    }

    for (const line of order.items || []) {
      const lineRevenue = parsePriceToCents(line.price) * line.quantity;
      dishesCount += line.quantity;
      itemsRevenueCents += lineRevenue;

      const key = dishKey(line);
      if (!dishByKey.has(key)) dishByKey.set(key, emptyDishStat(line));
      const dishEntry = dishByKey.get(key);
      dishEntry.qty += line.quantity;
      dishEntry.revenueCents += lineRevenue;
      // Name/category updated to the most recent occurrence seen (most
      // recent line, consistent with the snapshot at order time if the
      // dish was renamed during the range).
      dishEntry.name = line.name;
      dishEntry.categoryName = line.categoryName || "Altro";

      const catName = line.categoryName || "Altro";
      if (!categoryByName.has(catName)) categoryByName.set(catName, { categoryName: catName, qty: 0, revenueCents: 0, marginCents: 0 });
      const catEntry = categoryByName.get(catName);
      catEntry.qty += line.quantity;
      catEntry.revenueCents += lineRevenue;

      if (line.cost != null) {
        const lineMargin = lineRevenue - parsePriceToCents(line.cost) * line.quantity;
        dishEntry.marginCents += lineMargin;
        dishEntry.qtyWithKnownCost += line.quantity;
        catEntry.marginCents += lineMargin;
        marginCents += lineMargin;
        marginRevenueCents += lineRevenue;
      }
    }
  }

  const dishStats = Array.from(dishByKey.values());
  const topDishesByQty = [...dishStats].sort((a, b) => b.qty - a.qty).slice(0, TOP_N);
  const topDishesByRevenue = [...dishStats].sort((a, b) => b.revenueCents - a.revenueCents).slice(0, TOP_N);
  // Excludes dishes with no known cost at all: showing them at zero margin
  // would be misleading (they'd look like the least profitable dishes, when
  // really the data is just missing in Gestione menù).
  const topDishesByMargin = dishStats.filter((d) => d.qtyWithKnownCost > 0).sort((a, b) => b.marginCents - a.marginCents).slice(0, TOP_N);
  const categoryBreakdown = Array.from(categoryByName.values()).sort((a, b) => b.revenueCents - a.revenueCents);
  const perWaiter = Array.from(waiterByName.values())
    .map((w) => ({ ...w, avgReceiptCents: w.ordersCount > 0 ? Math.round(w.revenueCents / w.ordersCount) : 0 }))
    .sort((a, b) => b.revenueCents - a.revenueCents);

  const ordersCount = included.length;
  return {
    ordersCount,
    autoClosedCount,
    revenueCents,
    coversCount,
    avgReceiptCents: ordersCount > 0 ? Math.round(revenueCents / ordersCount) : 0,
    avgPerCoverCents: coversCount > 0 ? Math.round(revenueCents / coversCount) : 0,
    dishesCount,
    dishStats,
    topDishesByQty,
    topDishesByRevenue,
    topDishesByMargin,
    categoryBreakdown,
    hourlyDistribution: hourly,
    weekdayDistribution: weekday,
    perWaiter,
    itemsRevenueCents,
    marginCents,
    marginRevenueCents,
    // Share of dish/drink revenue covered by a known cost (0..1, null if
    // there are no dishes in the period) — used in the UI to flag when the
    // margin is only computed on part of the revenue.
    marginCoverage: itemsRevenueCents > 0 ? marginRevenueCents / itemsRevenueCents : null,
  };
}

function delta(a, b) {
  const d = b - a;
  // a===0: a finite percentage doesn't make sense ("growth from zero") — use
  // Infinity so the UI can tell it apart from an actual 0% (no change).
  const deltaPct = a > 0 ? d / a : b > 0 ? Infinity : 0;
  return { a, b, delta: d, deltaPct };
}

// The single comparison mechanism: used both for a free comparison between
// two user-chosen periods, and to find declining dishes (in that case aggA
// defaults to previousEquivalentRange(...) of period B).
export function compareAggregates(aggA, aggB) {
  const kpi = {
    revenueCents: delta(aggA.revenueCents, aggB.revenueCents),
    avgReceiptCents: delta(aggA.avgReceiptCents, aggB.avgReceiptCents),
    coversCount: delta(aggA.coversCount, aggB.coversCount),
    ordersCount: delta(aggA.ordersCount, aggB.ordersCount),
    dishesCount: delta(aggA.dishesCount, aggB.dishesCount),
    marginCents: delta(aggA.marginCents, aggB.marginCents),
  };

  const dishKeys = new Set([...aggA.dishStats.map((d) => d.key), ...aggB.dishStats.map((d) => d.key)]);
  const dishByKeyA = new Map(aggA.dishStats.map((d) => [d.key, d]));
  const dishByKeyB = new Map(aggB.dishStats.map((d) => [d.key, d]));
  const dishDeltas = Array.from(dishKeys, (key) => {
    const a = dishByKeyA.get(key);
    const b = dishByKeyB.get(key);
    const name = (b || a).name;
    const categoryName = (b || a).categoryName;
    return {
      key, name, categoryName,
      qtyA: a?.qty || 0, qtyB: b?.qty || 0, qtyDelta: (b?.qty || 0) - (a?.qty || 0),
      revenueA: a?.revenueCents || 0, revenueB: b?.revenueCents || 0, revenueDelta: (b?.revenueCents || 0) - (a?.revenueCents || 0),
    };
  }).sort((x, y) => x.qtyDelta - y.qtyDelta);

  const catNames = new Set([...aggA.categoryBreakdown.map((c) => c.categoryName), ...aggB.categoryBreakdown.map((c) => c.categoryName)]);
  const catByNameA = new Map(aggA.categoryBreakdown.map((c) => [c.categoryName, c]));
  const catByNameB = new Map(aggB.categoryBreakdown.map((c) => [c.categoryName, c]));
  const categoryDeltas = Array.from(catNames, (categoryName) => ({
    categoryName,
    revenueA: catByNameA.get(categoryName)?.revenueCents || 0,
    revenueB: catByNameB.get(categoryName)?.revenueCents || 0,
    revenueDelta: (catByNameB.get(categoryName)?.revenueCents || 0) - (catByNameA.get(categoryName)?.revenueCents || 0),
  })).sort((x, y) => y.revenueB - x.revenueB);

  const waiterNames = new Set([...aggA.perWaiter.map((w) => w.waiterName), ...aggB.perWaiter.map((w) => w.waiterName)]);
  const waiterByNameA = new Map(aggA.perWaiter.map((w) => [w.waiterName, w]));
  const waiterByNameB = new Map(aggB.perWaiter.map((w) => [w.waiterName, w]));
  const waiterDeltas = Array.from(waiterNames, (waiterName) => ({
    waiterName,
    revenueA: waiterByNameA.get(waiterName)?.revenueCents || 0,
    revenueB: waiterByNameB.get(waiterName)?.revenueCents || 0,
    revenueDelta: (waiterByNameB.get(waiterName)?.revenueCents || 0) - (waiterByNameA.get(waiterName)?.revenueCents || 0),
  })).sort((x, y) => y.revenueB - x.revenueB);

  return { kpi, dishDeltas, categoryDeltas, waiterDeltas };
}

/* ======================= ANALISI LIBERA (assistente) ======================= */
// L'assistente traduce una domanda ("chi ha chiuso più scontrini la settimana
// scorsa?", "quante margherite il sabato?") in una richiesta strutturata:
// periodo + raggruppamento + filtri + ordinamento. Il conto lo fa sempre
// questo codice, mai il modello.

export const SALES_GROUPS = ["nessuno", "cameriere", "piatto", "categoria", "giorno", "giorno_settimana", "ora", "tavolo"];
export const SALES_SORTS = ["incasso", "scontrini", "coperti", "quantita", "margine", "scontrino_medio", "chiave"];
const LINE_GROUPS = new Set(["piatto", "categoria"]);
const WEEKDAY_NAMES = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];

const asDate = (t) => (t && typeof t.toDate === "function" ? t.toDate() : t instanceof Date ? t : t ? new Date(t) : null);
const fold = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Ora e giorno "di parete" nel fuso del locale (il bot gira in UTC).
// Senza timeZone: l'ora locale del dispositivo, come la Dashboard.
export function wallParts(date, timeZone) {
  if (!timeZone) {
    const pad = (n) => String(n).padStart(2, "0");
    return { day: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`, hour: date.getHours(), weekday: (date.getDay() + 6) % 7 };
  }
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" })
    .formatToParts(date).filter((x) => x.type !== "literal").map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekday: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday) };
}

// Istante reale della mezzanotte di un giorno "AAAA-MM-GG" nel fuso dato
// (gestisce ora legale/solare).
export function startOfDayIn(dayKey, timeZone) {
  const [y, m, d] = dayKey.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const offsetAt = (ms) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(ms)).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms;
  };
  let t = guess - offsetAt(guess);
  const again = guess - offsetAt(t);
  if (again !== t) t = again;
  return new Date(t);
}

export function dayRangeIn(fromKey, toKey, timeZone) {
  const [y, m, d] = toKey.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return { start: startOfDayIn(fromKey, timeZone), end: new Date(startOfDayIn(next, timeZone).getTime() - 1) };
}

function emptyRow(key, label) {
  return { chiave: key, etichetta: label, incassoCents: 0, scontrini: 0, coperti: 0, quantita: 0, margineCents: 0, ricavoConCostoCents: 0, _orders: new Set() };
}

function groupOf(order, group, timeZone) {
  const when = asDate(order.openedAt) || asDate(order.closedAt);
  const parts = when ? wallParts(when, timeZone) : null;
  switch (group) {
    case "cameriere": return [order.waiterName || "—", order.waiterName || "—"];
    case "giorno": return parts ? [parts.day, parts.day] : ["?", "senza data"];
    case "giorno_settimana": return parts ? [String(parts.weekday), WEEKDAY_NAMES[parts.weekday]] : ["?", "senza data"];
    case "ora": return parts ? [String(parts.hour).padStart(2, "0"), `${String(parts.hour).padStart(2, "0")}:00`] : ["?", "senza ora"];
    case "tavolo": return [String(order.tableNumber ?? "?"), order.tableName ? `${order.tableName} (${(tablesLabel(order) || "tavolo ?").toLowerCase()})` : tablesLabel(order) || "Tavolo ?"];
    default: return ["tutto", "Totale"];
  }
}

// orders: comande chiuse del periodo (closedAt nel periodo).
// filtro: { cameriere, piatto, categoria } (testo, senza badare a maiuscole
// e accenti; "contiene"). Con un filtro su piatto/categoria incasso, quantità
// e margine contano solo quelle righe, scontrini e coperti le comande che le
// contengono.
// Ritorna importi in centesimi.
export function analyzeSales(orders, { raggruppa = "nessuno", ordina = null, limite = 10, filtro = {}, includiChiusureAutomatiche = true } = {}, { timeZone } = {}) {
  const group = SALES_GROUPS.includes(raggruppa) ? raggruppa : "nessuno";
  const fWaiter = fold(filtro.cameriere);
  const fDish = fold(filtro.piatto);
  const fCat = fold(filtro.categoria);
  const lineFilter = !!(fDish || fCat);
  const lineMatches = (l) => (!fDish || fold(l.name).includes(fDish)) && (!fCat || fold(l.categoryName).includes(fCat));
  const rows = new Map();
  const total = emptyRow("tutto", "Totale");
  const row = (key, label) => { if (!rows.has(key)) rows.set(key, emptyRow(key, label)); return rows.get(key); };
  let autoClosed = 0;

  // lineRevenue: l'incasso della riga conta per sé (gruppi per piatto o
  // categoria, filtro sulle righe); altrimenti l'incasso è il totale della
  // comanda, coperto compreso.
  const addLine = (r, order, line, lineRevenue) => {
    const revenue = parsePriceToCents(line.price) * (line.quantity || 0);
    r.quantita += line.quantity || 0;
    if (lineRevenue) r.incassoCents += revenue;
    if (line.cost != null) {
      r.margineCents += revenue - parsePriceToCents(line.cost) * (line.quantity || 0);
      r.ricavoConCostoCents += revenue;
    }
    r._orders.add(order.id);
  };

  for (const order of orders) {
    if (order.status === "auto_closed") { autoClosed += 1; if (!includiChiusureAutomatiche) continue; }
    if (fWaiter && !fold(order.waiterName).includes(fWaiter)) continue;
    const lines = (order.items || []).filter(lineMatches);
    if (lineFilter && lines.length === 0) continue;
    const covers = (order.covers?.adults || 0) + (order.covers?.children || 0);
    const targets = [total];
    if (!LINE_GROUPS.has(group) && group !== "nessuno") {
      const [k, label] = groupOf(order, group, timeZone);
      targets.push(row(k, label));
    }
    for (const r of targets) {
      if (!lineFilter) r.incassoCents += orderTotalCents(order);
      r.coperti += covers;
      for (const l of lines) addLine(r, order, l, lineFilter);
      r._orders.add(order.id);
    }
    if (LINE_GROUPS.has(group)) {
      for (const l of lines) {
        const k = group === "piatto" ? (l.menuItemId ? `id:${l.menuItemId}` : `nome:${l.name}`) : (l.categoryName || "Altro");
        const r = row(k, group === "piatto" ? l.name : (l.categoryName || "Altro"));
        r.etichetta = group === "piatto" ? l.name : r.etichetta;
        addLine(r, order, l, true);
      }
    }
  }

  const finish = (r) => {
    const scontrini = r._orders.size;
    const out = {
      chiave: r.chiave, etichetta: r.etichetta,
      incassoCents: r.incassoCents, scontrini, quantita: r.quantita,
      scontrinoMedioCents: scontrini ? Math.round(r.incassoCents / scontrini) : 0,
      margineCents: r.ricavoConCostoCents ? r.margineCents : null,
    };
    if (!LINE_GROUPS.has(group) || r === total) {
      out.coperti = r.coperti;
      out.spesaMediaCopertoCents = r.coperti ? Math.round(r.incassoCents / r.coperti) : 0;
    }
    return out;
  };

  const sortKey = SALES_SORTS.includes(ordina) ? ordina : ["giorno", "giorno_settimana", "ora", "tavolo"].includes(group) ? "chiave" : LINE_GROUPS.has(group) ? "quantita" : "incasso";
  const field = { incasso: "incassoCents", scontrini: "scontrini", coperti: "coperti", quantita: "quantita", margine: "margineCents", scontrino_medio: "scontrinoMedioCents" }[sortKey];
  let groups = [...rows.values()].map(finish);
  groups.sort((a, b) => {
    if (sortKey === "chiave") {
      const na = Number(a.chiave); const nb = Number(b.chiave);
      return Number.isFinite(na) && Number.isFinite(nb) ? na - nb : String(a.chiave).localeCompare(String(b.chiave));
    }
    return (b[field] ?? -Infinity) - (a[field] ?? -Infinity) || String(a.etichetta).localeCompare(String(b.etichetta));
  });
  const max = Math.max(1, Math.min(50, Number(limite) || 10));
  const truncated = Math.max(0, groups.length - max);
  groups = groups.slice(0, max);
  return { totale: finish(total), gruppi: group === "nessuno" ? [] : groups, raggruppa: group, ordinatoPer: sortKey, altriGruppi: truncated, chiusureAutomatiche: autoClosed };
}
