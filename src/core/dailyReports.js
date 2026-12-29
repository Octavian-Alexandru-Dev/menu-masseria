// I fogli delle stampe automatiche (printSchedules.js). Puro: li prepara la
// cassa al momento della stampa, con i dati di quel momento (dailyReportsData.js
// li legge). Un foglio nuovo è una voce di REPORTS:
//   needs   i dati che servono (chiavi di SOURCES in dailyReportsData.js)
//   build   (dati, contesto) → [{ ticket, payload }], uno per scontrino;
//           ticket: chiave di REPORT_TICKETS in escpos.js
// Contesto: { now, tasks }.
import { planForDay, standardForDay } from "./floorPlan.js";
import { buildMonthPayload } from "./monthPrint.js";
import { buildProspettoPayload } from "./prospetto.js";
import { isBooked } from "./reservations.js";
import { buildRoomPayload } from "./roomPrint.js";
import { floorInfo, freeGroups, partiesOf, peopleOf } from "./seating.js";
import { SERVICES, SHIFT_BOUNDARY_HOUR, dayKeyOf, serviceNow, serviceOfTime } from "./service.js";
import { seatKinds } from "./seatKinds.js";
import { tablesOf } from "./tables.js";

export const longDay = (date) => date.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const printedLabel = (now) => `Stampato alle ${now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`;

/** Un elenco: { title, subtitle, total, groups: [{ name, count, rows: [{ head, text, notes, box, done }] }], empty }. */
const listTicket = ({ title, now, total = "", groups, empty }) => ({
  ticket: "list",
  payload: { title, subtitle: longDay(now), total, groups: groups.filter((g) => g.rows.length > 0), empty, printedLabel: printedLabel(now) },
});

/** Attese o già arrivate: annullate e non presentate no. */
export const isExpectedOrSeated = (r) => isBooked(r) || r?.status === "started";
const peopleText = (n) => `${n} ${n === 1 ? "persona" : "persone"}`;
const ofDay = (reservations, day) => reservations.filter((r) => r.date === day && isExpectedOrSeated(r)).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));

function bookings({ reservations }, { now }) {
  const list = ofDay(reservations, dayKeyOf(now));
  const row = (r) => {
    const [table] = tablesOf(r);
    const children = r.covers?.children || 0;
    return {
      head: r.time || "--:--", text: r.name || "Senza nome",
      notes: [[peopleText(peopleOf(r.covers)), children > 0 && `${children} ${children === 1 ? "bambino" : "bambini"}`, table ? `tavolo ${table}` : "senza tavolo", r.status === "started" && "già arrivati"].filter(Boolean).join(", "), r.notes].filter(Boolean),
    };
  };
  const group = (name, rows) => ({ name, count: rows.reduce((s, r) => s + peopleOf(r.covers), 0), rows: rows.map(row) });
  return [listTicket({
    title: "PRENOTAZIONI", now, empty: "Nessuna prenotazione per oggi.",
    total: list.length > 0 ? peopleText(list.reduce((s, r) => s + peopleOf(r.covers), 0)) : "",
    groups: [...SERVICES.map((s) => group(s.label, list.filter((r) => serviceOfTime(r.time) === s.key))), group("Senza orario", list.filter((r) => !serviceOfTime(r.time)))],
  })];
}

const month = ({ reservations }, { now }) => [{ ticket: "month", payload: buildMonthPayload({ reservations: reservations.filter(isExpectedOrSeated), now, printedLabel: printedLabel(now) }) }];

/** I turni ancora da fare oggi, con chi viene: a sera il pranzo non serve più. */
function servicesToday({ reservations, orders }, now) {
  const [day, current] = [dayKeyOf(now), serviceNow(now)];
  return SERVICES.filter((s) => s.key === "dinner" || now.getHours() < SHIFT_BOUNDARY_HOUR).map((s) => ({
    ...s, parties: partiesOf({ orders, reservations: reservations.filter((r) => r.date === day), service: s.key, live: current.day === day && current.service === s.key }),
  })).filter((s) => s.parties.length > 0);
}
const forEachService = (title, needed, build) => (data, { now }) => {
  if (!needed(data)) return [listTicket({ title, now, groups: [], empty: "La sala non è ancora stata disegnata (Impostazioni › Sala e tavoli)." })];
  const services = servicesToday(data, now);
  if (services.length === 0) return [listTicket({ title, now, groups: [], empty: "Nessuna prenotazione per oggi." })];
  return services.map((s) => build({ ...data, plan: planForDay(data.plan, data.floorDay), standard: standardForDay(data.plan, data.floorDay), parties: s.parties, common: { parties: s.parties, serviceLabel: s.label, dayLabel: longDay(now), now } }));
};

const room = forEachService("SALA", (d) => Boolean(d.plan), ({ plan, parties, common, ...data }) => (
  { ticket: "room", payload: buildRoomPayload({ ...common, plan, kinds: seatKinds(data.menu), info: floorInfo(plan, parties, {}, freeGroups(plan, data.standard, parties)) }) }
));
const prospetto = forEachService("PROSPETTO", () => true, ({ plan, menu, common }) => ({ ticket: "prospetto", payload: buildProspettoPayload({ ...common, plan, menu }) }));

const tasks = (_, { now, tasks: list }) => [listTicket({ title: "DA FARE", now, groups: [{ name: "", rows: list.map((t) => ({ box: true, text: t })) }], empty: "Niente da fare." })];

/** cleaning: [{ label, items: [{ title, instructions, status }] }], dal piano dell'HACCP. */
const cleaning = ({ cleaning: sections }, { now }) => [listTicket({
  title: "PULIZIE", now, empty: "Nessuna pulizia prevista per oggi.",
  groups: sections.map((s) => ({ name: s.label, rows: s.items.map((i) => ({ box: true, done: i.status === "fatto", text: i.title, notes: [i.hint].filter(Boolean) })) })),
})];

export const REPORTS = [
  { key: "bookings", label: "Prenotazioni del giorno", description: "Chi viene oggi: ora, nome, persone, tavolo, note", needs: ["reservations"], build: bookings },
  { key: "month", label: "Calendario del mese", description: "Le persone prenotate giorno per giorno, a pranzo e a cena", needs: ["reservations"], build: month },
  { key: "room", label: "Sala da preparare", description: "Il disegno dei tavoli di ogni turno, con chi siede dove", needs: ["reservations", "orders", "plan", "floorDay", "menu"], build: room },
  { key: "prospetto", label: "Preparazioni", description: "Il prospetto per la cucina: persone per tavolo e quantità da preparare", needs: ["reservations", "orders", "plan", "floorDay", "menu"], build: prospetto },
  { key: "cleaning", label: "Pulizie", description: "Le pulizie di oggi dal piano HACCP, con la casella da spuntare", needs: ["cleaning"], build: cleaning },
  { key: "tasks", label: "Cose da fare", description: "Un elenco scritto da te, con la casella da spuntare", needs: [], build: tasks },
];
export const reportByKey = (key) => REPORTS.find((r) => r.key === key) || null;

/** Un foglio che non si è potuto preparare lo dice sulla carta: gli altri escono lo stesso. */
export const failedReport = (report, message, now) => listTicket({ title: report.label.toUpperCase(), now, groups: [], empty: message });
