// L'assistente che risponde ai clienti (WhatsApp, telefono…): cosa può fare,
// quando risponde, i suoi limiti. Documento config/customerAssistant, scritto
// da Impostazioni › Assistente clienti e letto dal bot. Tutto spento finché
// qualcuno non lo accende. Un canale nuovo è una voce di CHANNELS. Puro.
import { closedReason, DEFAULT_BOOKING_RULES, minutesOf, normalizeBookingRules } from "./availability.js";
import { isValidTime } from "./printTimes.js";

export const CHANNELS = [
  { key: "whatsapp", label: "WhatsApp", switchable: true, description: "Messaggi scritti e, più avanti, chiamate" },
  { key: "phone", label: "Telefono", switchable: true, description: "Le chiamate a cui non si riesce a rispondere" },
  { key: "test", label: "Prova", switchable: false },
];
export const channelLabel = (key) => CHANNELS.find((c) => c.key === key)?.label || key || "";
export const SWITCHABLE_CHANNELS = CHANNELS.filter((c) => c.switchable);

export const ANSWER_WHEN = [
  { value: "always", label: "Sempre" },
  { value: "off", label: "Solo quando non ci siamo" },
];
export const INFO_MAX = 2000;

export const DEFAULT_CUSTOMER_ASSISTANT = {
  enabled: false,
  channels: Object.fromEntries(SWITCHABLE_CHANNELS.map((c) => [c.key, false])),
  answer: { when: "off", from: "19:00", to: "10:00" }, // «off»: tra from e to, e nei giorni di chiusura
  info: "", // cose da dire ai clienti: solo queste, mai le note interne
  rules: DEFAULT_BOOKING_RULES,
  // Protezione dei costi: si controllano prima di chiamare il modello.
  limits: { messagesPerContact: 20, messagesPerDay: 200, messagesPerMonth: 2000, requestsPerContact: 3 },
};

const LIMIT_MAX = { messagesPerContact: 100, messagesPerDay: 5000, messagesPerMonth: 50000, requestsPerContact: 20 };

/** Il documento salvato (o niente) → configurazione completa e valida. */
export function normalizeCustomerAssistant(raw) {
  const r = raw || {};
  const d = DEFAULT_CUSTOMER_ASSISTANT;
  const time = (v, fallback) => (isValidTime(v) ? v : fallback);
  return {
    enabled: r.enabled === true,
    channels: Object.fromEntries(SWITCHABLE_CHANNELS.map((c) => [c.key, r.channels?.[c.key] === true])),
    answer: {
      when: ANSWER_WHEN.some((w) => w.value === r.answer?.when) ? r.answer.when : d.answer.when,
      from: time(r.answer?.from, d.answer.from), to: time(r.answer?.to, d.answer.to),
    },
    info: String(r.info || "").slice(0, INFO_MAX),
    rules: normalizeBookingRules(r.rules),
    // Un limite non può essere tolto (0 o vuoto = quello predefinito): è ciò che protegge la spesa.
    limits: Object.fromEntries(Object.entries(d.limits).map(([k, v]) => {
      const n = Math.round(Number(r.limits?.[k]));
      return [k, n > 0 ? Math.min(LIMIT_MAX[k], n) : v];
    })),
  };
}

/** Adesso risponde lui? now: { day, minutes } nel fuso del locale. */
export function isAnswering(config, channel, now) {
  if (!config.enabled || !config.channels[channel]) return false;
  if (config.answer.when === "always" || closedReason(config.rules, now.day)) return true;
  const from = minutesOf(config.answer.from);
  const to = minutesOf(config.answer.to);
  if (from === to) return true;
  return from < to ? now.minutes >= from && now.minutes < to : now.minutes >= from || now.minutes < to;
}

/** "Risponde sempre", "Risponde dalle 19:00 alle 10:00 e nei giorni di chiusura", "Spento". */
export function describeAnswering(config) {
  if (!config.enabled) return "Spento: non risponde a nessuno.";
  const on = SWITCHABLE_CHANNELS.filter((c) => config.channels[c.key]).map((c) => c.label);
  if (on.length === 0) return "Acceso, ma su nessun canale: scegline uno.";
  const when = config.answer.when === "always" ? "sempre" : `dalle ${config.answer.from} alle ${config.answer.to} e nei giorni di chiusura`;
  return `Risponde su ${on.join(" e ")}, ${when}.`;
}
