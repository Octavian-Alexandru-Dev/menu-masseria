// Turni e ore del personale. Puro: conti, grafici e testi; letture e scritture
// in src/shiftsData.js. Gli istanti sono Date (o Timestamp di Firestore).
//
//   shifts/{id}       ore fatte: { uid, name, day, month, start, end, breakMinutes, source: "clock" | "wifi" (entrata segnata da sola, core/arrival.js) | "phone" (ora proposta dal telefono, confermata dalla persona) | "manual", note }
//   shiftClocks/{uid} chi è al lavoro adesso: { uid, name, start, shift: id che avrà in shifts, source?: "wifi" | "phone" }
//   rota/{id}         turni previsti: { uid, day, from: "18:00", to: "23:30" }
//   staffPay/{uid}    { hourlyCents }
import { dayKeyOf, shiftDay } from "./service.js";

export const toDate = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : v ? new Date(v) : null);
const MINUTE = 60_000;
export const WEEKDAYS = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
export const LATE_AFTER = 5; // minuti: sotto, è puntuale
const FORGOTTEN_HOURS = 14; // al lavoro da più di così: si è scordato di uscire

/** Minuti lavorati, senza la pausa. now: per un turno ancora aperto. */
export function workedMinutes(shift, now = null) {
  const [start, end] = [toDate(shift.start), toDate(shift.end) || now];
  if (!start || !end) return 0;
  return Math.max(0, Math.round((end - start) / MINUTE) - (shift.breakMinutes || 0));
}
export const hoursText = (minutes) => { const m = Math.round(minutes); return m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
export const costCents = (minutes, hourlyCents) => Math.round((minutes * (hourlyCents || 0)) / 60);
export const forgotten = (clock, now) => now - toDate(clock.start) > FORGOTTEN_HOURS * 60 * MINUTE;
export const initials = (name) => (name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
export const timeText = (d) => { const x = toDate(d); return x ? `${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}` : "—"; };

/** "18:30" di quel giorno; se `after` è più tardi, è già il giorno dopo (si finisce dopo mezzanotte). */
export function atTime(day, time, after = null) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time || "");
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  const d = new Date(`${day}T12:00:00`);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (after && d <= after) d.setDate(d.getDate() + 1);
  return d;
}
/** Un turno previsto come istanti: { uid, start, end } */
export function plannedSpan(r) {
  const start = atTime(r.day, r.from);
  return { ...r, start, end: start && atTime(r.day, r.to, start) };
}

/** Un turno scritto o corretto a mano → { error } o { shift } */
export function buildShift({ uid, name, day, from, to, breakMinutes = 0, note = "" }) {
  const start = atTime(day, from);
  const end = start && atTime(day, to, start);
  if (!uid) return { error: "Scegli la persona." };
  if (!start || !end) return { error: "Scrivi l'ora di entrata e di uscita." };
  const pause = Math.round(Number(breakMinutes) || 0);
  const shift = { uid, name, day, month: day.slice(0, 7), start, end, breakMinutes: pause, note: note.trim(), source: "manual" };
  if (pause < 0 || workedMinutes(shift) <= 0) return { error: "La pausa è più lunga del turno." };
  return { error: null, shift };
}

/** I sette giorni della settimana di `day`, da lunedì. */
export function weekOf(day) {
  const monday = shiftDay(day, -((new Date(`${day}T12:00:00`).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
}
export function daysBetween(from, to) {
  const out = [];
  for (let d = from; d <= to && out.length < 400; d = shiftDay(d, 1)) out.push(d);
  return out;
}

/** La giornata come una striscia: da che ora a che ora, e dove cadono i turni (in percentuale). */
export function dayScale(spans, now = null) {
  const times = spans.flatMap((s) => [toDate(s.start), toDate(s.end) || now]).concat(now || []).filter(Boolean).map(Number);
  if (times.length === 0) return null;
  const floor = new Date(Math.min(...times)); floor.setMinutes(0, 0, 0);
  const ceil = new Date(Math.max(...times)); if (ceil.getMinutes() + ceil.getSeconds() > 0) ceil.setHours(ceil.getHours() + 1, 0, 0, 0);
  const [from, to] = [Number(floor), Math.max(Number(ceil), Number(floor) + 6 * 60 * MINUTE)];
  const pct = (d) => (Math.min(to, Math.max(from, Number(toDate(d)))) - from) / (to - from) * 100;
  const step = Math.max(1, Math.ceil((to - from) / (60 * MINUTE) / 6));
  const ticks = [];
  for (let x = from; x <= to; x += step * 60 * MINUTE) ticks.push({ at: pct(new Date(x)), label: String(new Date(x).getHours()) });
  return { from: new Date(from), to: new Date(to), pct, ticks };
}

/** Il primo ingresso del giorno rispetto al turno previsto: minuti di ritardo (negativi: in anticipo), o null. */
export function lateness(planned, shifts) {
  const p = plannedSpan(planned);
  if (!p.start) return null;
  const near = shifts.filter((s) => s.uid === planned.uid).map((s) => (toDate(s.start) - p.start) / MINUTE).filter((m) => Math.abs(m) <= 180).sort((a, b) => Math.abs(a) - Math.abs(b));
  return near.length > 0 ? Math.round(near[0]) : null;
}

const hourSlots = (shift) => {
  const [start, end] = [toDate(shift.start), toDate(shift.end)];
  const out = [];
  const x = new Date(start); x.setMinutes(0, 0, 0);
  for (; x < end && out.length < 48; x.setHours(x.getHours() + 1)) {
    const overlap = Math.min(end, Number(x) + 60 * MINUTE) - Math.max(start, x);
    out.push({ weekday: (new Date(`${shift.day}T12:00:00`).getDay() + 6) % 7, hour: x.getHours(), share: overlap / (60 * MINUTE) });
  }
  return out;
};

/**
 * Tutto quello che si vede in «Ore e costi».
 * shifts: ore fatte nel periodo · rota: turni previsti · pay: { uid: hourlyCents } ·
 * revenue: { giorno: centesimi } · days: i giorni del periodo
 */
export function hoursReport({ shifts, rota = [], pay = {}, revenue = {}, days }) {
  const people = new Map();
  const perDay = new Map(days.map((day) => [day, { day, minutes: 0, costCents: 0, revenueCents: revenue[day] || 0, people: new Set() }]));
  const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
  const person = (uid, name) => {
    if (!people.has(uid)) people.set(uid, { uid, name, minutes: 0, costCents: 0, shifts: 0, planned: 0, late: 0, checked: 0, days: new Map() });
    return people.get(uid);
  };
  for (const s of shifts) {
    const minutes = workedMinutes(s);
    const cost = costCents(minutes, pay[s.uid]);
    const p = person(s.uid, s.name);
    p.minutes += minutes; p.costCents += cost; p.shifts += 1;
    p.days.set(s.day, (p.days.get(s.day) || 0) + minutes);
    const d = perDay.get(s.day);
    if (d) { d.minutes += minutes; d.costCents += cost; d.people.add(s.uid); }
    for (const slot of hourSlots(s)) heat[slot.weekday][slot.hour] += slot.share;
  }
  for (const r of rota) {
    const p = person(r.uid, r.name || "");
    const span = plannedSpan(r);
    if (span.start && span.end) p.planned += Math.round((span.end - span.start) / MINUTE);
    const late = lateness(r, shifts.filter((s) => s.day === r.day));
    if (late !== null) { p.checked += 1; if (late > LATE_AFTER) p.late += 1; }
  }
  const weekdays = Array(7).fill(0);
  for (const day of days) weekdays[(new Date(`${day}T12:00:00`).getDay() + 6) % 7] += 1;
  const list = [...people.values()].map((p) => ({ ...p, days: days.map((day) => p.days.get(day) || 0) })).sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
  const total = (field) => list.reduce((s, p) => s + p[field], 0);
  const [minutes, cost, income] = [total("minutes"), total("costCents"), days.reduce((s, d) => s + (revenue[d] || 0), 0)];
  return {
    people: list, minutes, costCents: cost, revenueCents: income,
    planned: total("planned"), checked: total("checked"), late: total("late"),
    unpaid: list.filter((p) => p.minutes > 0 && !pay[p.uid]).map((p) => p.name),
    costShare: income > 0 ? cost / income : null, // quanta parte dell'incasso va in personale
    revenuePerHour: minutes > 0 ? Math.round(income / (minutes / 60)) : null,
    byDay: [...perDay.values()].map((d) => ({ ...d, people: d.people.size })),
    heat: heat.map((row, i) => row.map((x) => (weekdays[i] > 0 ? x / weekdays[i] : 0))), // persone in media, per giorno e ora
  };
}

/** Le ore da mandare a chi fa le buste paga (separatore «;»: si apre in Excel in italiano). */
export function hoursCsv(shifts) {
  const cell = (v) => { const s = String(v); const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; return /[;"\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  const rows = [...shifts].sort((a, b) => a.name.localeCompare(b.name) || toDate(a.start) - toDate(b.start))
    .map((s) => [s.name, s.day.split("-").reverse().join("/"), timeText(s.start), timeText(s.end), s.breakMinutes || 0, (workedMinutes(s) / 60).toFixed(2).replace(".", ","), s.note || ""]);
  return [["Nome", "Giorno", "Entrata", "Uscita", "Pausa (minuti)", "Ore", "Note"], ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
}

/** Il giorno di lavoro di un istante: dopo mezzanotte è ancora il turno di ieri. */
export const workDay = (date) => dayKeyOf(new Date(Number(date) - 5 * 60 * MINUTE));

/** { giorno di lavoro: centesimi } dai conti chiusi; total: quanto vale un conto. */
export function revenueByDay(orders, total) {
  const out = {};
  for (const o of orders) {
    const at = toDate(o.openedAt) || toDate(o.closedAt);
    if (at) out[workDay(at)] = (out[workDay(at)] || 0) + total(o);
  }
  return out;
}

/** I periodi di «Ore e costi». Uno nuovo è una voce qui. */
export const PERIODS = [
  { key: "week", label: "Settimana", days: (today) => { const w = weekOf(today); return [w[0], w[6]]; } },
  { key: "month", label: "Mese", days: (today) => [`${today.slice(0, 7)}-01`, monthEnd(today)] },
  { key: "last", label: "Mese scorso", days: (today) => { const d = shiftDay(`${today.slice(0, 7)}-01`, -1); return [`${d.slice(0, 7)}-01`, d]; } },
];
const monthEnd = (day) => { const [y, m] = day.split("-").map(Number); return dayKeyOf(new Date(y, m, 0, 12)); };
/** Il periodo, senza i giorni che devono ancora venire. */
export function periodDays(key, today) {
  const [from, to] = PERIODS.find((p) => p.key === key).days(today);
  return daysBetween(from, to < today ? to : today);
}

/** La giornata, una persona per riga: turno previsto, ore fatte, chi è dentro. */
export function dayRows({ rota, shifts, clocks, now }) {
  const rows = new Map();
  const row = (x) => { if (!rows.has(x.uid)) rows.set(x.uid, { uid: x.uid, name: x.name, planned: [], done: [], clock: null, late: null }); return rows.get(x.uid); };
  rota.forEach((r) => row(r).planned.push(plannedSpan(r)));
  shifts.forEach((s) => row(s).done.push(s));
  clocks.forEach((c) => { row(c).clock = c; });
  for (const r of rows.values()) {
    const all = [...r.done, ...(r.clock ? [r.clock] : [])];
    const first = [...r.planned].sort((a, b) => a.start - b.start)[0];
    r.late = first ? lateness(first, all.map((s) => ({ ...s, uid: r.uid }))) : null;
    r.missing = Boolean(first) && all.length === 0 && now - first.start > LATE_AFTER * MINUTE;
    r.minutes = r.done.reduce((n, s) => n + workedMinutes(s), 0) + (r.clock ? workedMinutes(r.clock, now) : 0);
  }
  const at = (r) => Math.min(...[...r.planned, ...r.done, ...(r.clock ? [r.clock] : [])].map((s) => Number(toDate(s.start))));
  return [...rows.values()].sort((a, b) => Boolean(b.clock) - Boolean(a.clock) || at(a) - at(b) || a.name.localeCompare(b.name));
}
/** Cosa dire di una persona adesso: { tone, text } */
export function rowStatus(r, now) {
  if (r.clock && forgotten(r.clock, now)) return { tone: "danger", text: "Uscita dimenticata?" };
  const late = r.late > LATE_AFTER ? ` · ${r.late} min di ritardo` : "";
  if (r.clock) return { tone: late ? "waiting" : "ok", text: `Al lavoro dalle ${timeText(r.clock.start)}${late}` };
  if (r.done.length > 0) return { tone: late ? "waiting" : "info", text: `Uscita ${timeText(r.done.at(-1).end)}${late}` };
  if (r.missing) return { tone: "danger", text: "In ritardo: non ha timbrato" };
  return { tone: "info", text: `Entra alle ${timeText(r.planned[0]?.start)}` };
}
