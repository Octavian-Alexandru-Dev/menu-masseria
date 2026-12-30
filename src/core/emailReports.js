// I report che ognuno può ricevere per email, leggere nell'app o condividere
// (Profilo › Il mio account). Puro: i dati li legge bot/reports.js con i
// permessi di chi riceve. Un report nuovo è una voce di EMAIL_REPORTS, più la
// sua lettura in bot/reports.js. Mai nomi, telefoni o note dei clienti: un
// messaggio si inoltra facilmente.
import { serviceOfTime, SERVICES, shiftDay } from "./service.js";
import { isExpectedOrSeated } from "./dailyReports.js";
import { formatCentsAsPrice } from "./money.js";
import { aggregateOrders, analyzeSales, compareAggregates } from "./salesStats.js";
import { peopleOf } from "./seating.js";

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const EMAIL_REPORTS = {
  mattino: { label: "La giornata di oggi", when: "Ogni mattina: quante persone vengono e cosa resta da guardare", time: "08:00", days: EVERY_DAY, permission: "bookings.view" },
  settimana: { label: "Com'è andata la settimana", when: "Ogni lunedì: incasso, coperti, piatti e un consiglio", time: "09:00", days: [1], permission: "stats.view" },
};

const longDay = (day) => new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
const shortDay = (day) => new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const euro = (cents) => `${formatCentsAsPrice(cents)} €`;

/** → { title, lines } */
export function morningReport({ today, reservations, waiting }) {
  const list = reservations.filter((r) => r.date === today && isExpectedOrSeated(r));
  const people = (rows) => rows.reduce((s, r) => s + peopleOf(r.covers), 0);
  const line = (label, rows) => `${label}: ${count(people(rows), "persona", "persone")}, ${count(rows.length, "prenotazione", "prenotazioni")}.`;
  const lines = SERVICES.map((s) => [s.label, list.filter((r) => serviceOfTime(r.time) === s.key)]).filter(([, rows]) => rows.length).map(([label, rows]) => line(label, rows));
  const untimed = list.filter((r) => !serviceOfTime(r.time));
  if (untimed.length) lines.push(line("Senza orario", untimed));
  if (!list.length) lines.push("Nessuna prenotazione per oggi.");
  const largest = Math.max(0, ...list.map((r) => peopleOf(r.covers)));
  if (largest >= 8) lines.push(`Il gruppo più grande è di ${largest} persone.`);
  const tableless = list.filter((r) => !(r.tables?.length || r.tableNumber)).length;
  if (tableless) lines.push(`${count(tableless, "prenotazione è", "prenotazioni sono")} ancora senza tavolo.`);
  if (waiting) lines.push(`${count(waiting, "cliente aspetta", "clienti aspettano")} una risposta.`);
  return { title: `Oggi, ${longDay(today)}`, lines };
}

/** I sette giorni prima di oggi e i sette prima ancora. */
export const weekRanges = (today) => ({ now: { from: shiftDay(today, -7), to: shiftDay(today, -1) }, before: { from: shiftDay(today, -14), to: shiftDay(today, -8) } });

const change = (k) => (!Number.isFinite(k.deltaPct) || k.a === 0 ? "" : Math.abs(k.deltaPct) < 0.02 ? ", come la settimana prima" : `, ${Math.round(Math.abs(k.deltaPct) * 100)}% in ${k.deltaPct > 0 ? "più" : "meno"} della settimana prima`);

// I consigli: regole fisse sui numeri, nessuna previsione. Al massimo due.
const MIN_QTY = 6;
const TIPS = [
  ({ kpi }) => kpi.avgReceiptCents.a > 0 && kpi.avgReceiptCents.deltaPct <= -0.1 && "Il conto medio è sceso: proporre a voce un dolce o un vino aiuta.",
  ({ dishDeltas }) => {
    const d = dishDeltas.find((x) => x.qtyA >= MIN_QTY && x.qtyB <= x.qtyA * 0.5);
    return d && `«${d.name}» è passato da ${d.qtyA} a ${d.qtyB}: era finito, o va proposto di più?`;
  },
  ({ dishDeltas }) => {
    const d = [...dishDeltas].reverse().find((x) => x.qtyB >= MIN_QTY && x.qtyB >= x.qtyA * 1.5);
    return d && `«${d.name}» piace sempre di più (da ${d.qtyA} a ${d.qtyB}): controlla le scorte.`;
  },
];

/** now, before: comande chiuse nei due periodi di weekRanges. */
export function weekReport({ today, now, before }, { timeZone } = {}) {
  const { from, to } = weekRanges(today).now;
  const title = `La settimana dal ${shortDay(from)} al ${shortDay(to)}`;
  if (!now.length) return { title, lines: ["Nessun conto chiuso in questi giorni."] };
  const current = aggregateOrders(now);
  const diff = compareAggregates(aggregateOrders(before), current);
  const { kpi } = diff;
  const best = analyzeSales(now, { raggruppa: "giorno", ordina: "incasso", limite: 1 }, { timeZone }).gruppi[0];
  const top = [...current.dishStats].sort((a, b) => b.qty - a.qty).slice(0, 3).map((d) => `${d.name} (${d.qty})`);
  const tips = TIPS.map((tip) => tip(diff)).filter(Boolean).slice(0, 2);
  return {
    title,
    lines: [
      `Incasso: ${euro(kpi.revenueCents.b)}${change(kpi.revenueCents)}.`,
      `Coperti: ${kpi.coversCount.b}${change(kpi.coversCount)}.`,
      `Conto medio: ${euro(Math.round(kpi.avgReceiptCents.b))}${change(kpi.avgReceiptCents)}.`,
      best && best.chiave !== "?" && `Il giorno migliore: ${longDay(best.chiave)}, ${euro(best.incassoCents)}.`,
      top.length > 0 && `I più ordinati: ${top.join(", ")}.`,
      ...tips.map((t) => `Un consiglio: ${t}`),
    ].filter(Boolean),
  };
}

/** Il testo da mandare su WhatsApp o altrove. */
export const reportText = ({ title, lines }) => [title, ...lines].join("\n");
