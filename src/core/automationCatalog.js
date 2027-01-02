// Galleria («Store») di automazioni pronte: l'utente ne sceglie una con un
// tocco, la copia nelle sue automazioni e può ritoccare soglie, orari e testi.
// Puro: nessun dato specifico di un singolo ristorante.
import { ALL_DAYS, WEEKDAYS } from "./printTimes.js";
import { normalizeAutomation } from "./automations.js";

const NO_MONDAY = WEEKDAYS.filter((w) => w.value !== 1).map((w) => w.value);

export const AUTOMATION_CATEGORIES = [
  { key: "all", label: "Tutte" },
  { key: "sala", label: "Sala" },
  { key: "cucina", label: "Cucina" },
  { key: "haccp", label: "HACCP" },
  { key: "menu", label: "Menù" },
];

export const AUTOMATION_CATALOG = [
  {
    templateId: "giornata-piena",
    name: "Giornata piena: avvisa sala e cucina",
    description: "Se i coperti del turno superano la soglia, lascia una nota in sala e stampa il prospetto preparazioni.",
    category: "cucina",
    trigger: { kind: "daily_time", days: ALL_DAYS, time: "10:30", from: "12:00", to: "15:00", everyMinutes: 30, cooldown: "day" },
    match: "all",
    conditions: [{ type: "covers_at_least", threshold: 40, scope: "current" }],
    actions: [
      { type: "staff_note", text: "Giornata piena ({turno}): {coperti} coperti prenotati. Verificare linea e mise en place.", onlyToday: true },
      { type: "print_report", report: "prospetto", printerId: "" },
    ],
  },
  {
    templateId: "tavolate-grandi",
    name: "Allerta tavolate grandi",
    description: "Se oggi c'è almeno una tavolata numerosa, stampa un avviso e lo mette in bacheca in sala.",
    category: "sala",
    trigger: { kind: "daily_time", days: ALL_DAYS, time: "10:00", from: "12:00", to: "15:00", everyMinutes: 30, cooldown: "day" },
    match: "all",
    conditions: [{ type: "large_party", threshold: 10, scope: "day" }],
    actions: [
      { type: "print_notice", title: "TAVOLATA GRANDE", text: "Oggi è prevista una tavolata da {tavolataMax} persone (totale turno: {coperti} coperti).", printerId: "" },
      { type: "staff_note", text: "Tavolata grande oggi: fino a {tavolataMax} persone. Controllare i tavoli uniti in piantina.", onlyToday: true },
    ],
  },
  {
    templateId: "ospiti-speciali",
    name: "Promemoria celiaci e seggioloni",
    description: "Quando nel turno ci sono ospiti con esigenze particolari, avvisa la sala e stampa la piantina.",
    category: "sala",
    trigger: { kind: "daily_time", days: ALL_DAYS, time: "11:00", from: "12:00", to: "15:00", everyMinutes: 30, cooldown: "shift" },
    match: "all",
    conditions: [{ type: "special_guests", threshold: 1, scope: "current" }],
    actions: [
      { type: "staff_note", text: "Attenzione ({turno}): {ospitiSpeciali} ospiti speciali segnati in prenotazione.", onlyToday: true },
      { type: "print_report", report: "room", printerId: "" },
    ],
  },
  {
    templateId: "controllo-haccp",
    name: "Controllo HACCP di metà mattina",
    description: "Se alle 11:30 manca ancora un registro giornaliero HACCP, lascia un promemoria e stampa lo stato.",
    category: "haccp",
    trigger: { kind: "daily_time", days: NO_MONDAY, time: "11:30", from: "11:00", to: "13:00", everyMinutes: 30, cooldown: "day" },
    match: "all",
    conditions: [{ type: "haccp_missing", threshold: 1, scope: "current" }],
    actions: [
      { type: "staff_note", text: "Promemoria HACCP: mancano {haccpMancanti} registri da compilare.", onlyToday: true },
      { type: "print_haccp" },
    ],
  },
  {
    templateId: "servizio-intenso",
    name: "Picco di tavoli aperti in sala",
    description: "Controlla ogni 30 minuti durante il servizio e avvisa quando i tavoli aperti superano la soglia.",
    category: "cucina",
    trigger: { kind: "interval", days: ALL_DAYS, time: "12:30", from: "12:30", to: "14:30", everyMinutes: 30, cooldown: "shift" },
    match: "all",
    conditions: [{ type: "open_tables_at_least", threshold: 8, scope: "current" }],
    actions: [
      { type: "print_notice", title: "SALA PIENA", text: "In questo momento ci sono {tavoliAperti} tavoli aperti in sala.", printerId: "" },
    ],
  },
  {
    templateId: "tavolo-lungo",
    name: "Tavolo aperto da troppo tempo",
    description: "Segnala con una nota in sala se un tavolo resta aperto oltre due ore senza essere chiuso.",
    category: "sala",
    trigger: { kind: "interval", days: ALL_DAYS, time: "14:00", from: "13:00", to: "23:30", everyMinutes: 30, cooldown: "shift" },
    match: "all",
    conditions: [{ type: "table_open_minutes", threshold: 120, scope: "current" }],
    actions: [
      { type: "staff_note", text: "Controllare tavolo aperto da molto tempo: {tavoloPiuLungo}.", onlyToday: true },
    ],
  },
  {
    templateId: "riepilogo-serale",
    name: "Apertura cena: prenotazioni del turno",
    description: "Alle 18:00, se ci sono prenotazioni per la sera, stampa subito l'elenco per la sala.",
    category: "sala",
    trigger: { kind: "daily_time", days: ALL_DAYS, time: "18:00", from: "18:00", to: "20:00", everyMinutes: 30, cooldown: "day" },
    match: "all",
    conditions: [{ type: "bookings_at_least", threshold: 1, scope: "dinner" }],
    actions: [
      { type: "print_report", report: "bookings", printerId: "" },
    ],
  },
];

/** Clona una ricetta della Galleria in una nuova automazione pronta da salvare o personalizzare. */
export function automationFromTemplate(templateId, id) {
  const tpl = AUTOMATION_CATALOG.find((t) => t.templateId === templateId);
  if (!tpl) return null;
  return normalizeAutomation({
    ...JSON.parse(JSON.stringify(tpl)),
    id,
    enabled: true,
    since: 0,
  });
}
