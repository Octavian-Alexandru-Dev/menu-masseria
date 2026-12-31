// COPIA di haccp/src/core/statusReport.js: non si modifica qui (masseria/coordinamento/copie.mjs).
// Stato dei registri HACCP: cosa è stato compilato ieri, cosa manca negli
// ultimi 7 e 30 giorni, quali registri sono fermi da più di una settimana.
// Alimenta il resoconto in Home (Dashboard.jsx) e lo scontrino stampato
// dalla cassa del menù (anteprima in features/receipt/ReceiptPreview.jsx).
//
// Funzioni pure, senza Firestore né React (le usa anche la cassa: si
// copiano nel repo del menù). Il calcolo riusa buildSchedule (schedule.js)
// giorno per giorno: "compilato" vuol dire la stessa cosa che nel
// calendario della Home.
//
// Solo dati oggettivi e linguaggio neutro: "da fare", "fatto", la data
// dell'ultima voce. Mai "ritardo".
//
// Scelte:
// - periodo = gli ultimi 30 giorni interi, oggi escluso (non è finito);
// - i giorni senza nessuna registrazione (locale chiuso, app non ancora in
//   uso) sono contati a parte e non finiscono in "cosa manca";
// - un controllo settimanale si valuta a fine settimana (domenica), uno
//   mensile a fine mese, solo se quella fine cade nel periodo;
// - un registro è "fermo" se un suo controllo giornaliero non ha voci da
//   più di 7 giorni.

import { buildSchedule, startOfWeek, startOfMonth, MOMENT_TO_SLOT } from "./schedule.js";
import { REPORT_HOURS } from "./temperatureGrid.js";

export const REPORT_DAYS = 30;
export const RECENT_DAYS = 7;
export const STALL_DAYS = 7;
export const RECEIPT_COLUMNS = 42; // Font A su carta da 80 mm (stampante della cassa)

const at = (r) => r.recordedAt || r.createdAt;
const toDate = (v) => (v && typeof v.toDate === "function" ? v.toDate() : v ? new Date(v) : null);
const timeOf = (r) => toDate(at(r));

function dayStart(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

const pad = (n) => String(n).padStart(2, "0");
export const ddmm = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;

// Da quando vanno lette le registrazioni per calcolare il resoconto: inizio
// del periodo, anticipato all'inizio della settimana e del mese in cui cade
// (i controlli settimanali e mensili si contano dal loro inizio).
export function reportWindowStart(now = new Date(), days = REPORT_DAYS) {
  const first = addDays(dayStart(now), -days);
  const w = startOfWeek(first);
  const m = startOfMonth(first);
  return w < m ? w : m;
}

const REGISTER_LABELS = { temperature: "Temperature", pulizie: "Pulizie" };

function registerLabel(register, customLabels) {
  return REGISTER_LABELS[register] || customLabels[register] || register;
}

// Nome breve di una voce del calendario: "Temperature ore 21" per le fasce
// delle temperature, altrimenti il titolo del controllo.
function itemLabel(item) {
  if (item.register === "temperature") {
    const slot = item.moment ? MOMENT_TO_SLOT[item.moment] : null;
    const hour = slot ? Number(slot.slice(4)) : null;
    return REPORT_HOURS.includes(hour) ? `Temperature ore ${hour}` : "Temperature";
  }
  return item.title;
}

/**
 * @param {object} input
 *   controls, equipment: come per buildSchedule (controlli già filtrati per
 *   moduli attivi); tempLogs, cleaningLogs, entries: registrazioni da
 *   reportWindowStart(now) in poi; openNc: non conformità aperte;
 *   customLabels: nomi dei registri.
 */
export function buildStatusReport({
  controls, equipment, tempLogs = [], cleaningLogs = [], entries = [], openNc = [],
  now = new Date(), customLabels = {}, days = REPORT_DAYS,
}) {
  const today = dayStart(now);
  const lists = [tempLogs, cleaningLogs, entries];
  const freqType = (c) => (c.frequency || { type: "giornaliera" }).type;
  const dailyControls = controls.filter((c) => freqType(c) === "giornaliera");
  const weeklyControls = controls.filter((c) => freqType(c) === "settimanale");
  const monthlyControls = controls.filter((c) => ["mensile", "annuale"].includes(freqType(c)));

  // Registrazioni divise per giorno (una passata sola): i controlli
  // giornalieri guardano solo il loro giorno, quelli settimanali e mensili
  // si calcolano solo a fine settimana o a fine mese. Così il resoconto
  // resta leggero anche con centinaia di letture al mese.
  const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const buckets = new Map();
  lists.forEach((list, k) => list.forEach((r) => {
    const t = timeOf(r);
    if (!t) return;
    const key = dayKey(t);
    if (!buckets.has(key)) buckets.set(key, [[], [], []]);
    buckets.get(key)[k].push(r);
  }));
  const bucketOf = (d) => buckets.get(dayKey(d)) || [[], [], []];
  const span = (from, to) => {
    const keep = (r) => { const t = timeOf(r); return t && t >= from && t <= to; };
    return { tempLogs: tempLogs.filter(keep), cleaningLogs: cleaningLogs.filter(keep), entries: entries.filter(keep) };
  };
  const items = (schedule, ids) => schedule.sections.filter((s) => ids.includes(s.id)).flatMap((s) => s.items);
  const DAILY_SECTIONS = ["apertura", "servizio", "pomeriggio", "chiusura", "giornata"];

  // 1. Giorno per giorno, dal più vecchio a ieri.
  const dayResults = [];
  const missing = new Map();
  const addMissing = (item, kind, date) => {
    const key = `${item.key}:${kind}`;
    if (!missing.has(key)) {
      missing.set(key, {
        key, label: itemLabel(item), register: item.register, controlId: item.controlId, moment: item.moment || null,
        cleaningTaskId: item.cleaningTaskId, kind, dates: [],
      });
    }
    missing.get(key).dates.push(date);
  };

  for (let i = days; i >= 1; i--) {
    const from = addDays(today, -i);
    const to = new Date(addDays(from, 1).getTime() - 1);
    const [dayTemps, dayCleaning, dayEntries] = bucketOf(from);
    const anyRecord = dayTemps.length + dayCleaning.length + dayEntries.length > 0;
    const daily = items(buildSchedule({
      controls: dailyControls, equipment, tempLogs: dayTemps, cleaningLogs: dayCleaning, entries: dayEntries, now: to, customLabels,
    }), DAILY_SECTIONS);
    const periodic = [];
    if (to.getDay() === 0 && weeklyControls.length) {
      const week = buildSchedule({ controls: weeklyControls, equipment, ...span(startOfWeek(from), to), now: to, customLabels });
      periodic.push(...items(week, ["settimana"]).map((item) => ({ item, kind: "week" })));
    }
    if (addDays(from, 1).getDate() === 1 && monthlyControls.length) {
      const month = buildSchedule({ controls: monthlyControls, equipment, ...span(startOfMonth(from), to), now: to, customLabels });
      periodic.push(...items(month, ["mese"]).map((item) => ({ item, kind: "month" })));
    }

    if (anyRecord) daily.filter((it) => it.status !== "fatto").forEach((it) => addMissing(it, "day", from));
    for (const { item, kind } of periodic) {
      if (item.status !== "fatto") addMissing(item, kind, kind === "week" ? startOfWeek(from) : startOfMonth(from));
    }
    const complete = anyRecord && daily.every((it) => it.status === "fatto") && periodic.every(({ item }) => item.status === "fatto");
    dayResults.push({ date: from, anyRecord, complete, daily });
  }

  const missingList = [...missing.values()].sort((a, b) => b.dates.length - a.dates.length || a.label.localeCompare(b.label));
  const recentFrom = addDays(today, -RECENT_DAYS);
  const missingRecent = missingList
    .map((m) => ({ ...m, dates: m.dates.filter((d) => d >= recentFrom || (m.kind !== "day" && addDays(d, 7) > recentFrom)) }))
    .filter((m) => m.dates.length > 0);

  // 2. Ieri, per registro (fatto/previsto).
  const yesterday = dayResults[dayResults.length - 1];
  const byRegister = new Map();
  for (const it of yesterday?.daily || []) {
    const row = byRegister.get(it.register) || { register: it.register, label: registerLabel(it.register, customLabels), done: 0, total: 0 };
    row.done += Math.min(it.doneCount, it.total);
    row.total += it.total;
    byRegister.set(it.register, row);
  }

  // 3. Registri fermi: controlli giornalieri senza voci da più di STALL_DAYS.
  const stallLimit = addDays(today, -STALL_DAYS);
  const lastByRegister = new Map();
  const touch = (register, r) => {
    const t = timeOf(r);
    if (!t || t > now) return;
    const prev = lastByRegister.get(register);
    if (!prev || t > prev) lastByRegister.set(register, t);
  };
  const dailyRegisters = new Map();
  for (const d of dayResults) for (const it of d.daily) {
    if (!dailyRegisters.has(it.register)) dailyRegisters.set(it.register, new Set());
    if (it.cleaningTaskId) dailyRegisters.get(it.register).add(it.cleaningTaskId);
  }
  tempLogs.forEach((r) => touch("temperature", r));
  cleaningLogs.forEach((r) => { if (dailyRegisters.get("pulizie")?.has(r.taskId)) touch("pulizie", r); });
  entries.forEach((r) => touch(r.registerType, r));
  const stalled = [...dailyRegisters.keys()]
    .map((register) => {
      const last = lastByRegister.get(register) || null;
      return { register, label: registerLabel(register, customLabels), last, days: last ? Math.floor((today - dayStart(last)) / 86400000) : null };
    })
    .filter((s) => !s.last || s.last < stallLimit)
    .sort((a, b) => (a.last || 0) - (b.last || 0));

  // 4. Oggi: cosa resta da fare (calendario di oggi, settimana e mese compresi).
  const todaySchedule = buildSchedule({ controls, equipment, tempLogs, cleaningLogs, entries, now, customLabels });
  const todayPending = todaySchedule.sections.flatMap((s) => s.items).filter((it) => it.status !== "fatto")
    .map((it) => ({ label: itemLabel(it), period: it.period, left: it.total - it.doneCount }));

  const nc = openNc
    .map((e) => ({ id: e.id, date: timeOf(e), area: e.values?.area || "", description: e.values?.description || "" }))
    .sort((a, b) => (a.date || 0) - (b.date || 0));

  const mood = stalled.length > 0 ? "worst" : missingRecent.length > 0 || nc.length > 0 ? "sad" : "happy";

  return {
    mood,
    now,
    period: { from: dayResults[0]?.date || today, to: yesterday?.date || today, days },
    days: dayResults.map(({ date, anyRecord, complete }) => ({ date, anyRecord, complete })),
    completeDays: dayResults.filter((d) => d.complete).length,
    emptyDays: dayResults.filter((d) => !d.anyRecord).map((d) => d.date),
    missing: missingList,
    missingRecent,
    yesterday: [...byRegister.values()],
    stalled,
    todayPending,
    openNc: nc,
  };
}

/* ------------------------------ scontrino ------------------------------ */

const COLS = RECEIPT_COLUMNS;
const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

export function center(s, w = COLS) {
  s = String(s).slice(0, w);
  const l = Math.floor((w - s.length) / 2);
  return " ".repeat(l) + s + " ".repeat(w - s.length - l);
}

export function leftRight(a, b, w = COLS) {
  b = String(b).slice(0, w);
  const room = w - b.length - 1;
  a = String(a);
  if (a.length > room) a = a.slice(0, Math.max(0, room));
  return a + " ".repeat(w - a.length - b.length) + b;
}

export function wrapWords(text, w = COLS, indent = "") {
  const out = [];
  let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : indent + word;
    if (next.length > w && line) { out.push(line); line = indent + word; } else line = next;
  }
  if (line) out.push(line);
  return out.map((l) => l.slice(0, w));
}

const rule = (c = "-") => ({ text: c.repeat(COLS) });
const T = (text, opts = {}) => ({ text, ...opts });
const blank = { text: "" };

function countLabel(m) {
  const n = m.dates.length;
  if (m.kind === "week") return n === 1 ? "1 sett." : `${n} sett.`;
  if (m.kind === "month") return n === 1 ? "1 mese" : `${n} mesi`;
  return n === 1 ? "1 volta" : `${n} volte`;
}

function datesLine(m, max = 5) {
  const shown = m.dates.slice(-max).map((d) => (m.kind === "week" ? `sett. del ${ddmm(d)}` : ddmm(d)));
  const more = m.dates.length > max ? `e altre ${m.dates.length - max}: ` : "";
  return wrapWords(more + shown.join(", "), COLS, "    ");
}

function ncLines(nc) {
  return nc.flatMap((n) => [
    T(leftRight("[ ] Non conformità aperta", n.date ? ddmm(n.date) : "")),
    ...wrapWords([n.area, n.description].filter(Boolean).join(" - "), COLS, "    ").slice(0, 2).map((t) => T(t)),
  ]);
}

/**
 * Righe dello scontrino (42 colonne, solo testo e la mucca). Ogni riga:
 * { text, bold?, inverse?, double? } oppure { cow: mood }. Le righe
 * `double` sono a doppia larghezza: al massimo 21 caratteri.
 */
export function buildStatusReceipt(report, { establishment = "", appUrl = "" } = {}) {
  const { mood, now } = report;
  const lines = [];
  const push = (...l) => lines.push(...l);
  const stamp = `${WEEKDAYS[now.getDay()]} ${ddmm(now)}/${now.getFullYear()} · ${pad(now.getHours())}:${pad(now.getMinutes())}`;

  if (establishment) push(T(center(establishment.toUpperCase()), { bold: true }));
  push(T(center("Stato dei registri HACCP")), T(center(stamp)), { cow: mood });

  const recentVoices = report.missingRecent.length + report.openNc.length;
  if (mood === "happy") {
    push(T("TUTTO COMPILATO", { double: true }), T(center("Ieri: tutte le voci del piano compilate.")), T(center("Non conformità aperte: 0")));
  } else if (mood === "sad") {
    push(
      T(recentVoices === 1 ? "1 VOCE DA FARE" : `${recentVoices} VOCI DA FARE`, { double: true }),
      T(center(`Ultimi ${RECENT_DAYS} giorni: ${report.missingRecent.length} ${report.missingRecent.length === 1 ? "voce" : "voci"} da compilare.`)),
      T(center(`Non conformità aperte: ${report.openNc.length}`)),
    );
  } else {
    const n = report.stalled.length;
    push(T("REGISTRI FERMI", { double: true }), T(center(`${n} ${n === 1 ? "registro" : "registri"} senza voci da più di ${STALL_DAYS} giorni.`)));
  }
  push(blank);

  const yesterdayRows = () => report.yesterday.map((r) => T(leftRight(`${r.done >= r.total ? "[x]" : "[ ]"} ${r.label}`, `${r.done}/${r.total}`)));

  if (mood === "happy") {
    push(rule(), T(leftRight("REGISTRI DI IERI", "FATTO"), { bold: true }), ...yesterdayRows());
    if (report.todayPending.length) {
      push(blank, rule(), T(leftRight("OGGI", "DA FARE"), { bold: true }));
      push(...report.todayPending.map((p) => T(leftRight(p.label, p.period === "giorno" ? String(p.left) : p.period))));
    }
  } else if (mood === "sad") {
    push(rule(), T(leftRight("DA FARE", "DAL"), { bold: true }));
    for (const m of report.missingRecent) {
      push(T(leftRight(`[ ] ${m.label}`, ddmm(m.dates[0]))));
      if (m.dates.length > 1) push(...datesLine(m).map((t) => T(t)));
    }
    push(...ncLines(report.openNc));
    if (report.yesterday.length) push(blank, rule(), T("FATTO IERI", { bold: true }), ...yesterdayRows());
  } else {
    push(T(center(`FERMI DA PIÙ DI ${STALL_DAYS} GIORNI`), { inverse: true }), blank, T(leftRight("REGISTRO", "ULTIMA"), { bold: true }));
    push(...report.stalled.map((s) => T(leftRight(`[ ] ${s.label}`, s.last ? `${ddmm(s.last)} (${s.days} gg)` : "nessuna"))));
    if (report.openNc.length) push(blank, rule(), T(leftRight("ANCHE DA FARE", "DAL"), { bold: true }), ...ncLines(report.openNc));
  }

  // Ultimi 30 giorni.
  const { from, to, days } = report.period;
  push(blank, rule(), T(leftRight(`ULTIMI ${days} GIORNI`, `${ddmm(from)}-${ddmm(to)}`), { bold: true }));
  if (report.missing.length === 0 && report.emptyDays.length === 0) {
    push(T(center(`TUTTO COMPILATO: ${days} GIORNI SU ${days}`), { inverse: true }), T(center("Voci mancanti: 0")));
  } else {
    push(T(leftRight("Giorni con tutto compilato", `${report.completeDays} su ${days}`)));
    if (report.missing.length) {
      push(T("Cosa manca:", { bold: true }));
      const shown = report.missing.slice(0, 8);
      for (const m of shown) push(T(leftRight(`[ ] ${m.label}`, countLabel(m))), ...datesLine(m).map((t) => T(t)));
      if (report.missing.length > shown.length) push(T(`    e altre ${report.missing.length - shown.length} voci`));
    } else {
      push(T("Voci mancanti: 0"));
    }
    if (report.emptyDays.length) {
      push(T(leftRight("Giorni senza nessuna voce", String(report.emptyDays.length))));
      push(...datesLine({ kind: "day", dates: report.emptyDays }, 6).map((t) => T(t)));
    }
  }

  push(blank, rule(), T(center("Apri l'app HACCP dal telefono:")));
  if (appUrl) push(T(center(appUrl), { bold: true }));
  push(T(center("DOCUMENTO INTERNO")));
  return lines;
}

/* ------------------------- riepilogo di un periodo ------------------------- */

const DAY_MS = 86400000;

/**
 * Riepilogo dei controlli per il PDF del report: stesso calcolo del
 * resoconto della Home, ma su un periodo scelto (dal … al …, date locali).
 * Se il periodo arriva a oggi, oggi non è finito: si valuta fino a ieri e
 * quello che oggi resta da fare si elenca a parte (`todayPending`).
 * Ritorna null se il periodo è tutto nel futuro.
 *
 * @param {object} input  from, to (Date, inizio giorno); now; e i dati di
 *   buildStatusReport (registrazioni da periodWindowStart(from) a `to`).
 */
export function buildPeriodReport({ from, to, now = new Date(), ...data }) {
  const today = dayStart(now);
  const start = dayStart(from);
  const lastDay = dayStart(to);
  if (start > today) return null;
  const includesToday = lastDay >= today;
  const end = includesToday ? today : addDays(lastDay, 1); // primo giorno escluso
  const days = Math.round((end - start) / DAY_MS);
  const report = days > 0
    ? buildStatusReport({ ...data, now: includesToday ? now : end, days })
    : buildStatusReport({ ...data, now, days: 0 });
  return { ...report, includesToday, todayPending: includesToday ? report.todayPending : [] };
}

// Da quando leggere le registrazioni per buildPeriodReport: inizio del
// periodo, anticipato all'inizio della sua settimana e del suo mese.
export function periodWindowStart(from) {
  const first = dayStart(from);
  const w = startOfWeek(first);
  const m = startOfMonth(first);
  return w < m ? w : m;
}
