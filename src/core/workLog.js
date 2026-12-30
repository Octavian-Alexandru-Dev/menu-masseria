// Le ore di lavoro sull'app, giorno per giorno. Puro. Le misure le prende
// `npm run ore` dalle conversazioni con Claude Code salvate sul computer di chi
// sviluppa (solo orari e conteggi, mai il testo); le ore da fatturare le decide
// e le conferma una persona. Spiegazione: docs/segnalazioni.md.
//
// Due misure diverse, da non confondere:
//  - `minutes`: il tempo della persona, stimato dai suoi messaggi. Due messaggi
//    vicini contano tutto il tempo in mezzo, uno isolato conta ALONE;
//  - `agentMinutes`: il tempo in cui l'assistente ha lavorato, anche da solo.
// Le conversazioni aperte insieme non si sommano: contano una volta.
const MINUTE = 60_000;
export const PERSON_GAP = 30 * MINUTE;
export const AGENT_GAP = 5 * MINUTE;
export const ALONE = 10 * MINUTE;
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

const NO_TOKENS = { input: 0, output: 0, cache: 0 };
/**
 * events: [{ at (ms), session, person (l'ha scritto una persona), tokens? }];
 * commits: [{ at, title }] → [{ day, minutes, agentMinutes, sessions, tokens, done }].
 */
export function workByDay(events, commits = []) {
  const days = new Map();
  const of = (at) => { const day = dayOf(at); if (!days.has(day)) days.set(day, { events: [], done: [] }); return days.get(day); };
  events.forEach((e) => of(e.at).events.push(e));
  commits.forEach((c) => of(c.at).done.push(c.title));
  return [...days].map(([day, { events: list, done }]) => ({
    day,
    minutes: activeMinutes(list.filter((e) => e.person).map((e) => e.at), { gap: PERSON_GAP, alone: ALONE }),
    agentMinutes: activeMinutes(list.map((e) => e.at), { gap: AGENT_GAP }),
    sessions: new Set(list.map((e) => e.session)).size,
    tokens: list.reduce((sum, e) => (e.tokens ? { input: sum.input + e.tokens.input, output: sum.output + e.tokens.output, cache: sum.cache + e.tokens.cache } : sum), NO_TOKENS),
    done: [...new Set(done)].map((title) => title.slice(0, 160)).slice(0, DONE_MAX),
  })).sort((a, b) => a.day.localeCompare(b.day));
}

const count = (n) => Number.isInteger(n) && n >= 0;
/** Il testo del file fatto da `npm run ore` → { days, error }. */
export function readWorkFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  const days = data?.type === "ore-di-lavoro" && Array.isArray(data.days) ? data.days : null;
  const ok = days?.length > 0 && days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.day) && count(d.minutes) && d.minutes <= 1440 && count(d.agentMinutes) && count(d.sessions)
    && ["input", "output", "cache"].every((k) => count(d.tokens?.[k])) && Array.isArray(d.done) && d.done.every((x) => typeof x === "string"));
  return ok ? { days, error: null } : { days: [], error: "Questo file non contiene le ore. Fallo con «npm run ore» e scegli quello." };
}

/** La proposta: le ore stimate, al quarto d'ora più vicino. */
export const proposedMinutes = (day) => Math.round((day.minutes || 0) / BILLING_STEP) * BILLING_STEP;

/** Le giornate del file da scrivere: quelle già confermate non si toccano. */
export const daysToSave = (fileDays, saved) => fileDays.filter((d) => !saved.some((s) => s.day === d.day && s.confirmed));

/** months: ["2026-12", …] dal più recente, con i totali. Le ore da fatturare sono solo quelle confermate. */
export function workByMonth(days) {
  const months = [...new Set(days.map((d) => d.day.slice(0, 7)))].sort().reverse();
  return months.map((month) => {
    const mine = days.filter((d) => d.day.startsWith(month)).sort((a, b) => b.day.localeCompare(a.day));
    const sum = (pick) => mine.reduce((total, d) => total + (pick(d) || 0), 0);
    return {
      month, days: mine,
      billed: sum((d) => (d.confirmed ? d.billedMinutes : 0)),
      waiting: mine.filter((d) => !d.confirmed).length,
      agentMinutes: sum((d) => d.agentMinutes), sessions: sum((d) => d.sessions),
      tokens: sum((d) => d.tokens?.input) + sum((d) => d.tokens?.output) + sum((d) => d.tokens?.cache),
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
export function invoiceText(month, title) {
  const rows = month.days.filter((d) => d.confirmed && d.billedMinutes > 0).reverse();
  return [`Manutenzione ${title}`, "", ...rows.map((d) => `${d.day.split("-").reverse().join("/")} · ${hours(d.billedMinutes)} ore${d.note ? ` · ${d.note}` : d.done?.length ? ` · ${d.done.join("; ")}` : ""}`), "", `Totale: ${hours(month.billed)} ore`].join("\n");
}
