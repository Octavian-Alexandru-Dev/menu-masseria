// Le ore di lavoro sull'app, giorno per giorno. Puro. Le misure le prende
// `npm run ore` dalle conversazioni con Claude Code salvate sul computer di chi
// sviluppa (solo orari e conteggi, mai il testo); le ore da fatturare le decide
// e le conferma una persona. Spiegazione: docs/segnalazioni.md.
//
// Misure diverse, da non confondere:
//  - `minutes`: il tempo della persona, stimato dai suoi messaggi. Due messaggi
//    vicini contano tutto il tempo in mezzo, uno isolato conta ALONE;
//  - `agentMinutes`: il tempo in cui l'assistente ha lavorato, anche da solo.
//    Le conversazioni aperte insieme non si sommano: contano una volta;
//  - `crew`: il tempo di ogni singolo agente. Due agenti insieme per un'ora
//    sono un'ora di `agentMinutes` e due ore di `crew`.
// Il valore dei token è quello di listino del giorno (core/modelPrices.js).
import { modelId, replyCost, TOKEN_KINDS } from "./modelPrices.js";
import { dollarText, estimate, euroText } from "./workBilling.js";

const MINUTE = 60_000;
export const PERSON_GAP = 30 * MINUTE;
export const AGENT_GAP = 5 * MINUTE;
export const ALONE = 10 * MINUTE;
// Prima delle conversazioni salvate restano solo i lavori consegnati (commit): due
// entro un'ora e mezza sono lo stesso lavoro, uno isolato vale mezz'ora.
export const COMMIT_GAP = 90 * MINUTE;
export const COMMIT_ALONE = 30 * MINUTE;
export const BILLING_STEP = 15;
export const DONE_MAX = 12;
export const TIME_ZONE = "Europe/Rome";

export const dayOf = (at) => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

/** Minuti coperti da una fila di istanti: le pause più lunghe di `gap` non contano. */
export function activeMinutes(times, { gap, alone = 0 }) {
  const sorted = [...times].sort((a, b) => a - b);
  let total = 0, start = null, last = null;
  const close = () => { if (start !== null) total += Math.max(last - start, alone); };
  for (const at of sorted) {
    if (last === null || at - last > gap) { close(); start = at; }
    last = at;
  }
  close();
  return Math.round(total / MINUTE);
}

const sum = (list, pick) => list.reduce((total, item) => total + (pick(item) || 0), 0);
const round = (n) => Math.round(n * 10_000) / 10_000;

/** Le risposte (o le righe già sommate) raccolte per modello, dal più costoso. */
function byModel(rows) {
  const names = [...new Set(rows.map((row) => row.model))];
  return names.map((model) => {
    const mine = rows.filter((row) => row.model === model);
    return {
      model, replies: sum(mine, (row) => row.replies),
      ...Object.fromEntries(TOKEN_KINDS.map((kind) => [kind, sum(mine, (row) => row[kind])])),
      cost: mine.some((row) => row.cost === null) ? null : round(sum(mine, (row) => row.cost)),
    };
  }).sort((a, b) => (b.cost || 0) - (a.cost || 0));
}

/** Il tempo di ogni agente: { helper (chiamato in aiuto da un altro), minutes }, dal più lungo. */
function crewOf(events) {
  const agents = new Map();
  for (const e of events) {
    if (e.person) continue;
    const key = `${e.session}/${e.agent || ""}`;
    if (!agents.has(key)) agents.set(key, { helper: Boolean(e.agent), times: [] });
    agents.get(key).times.push(e.at);
  }
  return [...agents.values()].map(({ helper, times }) => ({ helper, minutes: activeMinutes(times, { gap: AGENT_GAP }) }))
    .filter((agent) => agent.minutes > 0).sort((a, b) => b.minutes - a.minutes);
}

/**
 * events: [{ at (ms), session, agent (solo se chiamato in aiuto), person (l'ha
 * scritto una persona), usage? { model, fast, input, output, read, write5, write1h } }];
 * commits: [{ at, title }] → [{ day, minutes, agentMinutes, sessions, tokens, done }].
 */
export function workByDay(events, commits = []) {
  const days = new Map();
  const start = Math.min(...events.map((e) => e.at)); // prima di qui le conversazioni non ci sono più
  const of = (at) => { const day = dayOf(at); if (!days.has(day)) days.set(day, { events: [], done: [], early: [] }); return days.get(day); };
  events.forEach((e) => of(e.at).events.push(e));
  commits.forEach((c) => { const day = of(c.at); day.done.push(c.title); if (c.at < start) day.early.push(c.at); });
  return [...days].map(([day, { events: list, done, early }]) => ({
    day,
    minutes: activeMinutes(list.filter((e) => e.person).map((e) => e.at), { gap: PERSON_GAP, alone: ALONE }) + activeMinutes(early, { gap: COMMIT_GAP, alone: COMMIT_ALONE }),
    ...(early.length > 0 && { estimated: true }),
    agentMinutes: activeMinutes(list.map((e) => e.at), { gap: AGENT_GAP }),
    sessions: new Set(list.map((e) => e.session)).size,
    crew: crewOf(list),
    models: byModel(list.filter((e) => e.usage).map((e) => ({ ...e.usage, model: modelId(e.usage.model), replies: 1, cost: replyCost(e.usage) }))),
    tokens: {
      input: sum(list, (e) => e.usage?.input), output: sum(list, (e) => e.usage?.output),
      cache: sum(list, (e) => e.usage && e.usage.read + e.usage.write5 + e.usage.write1h),
    },
    done: [...new Set(done)].map((title) => title.slice(0, 160)).slice(0, DONE_MAX),
  })).sort((a, b) => a.day.localeCompare(b.day));
}

export const allTokens = (day) => (day.tokens?.input || 0) + (day.tokens?.output || 0) + (day.tokens?.cache || 0);

/**
 * Le giornate appena misurate insieme a quelle del file di prima: Claude Code
 * cancella le conversazioni dopo circa un mese, il file no. Dello stesso giorno
 * resta la misura più completa, e una giornata solo stimata non prende mai il
 * posto di una misurata.
 */
export function mergeDays(before, fresh) {
  const days = new Map(before.map((d) => [d.day, d]));
  for (const d of fresh) {
    const old = days.get(d.day);
    if (!old || (allTokens(d) >= allTokens(old) && (old.estimated || !d.estimated || allTokens(d) > 0))) days.set(d.day, d);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

const count = (n) => Number.isInteger(n) && n >= 0;
const amount = (n) => Number.isFinite(n) && n >= 0;
const crewOk = (crew) => crew === undefined || (Array.isArray(crew) && crew.every((a) => typeof a.helper === "boolean" && count(a.minutes) && a.minutes <= 1440));
const modelsOk = (models) => models === undefined || (Array.isArray(models) && models.every((m) => typeof m.model === "string" && count(m.replies)
  && TOKEN_KINDS.every((kind) => count(m[kind])) && (m.cost === null || amount(m.cost))));
/** Il testo del file fatto da `npm run ore` → { days, error }. */
export function readWorkFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  const days = data?.type === "ore-di-lavoro" && Array.isArray(data.days) ? data.days : null;
  const ok = days?.length > 0 && days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.day) && count(d.minutes) && d.minutes <= 1440 && count(d.agentMinutes) && count(d.sessions)
    && ["input", "output", "cache"].every((k) => count(d.tokens?.[k])) && Array.isArray(d.done) && d.done.every((x) => typeof x === "string")
    && crewOk(d.crew) && modelsOk(d.models) && (d.estimated === undefined || d.estimated === true));
  return ok ? { days, error: null } : { days: [], error: "Questo file non contiene le ore. Fallo con «npm run ore» e scegli quello." };
}

/** La proposta: le ore stimate, al quarto d'ora più vicino. */
export const proposedMinutes = (day) => Math.round((day.minutes || 0) / BILLING_STEP) * BILLING_STEP;

/** Le giornate del file da scrivere: quelle già confermate non si toccano. */
export const daysToSave = (fileDays, saved) => fileDays.filter((d) => !saved.some((s) => s.day === d.day && s.confirmed));
/** Le confermate prima che si misurassero agenti e modelli: ricevono solo quelli, le ore restano. */
export const daysToComplete = (fileDays, saved) => fileDays.filter((d) => d.models && saved.some((s) => s.day === d.day && s.confirmed && !s.models));

/**
 * Tutto il lavoro di queste giornate. `minutes`: le ore confermate, e la
 * proposta per quelle ancora da confermare. `unpriced`: giornate o modelli
 * senza valore, che nel totale mancano.
 */
export function workTotals(days) {
  const sorted = days.map((d) => d.day).sort();
  const models = byModel(days.flatMap((d) => d.models || []));
  const crewMinutes = (d) => (d.crew ? sum(d.crew, (a) => a.minutes) : d.agentMinutes);
  return {
    from: sorted[0] || null, days: days.length, estimated: days.filter((d) => d.estimated).length, waiting: days.filter((d) => !d.confirmed).length,
    minutes: sum(days, (d) => (d.confirmed ? d.billedMinutes : proposedMinutes(d))),
    agentMinutes: sum(days, (d) => d.agentMinutes), crewMinutes: sum(days, crewMinutes),
    mostAgents: Math.max(0, ...days.map((d) => d.crew?.length || 0)),
    tokens: sum(days, allTokens), written: sum(days, (d) => d.tokens?.output),
    models, cost: sum(models, (m) => m.cost),
    unpriced: days.some((d) => !d.models && allTokens(d) > 0) || models.some((m) => m.cost === null),
  };
}

/** months: ["2026-12", …] dal più recente, con i totali. Le ore da fatturare sono solo quelle confermate. */
export function workByMonth(days) {
  const months = [...new Set(days.map((d) => d.day.slice(0, 7)))].sort().reverse();
  return months.map((month) => {
    const mine = days.filter((d) => d.day.startsWith(month)).sort((a, b) => b.day.localeCompare(a.day));
    const confirmed = mine.filter((d) => d.confirmed);
    return {
      month, days: mine,
      billed: sum(confirmed, (d) => d.billedMinutes), billedCost: workTotals(confirmed).cost,
      waiting: mine.length - confirmed.length,
      totals: workTotals(mine),
    };
  });
}

/** «1,2 milioni», «340 mila». */
export function tokensText(n) {
  const short = (value) => value.toLocaleString("it-IT", { maximumFractionDigits: value < 10 ? 1 : 0 });
  if (n >= 1e9) return `${short(n / 1e9)} miliardi`;
  if (n >= 1e6) return `${short(n / 1e6)} milioni`;
  return n >= 1000 ? `${short(n / 1000)} mila` : String(n);
}

const hours = (minutes) => (minutes / 60).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Il testo da allegare alla fattura: solo giornate confermate. */
export function invoiceText(month, title, billing) {
  const due = estimate({ minutes: month.billed, cost: month.billedCost }, billing);
  const bill = due ? [
    `Lavoro: ${hours(month.billed)} ore × ${euroText(billing.hourlyRate)} = ${euroText(due.work)}`,
    ...(billing.includeAi ? [`Intelligenza artificiale: ${dollarText(month.billedCost)} di listino = ${euroText(due.ai)}`] : []),
    `Da fatturare, IVA esclusa: ${euroText(due.total)}`,
  ] : [];
  const rows = month.days.filter((d) => d.confirmed && d.billedMinutes > 0).reverse();
  return [`Manutenzione ${title}`, "", ...rows.map((d) => `${d.day.split("-").reverse().join("/")} · ${hours(d.billedMinutes)} ore${d.note ? ` · ${d.note}` : d.done?.length ? ` · ${d.done.join("; ")}` : ""}`), "", `Totale: ${hours(month.billed)} ore`, ...bill].join("\n");
}
