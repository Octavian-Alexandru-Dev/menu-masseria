// Motore puro delle Automazioni eseguite dalla Cassa (zero cloud, zero DOM/Firebase/React).
// Ogni automazione è descritta dai soli dati in `config/automations`:
//   QUANDO (trigger: orario o intervallo + giorni + cooldown)
//   → SE (condizioni combinabili in E / O)
//   → FAI (azioni: nota in sala, stampa avviso/foglio/HACCP, cambio menù).
// Estendibile solo aggiungendo voci a CONDITION_TYPES / ACTION_TYPES.
import { ALL_DAYS, dayKey, daysText, isValidTime, validDays } from "./printTimes.js";
import { REPORTS, isExpectedOrSeated, longDay } from "./dailyReports.js";
import { peopleOf } from "./seating.js";
import { serviceNow, serviceOfTime } from "./service.js";
import { countKinds, seatKinds } from "./seatKinds.js";

export const MAX_AUTOMATIONS = 30;
export const MAX_CONDITIONS = 6;
export const MAX_ACTIONS = 5;

export const TRIGGER_KINDS = [
  { key: "daily_time", label: "A un'ora precisa" },
  { key: "interval", label: "Controllo periodico" },
];

export const INTERVAL_STEPS = [
  { value: 15, label: "Ogni 15 min" },
  { value: 30, label: "Ogni 30 min" },
  { value: 60, label: "Ogni ora" },
];

export const COOLDOWNS = [
  { key: "day", label: "1 volta al giorno" },
  { key: "shift", label: "1 volta per turno" },
  { key: "interval", label: "A ogni controllo" },
];

export const SERVICE_SCOPES = [
  { key: "current", label: "Turno attuale" },
  { key: "lunch", label: "Pranzo" },
  { key: "dinner", label: "Cena" },
  { key: "day", label: "Tutto il giorno" },
];

export const TEMPLATE_VARS = [
  { token: "{coperti}", label: "Coperti" },
  { token: "{prenotazioni}", label: "Prenotazioni" },
  { token: "{tavolataMax}", label: "Tavolata max" },
  { token: "{ospitiSpeciali}", label: "Ospiti speciali" },
  { token: "{tavoliAperti}", label: "Tavoli aperti" },
  { token: "{tavoloPiuLungo}", label: "Tavolo più lungo" },
  { token: "{turno}", label: "Turno" },
  { token: "{haccpMancanti}", label: "HACCP mancanti" },
];

export const CONDITION_TYPES = [
  { key: "covers_at_least", label: "Coperti prenotati ≥", unit: "persone", hasScope: true, defaultThreshold: 40, min: 1, max: 500, needs: ["reservations"] },
  { key: "bookings_at_least", label: "Prenotazioni ≥", unit: "tavoli", hasScope: true, defaultThreshold: 10, min: 1, max: 150, needs: ["reservations"] },
  { key: "large_party", label: "Tavolata grande ≥", unit: "persone", hasScope: true, defaultThreshold: 10, min: 2, max: 150, needs: ["reservations"] },
  { key: "special_guests", label: "Ospiti speciali ≥", unit: "persone", hasScope: true, defaultThreshold: 1, min: 1, max: 100, needs: ["reservations", "menu"] },
  { key: "open_tables_at_least", label: "Tavoli aperti in sala ≥", unit: "tavoli", hasScope: false, defaultThreshold: 8, min: 1, max: 150, needs: ["orders"] },
  { key: "table_open_minutes", label: "Un tavolo aperto da ≥", unit: "minuti", hasScope: false, defaultThreshold: 120, min: 10, max: 480, needs: ["orders"] },
  { key: "haccp_missing", label: "Manca almeno un registro HACCP", unit: "", hasScope: false, defaultThreshold: 1, min: 1, max: 50, needs: ["haccp"] },
];

export const ACTION_TYPES = [
  { key: "staff_note", label: "Scrivi nota per la sala", description: "Compare in cima ai Tavoli per tutti i colleghi" },
  { key: "print_notice", label: "Stampa avviso", description: "Esce un biglietto in grande sulla stampante scelta" },
  { key: "print_report", label: "Stampa un foglio", description: "Prenotazioni, prospetto cucina, sala, pulizie o calendario" },
  { key: "print_haccp", label: "Stampa stato HACCP", description: "Lo scontrino dei registri HACCP con la mucca" },
  { key: "switch_menu", label: "Attiva un altro menù", description: "Cambia il menù visibile ai clienti (richiede cassa admin)" },
];

const COND_MAP = Object.fromEntries(CONDITION_TYPES.map((c) => [c.key, c]));
const ACT_MAP = Object.fromEntries(ACTION_TYPES.map((a) => [a.key, a]));
const VALID_SCOPES = new Set(SERVICE_SCOPES.map((s) => s.key));
const VALID_COOLDOWNS = new Set(COOLDOWNS.map((c) => c.key));
const VALID_REPORTS = new Set(REPORTS.filter((r) => r.key !== "tasks").map((r) => r.key));

const clean = (s, max = 300) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const clamp = (n, min, max, fallback) => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
};
const minutesOf = (hhmm) => {
  if (!isValidTime(hhmm)) return 0;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export function normalizeCondition(raw) {
  const spec = COND_MAP[raw?.type];
  if (!spec) return null;
  return {
    type: spec.key,
    threshold: clamp(raw.threshold, spec.min, spec.max, spec.defaultThreshold),
    scope: spec.hasScope && VALID_SCOPES.has(raw.scope) ? raw.scope : "current",
  };
}

export function normalizeAction(raw) {
  const spec = ACT_MAP[raw?.type];
  if (!spec) return null;
  const base = { type: spec.key };
  if (spec.key === "staff_note") {
    return { ...base, text: clean(raw.text, 400), onlyToday: raw.onlyToday !== false };
  }
  if (spec.key === "print_notice") {
    return { ...base, title: clean(raw.title, 40) || "AVVISO", text: clean(raw.text, 400), printerId: clean(raw.printerId, 60) };
  }
  if (spec.key === "print_report") {
    return { ...base, report: VALID_REPORTS.has(raw.report) ? raw.report : "bookings", printerId: clean(raw.printerId, 60) };
  }
  if (spec.key === "print_haccp") {
    return base;
  }
  return { ...base, menuId: clean(raw.menuId, 60) || "main", onlyToday: raw.onlyToday !== false };
}

export function normalizeAutomation(raw) {
  if (!raw || typeof raw !== "object" || !raw.id) return null;
  const tr = raw.trigger && typeof raw.trigger === "object" ? raw.trigger : {};
  const kind = tr.kind === "interval" ? "interval" : "daily_time";
  const days = validDays(Array.isArray(tr.days) ? tr.days : ALL_DAYS);
  const everyMinutes = [15, 30, 60].includes(Number(tr.everyMinutes)) ? Number(tr.everyMinutes) : 30;
  const cooldown = VALID_COOLDOWNS.has(tr.cooldown) ? tr.cooldown : (kind === "interval" ? "interval" : "day");
  const conditions = (Array.isArray(raw.conditions) ? raw.conditions : [])
    .map(normalizeCondition).filter(Boolean).slice(0, MAX_CONDITIONS);
  const actions = (Array.isArray(raw.actions) ? raw.actions : [])
    .map(normalizeAction).filter(Boolean).slice(0, MAX_ACTIONS);
  return {
    id: clean(raw.id, 60),
    name: clean(raw.name, 80) || "Automazione",
    description: clean(raw.description, 180),
    category: ["sala", "cucina", "haccp", "menu"].includes(raw.category) ? raw.category : "sala",
    enabled: raw.enabled === true,
    trigger: {
      kind,
      days,
      time: isValidTime(tr.time) ? tr.time : "10:30",
      from: isValidTime(tr.from) ? tr.from : "12:00",
      to: isValidTime(tr.to) ? tr.to : "15:00",
      everyMinutes,
      cooldown,
    },
    match: raw.match === "any" ? "any" : "all",
    conditions,
    actions,
    since: Number(raw.since) || 0,
  };
}

export function normalizeAutomations(data) {
  const list = Array.isArray(data?.automations) ? data.automations : [];
  return list.map(normalizeAutomation).filter(Boolean).slice(0, MAX_AUTOMATIONS);
}

export function newAutomation(id) {
  return normalizeAutomation({
    id,
    name: "Nuova automazione",
    description: "",
    category: "sala",
    enabled: true,
    trigger: { kind: "daily_time", days: ALL_DAYS, time: "10:30", from: "12:00", to: "15:00", everyMinutes: 30, cooldown: "day" },
    match: "all",
    conditions: [{ type: "covers_at_least", threshold: 40, scope: "current" }],
    actions: [{ type: "staff_note", text: "Attenzione: oggi ci sono {coperti} coperti prenotati ({turno}).", onlyToday: true }],
    since: 0,
  });
}

const sameTrigger = (a, b) => a && b && a.enabled === b.enabled
  && a.trigger?.kind === b.trigger?.kind
  && a.trigger?.time === b.trigger?.time
  && a.trigger?.from === b.trigger?.from
  && a.trigger?.to === b.trigger?.to
  && a.trigger?.everyMinutes === b.trigger?.everyMinutes
  && [...(a.trigger?.days || [])].sort().join() === [...(b.trigger?.days || [])].sort().join();

/** Valida il modulo dell'editor prima del salvataggio → { error, value }. */
export function parseAutomation(form, saved = null, now = Date.now()) {
  const value = normalizeAutomation(form);
  const fail = (error) => ({ error, value: null });
  if (!value || !clean(form?.name, 80)) return fail("Scrivi un nome per l'automazione.");
  if (value.trigger.days.length === 0) return fail("Scegli almeno un giorno.");
  if (value.trigger.kind === "daily_time" && !isValidTime(form?.trigger?.time)) return fail("Ora non valida.");
  if (value.trigger.kind === "interval") {
    if (!isValidTime(form?.trigger?.from) || !isValidTime(form?.trigger?.to)) return fail("Indica un orario di inizio e fine valido.");
    if (minutesOf(value.trigger.to) <= minutesOf(value.trigger.from)) return fail("L'ora di fine deve essere dopo l'inizio.");
  }
  if (value.actions.length === 0) return fail("Aggiungi almeno un'azione da eseguire.");
  for (const act of value.actions) {
    if ((act.type === "staff_note" || act.type === "print_notice") && !act.text) {
      return fail("Scrivi il testo dell'avviso o della nota da creare.");
    }
  }
  return {
    error: null,
    value: { ...value, name: clean(form.name, 80), since: sameTrigger(saved, value) ? saved.since : now },
  };
}

export const withAutomation = (list, item) => (list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]);
export const withoutAutomation = (list, id) => list.filter((x) => x.id !== id);

/** Quali sorgenti dati servono per valutare questa lista di automazioni. */
export function automationNeeds(automations) {
  const needs = new Set();
  for (const a of automations) {
    for (const c of a.conditions) for (const n of COND_MAP[c.type]?.needs || []) needs.add(n);
    for (const act of a.actions) {
      if (act.type === "staff_note" || act.type === "print_notice") {
        if (/\{coperti\}|\{prenotazioni\}|\{tavolataMax\}|\{ospitiSpeciali\}/.test(act.text || "")) needs.add("reservations");
        if (/\{ospitiSpeciali\}/.test(act.text || "")) needs.add("menu");
        if (/\{tavoliAperti\}|\{tavoloPiuLungo\}/.test(act.text || "")) needs.add("orders");
        if (/\{haccpMancanti\}/.test(act.text || "")) needs.add("haccp");
      }
    }
  }
  return [...needs];
}

/** È arrivato il momento di controllare questa automazione? */
export function automationDue(automation, now = new Date()) {
  if (!automation?.enabled) return false;
  const { kind, days, time, from, to } = automation.trigger;
  if (!days.includes(now.getDay())) return false;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (kind === "daily_time") {
    const target = new Date(now);
    const [h, m] = time.split(":").map(Number);
    target.setHours(h, m, 0, 0);
    return now >= target && target.getTime() >= (automation.since || 0);
  }
  const startMin = minutesOf(from);
  const endMin = minutesOf(to);
  return nowMin >= startMin && nowMin <= endMin;
}

/** Chiave univoca dello slot di esecuzione (per non eseguirla due volte nello stesso slot). */
export function automationSlotKey(automation, now = new Date()) {
  const day = dayKey(now);
  const cd = automation.trigger.cooldown;
  if (cd === "day") return day;
  if (cd === "shift") return `${day}_${serviceNow(now).service}`;
  const step = automation.trigger.everyMinutes || 30;
  const bucket = Math.floor((now.getHours() * 60 + now.getMinutes()) / step) * step;
  const hh = String(Math.floor(bucket / 60)).padStart(2, "0");
  const mm = String(bucket % 60).padStart(2, "0");
  return `${day}_${hh}:${mm}`;
}

function createdMsOf(order) {
  if (typeof order?.openedAt?.toMillis === "function") return order.openedAt.toMillis();
  if (order?.openedAt instanceof Date) return order.openedAt.getTime();
  if (typeof order?.openedAt === "number") return order.openedAt;
  return null;
}

function scopedReservations(reservations, scope, now) {
  const today = dayKey(now);
  const activeService = serviceNow(now).service;
  const target = scope === "current" ? activeService : scope;
  return (reservations || []).filter((r) => {
    if (r?.date !== today || !isExpectedOrSeated(r)) return false;
    if (target === "day") return true;
    const srv = serviceOfTime(r.time);
    return srv ? srv === target : true;
  });
}

function computeMetrics(snapshot, scope, now) {
  const bookings = scopedReservations(snapshot?.reservations, scope, now);
  const covers = bookings.reduce((s, r) => s + peopleOf(r.covers), 0);
  const maxParty = bookings.reduce((m, r) => Math.max(m, peopleOf(r.covers)), 0);
  const kinds = seatKinds(snapshot?.menu);
  const specialGuests = bookings.reduce((sum, r) => {
    const counts = countKinds(kinds, r.guestMarks || []);
    return sum + counts.reduce((s, entry) => s + entry.count, 0);
  }, 0);
  const openOrders = (snapshot?.orders || []).filter((o) => (o.status || "open") === "open");
  let longestTable = null;
  for (const o of openOrders) {
    const ms = createdMsOf(o);
    if (ms == null) continue;
    const mins = Math.max(0, Math.floor((now.getTime() - ms) / 60_000));
    if (!longestTable || mins > longestTable.minutes) {
      longestTable = { label: o.tableNumber != null ? `Tavolo ${o.tableNumber}` : (o.tableName || "Tavolo"), minutes: mins };
    }
  }
  const haccpMissing = Number(snapshot?.haccpMissingCount) || 0;
  const shiftLabel = serviceNow(now).service === "lunch" ? "Pranzo" : "Cena";
  return {
    covers, bookingsCount: bookings.length, maxParty, specialGuests,
    openTables: openOrders.length, longestTable, haccpMissing, shiftLabel,
  };
}

export function renderAutomationText(template, metrics, now = new Date()) {
  const vars = {
    "{coperti}": String(metrics.covers),
    "{prenotazioni}": String(metrics.bookingsCount),
    "{tavolataMax}": String(metrics.maxParty),
    "{ospitiSpeciali}": String(metrics.specialGuests),
    "{tavoliAperti}": String(metrics.openTables),
    "{tavoloPiuLungo}": metrics.longestTable ? `${metrics.longestTable.label} (${metrics.longestTable.minutes} min)` : "nessuno",
    "{turno}": metrics.shiftLabel,
    "{giorno}": longDay(now),
    "{haccpMancanti}": String(metrics.haccpMissing),
  };
  let out = String(template || "");
  for (const [k, v] of Object.entries(vars)) out = out.split(k).join(v);
  return out;
}

/**
 * Valuta tutte le condizioni su `snapshot` e prepara le azioni pronte da eseguire
 * (con testi già risolti). Usata sia dalla Cassa sia dal pulsante «Prova ora».
 */
export function evaluateAutomation(automation, snapshot = {}, now = new Date()) {
  const baseMetrics = computeMetrics(snapshot, "current", now);
  const results = (automation.conditions || []).map((c) => {
    const spec = COND_MAP[c.type];
    const m = c.scope && c.scope !== "current" ? computeMetrics(snapshot, c.scope, now) : baseMetrics;
    let actual = 0;
    let detail = "";
    switch (c.type) {
      case "covers_at_least": actual = m.covers; detail = `${actual} coperti`; break;
      case "bookings_at_least": actual = m.bookingsCount; detail = `${actual} prenotazioni`; break;
      case "large_party": actual = m.maxParty; detail = actual ? `max ${actual} pers.` : "nessuna tavolata"; break;
      case "special_guests": actual = m.specialGuests; detail = `${actual} ospiti speciali`; break;
      case "open_tables_at_least": actual = m.openTables; detail = `${actual} tavoli aperti`; break;
      case "table_open_minutes": actual = m.longestTable?.minutes || 0; detail = m.longestTable ? `${m.longestTable.label} (${actual} min)` : "nessun tavolo aperto"; break;
      case "haccp_missing": actual = m.haccpMissing; detail = actual > 0 ? `${actual} da compilare` : "tutto compilato"; break;
      default: break;
    }
    const passed = actual >= c.threshold;
    return { condition: c, label: spec?.label || c.type, threshold: c.threshold, actual, detail, passed };
  });

  const matched = results.length === 0
    ? true
    : automation.match === "any" ? results.some((r) => r.passed) : results.every((r) => r.passed);

  const renderedActions = (automation.actions || []).map((act) => {
    if (act.type === "staff_note") return { ...act, renderedText: renderAutomationText(act.text, baseMetrics, now) };
    if (act.type === "print_notice") {
      return {
        ...act,
        renderedTitle: renderAutomationText(act.title || "AVVISO", baseMetrics, now),
        renderedText: renderAutomationText(act.text, baseMetrics, now),
      };
    }
    return act;
  });

  return { matched, metrics: baseMetrics, results, renderedActions };
}

/** Riepilogo leggibile in italiano: "10:30, ogni giorno · Se coperti ≥ 40 → Nota sala, Stampa foglio". */
export function describeAutomation(a) {
  const when = a.trigger.kind === "daily_time"
    ? `${a.trigger.time}, ${daysText(a.trigger.days)}`
    : `${a.trigger.from}–${a.trigger.to} (ogni ${a.trigger.everyMinutes} min), ${daysText(a.trigger.days)}`;
  const cond = a.conditions.length === 0
    ? "sempre"
    : a.conditions.map((c) => {
      const s = COND_MAP[c.type];
      return s?.unit ? `${s.label} ${c.threshold}` : s?.label || c.type;
    }).join(a.match === "any" ? " o " : " e ");
  const acts = a.actions.map((act) => ACT_MAP[act.type]?.label || act.type).join(" + ");
  return `${when} · Se ${cond} → ${acts}`;
}

/** Biglietto termico pronto per buildListTicket (escpos.js) da un'azione `print_notice`. */
export function buildNoticeTicketPayload({ title, text }, now = new Date()) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return {
    title: String(title || "AVVISO").toUpperCase(),
    subtitle: longDay(now),
    total: "",
    groups: lines.length > 0 ? [{ name: "", rows: lines.map((l) => ({ text: l })) }] : [],
    empty: "",
    printedLabel: `Automazione cassa · ${now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`,
  };
}
