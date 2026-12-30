// Gli strumenti dell'assistente che parla con i CLIENTI (WhatsApp, telefono,
// la chat di prova): un profilo a parte, con le sue istruzioni
// (bot/public.manifest.json). Chi scrive è uno sconosciuto, quindi:
//  - si legge solo ciò che un cliente può sapere (menù pubblico, le
//    informazioni scritte in Impostazioni, «c'è posto?»), mai i nomi, i numeri
//    o quante persone hanno prenotato;
//  - si scrive solo una richiesta, che il personale accetta o rifiuta: niente
//    conferme promesse, niente modifiche a prenotazioni, tavoli o menù.
// ctx: { db, clock, channel, contact, test, config, ok, fail, ToolError, requestsLeft }
import { checkAvailability, isBookable, partySize } from "../../src/core/availability.js";
import { WEEKDAYS } from "../../src/core/printTimes.js";
import { buildCustomerRequest, REQUEST_RETENTION_DAYS, requestLine, requestProblems } from "../../src/core/customerRequests.js";
import { reservationSlots } from "../../src/core/orderingOptions.js";
import { nameWords } from "../../src/core/dishSearch.js";
import { normalize } from "../text.js";
import { currentMenu } from "../menus.js";
import { isIncluded } from "../../src/core/menus.js";

const MAX_DISHES = 12;

/** Le categorie e i piatti che vede chi apre il menù pubblico. */
const publicDishes = (menu) => (menu?.categories || []).filter((c) => c.visible !== false && c.staffOnly !== true)
  .flatMap((c) => (c.items || []).filter((i) => i.visible !== false && i.staffOnly !== true).map((item) => ({ item, category: c })));

const readMenu = (ctx) => currentMenu(ctx); // quello che vedono adesso i clienti
const nowOf = (ctx) => ({ day: ctx.clock.today, minutes: ctx.clock.wall.getHours() * 60 + ctx.clock.wall.getMinutes() });
const timeOf = (ora) => (/^\d{1,2}:\d{2}$/.test(ora || "") ? ora.padStart(5, "0") : "");
const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function availability({ data, ora, persone }, ctx) {
  const time = timeOf(ora);
  if (!DAY.test(data || "")) throw new ctx.ToolError("INVALID_INPUT", "Chiedi il giorno (AAAA-MM-GG).");
  if (!time) throw new ctx.ToolError("INVALID_INPUT", "Chiedi l'orario (HH:MM).");
  if (!(persone >= 1)) throw new ctx.ToolError("INVALID_INPUT", "Chiedi quante persone sono.");
  const [menu, reservations] = await Promise.all([
    readMenu(ctx),
    ctx.db.query("reservations", { where: [["date", ">=", data], ["date", "<=", data]], orderBy: [["date", "asc"]] }),
  ]);
  return checkAvailability({ rules: ctx.config.rules, slots: reservationSlots(menu), reservations, date: data, time, party: persone, now: nowOf(ctx) });
}

const ANSWERS = {
  free: "C'è posto: puoi proporre di lasciare la richiesta.",
  staff: "Si può chiedere, ma per un gruppo così grande decide il personale: dillo.",
};

// Una richiesta sola strada per scrivere: riepilogo confermato dal cliente, limite al giorno, documento uguale a quello dell'app.
async function leave(kind, input, ctx, large = false) {
  const fields = {
    kind, name: input.nome, phone: input.telefono || ctx.contact || "", date: input.data, time: timeOf(input.ora),
    covers: { adults: input.adulti || 0, children: input.bambini || 0 }, notes: input.note || input.messaggio || "",
  };
  const problems = requestProblems(fields);
  if (problems.length) throw new ctx.ToolError("INVALID_INPUT", `${problems.join(" ")} Chiedilo al cliente, una cosa alla volta.`);
  if (input.confermato !== true) {
    return ctx.ok({ registrata: false, riepilogo: `${fields.name}, ${requestLine(fields)}, telefono ${fields.phone}${kind !== "message" && fields.notes ? `, note: ${fields.notes}` : ""}`, istruzione: "Rileggi il riepilogo al cliente e chiedi se è giusto; solo dopo il suo sì richiama lo strumento con confermato=true." });
  }
  if (ctx.requestsLeft <= 0) return ctx.fail("CONFLICT", "Questo cliente ha già lasciato troppe richieste oggi: digli che il personale lo richiamerà.");
  const expireAt = new Date(ctx.clock.now.getTime() + REQUEST_RETENTION_DAYS * 86400_000);
  const doc = buildCustomerRequest({ ...fields, channel: ctx.channel, test: ctx.test === true, large }, { serverTime: ctx.db.SERVER_TIME, expireAt });
  await ctx.db.commit(ctx.db.encodeWrites([{ op: "create", path: `customerRequests/${ctx.db.newId()}`, data: doc }]));
  return ctx.ok({ registrata: true, stato: "in attesa di conferma del personale", istruzione: "Di' che la richiesta è arrivata e che il personale risponderà per confermare: NON dire che è confermata." });
}

export const publicTools = {
  async cliente_info_leggi(_input, ctx) {
    const menu = await readMenu(ctx);
    const slots = reservationSlots(menu);
    const span = (list) => (list.length ? `dalle ${list[0]} alle ${list[list.length - 1]}` : "non si prenota");
    const { rules, info } = ctx.config;
    return ctx.ok({
      locale: menu?.restaurantName || "", luogo: menu?.location || "", oggi: ctx.clock.today,
      prenotazioniPranzo: span(slots.lunch), prenotazioniCena: span(slots.dinner),
      giorniDiChiusura: WEEKDAYS.filter((w) => rules.closedWeekdays.includes(w.value)).map((w) => w.name),
      chiusure: rules.closures.filter((c) => c.to >= ctx.clock.today).map((c) => ({ dal: c.from, al: c.to, motivo: c.reason })),
      coperto: menu?.coperto || null,
      informazioni: info || "Nessun'altra informazione scritta: per il resto lascia un messaggio al personale.",
    });
  },

  async cliente_piatti_cerca({ testo = "", categoria = "" }, ctx) {
    const menu = await readMenu(ctx);
    const dishes = publicDishes(menu);
    const words = nameWords(testo);
    const cat = normalize(categoria);
    const found = dishes.filter(({ item, category }) => {
      if (cat && !normalize(category.name).includes(cat)) return false;
      const text = nameWords(`${item.name} ${item.description || ""} ${category.name}`);
      return words.every((w) => text.includes(w));
    });
    return ctx.ok({
      ...(menu?.variant ? { menu: menu.variant.name, prezzoFisso: menu.variant.fixedPrice ? `€ ${menu.variant.fixedPrice} a persona` : null, comprende: menu.variant.included, ...(menu.variant.coversIncluded ? { copertoCompreso: true } : {}) } : {}),
      categorie: [...new Set(dishes.map((d) => d.category.name))],
      trovati: found.length,
      piatti: found.slice(0, MAX_DISHES).map(({ item, category }) => ({ nome: item.name, categoria: category.name, prezzo: isIncluded(menu, item) ? "compreso" : item.price || "", descrizione: item.description || "" })),
      avviso: "Il menù non contiene gli allergeni: per allergie e intolleranze non rassicurare mai, scrivilo nelle note e di' che risponde il personale.",
    });
  },

  async cliente_disponibilita_verifica(input, ctx) {
    const a = await availability(input, ctx);
    return ctx.ok({ sipuo: isBookable(a.status), risposta: ANSWERS[a.status] || a.reason, orariVicini: a.alternatives });
  },

  async cliente_prenotazione_richiedi(input, ctx) {
    const persone = partySize({ adults: input.adulti, children: input.bambini });
    const a = await availability({ ...input, persone }, ctx);
    if (!isBookable(a.status)) return ctx.fail("CONFLICT", a.reason, { orariVicini: a.alternatives });
    return leave("booking", input, ctx, a.status === "staff");
  },

  async cliente_disdetta_richiedi(input, ctx) {
    // Non si dice mai se quella prenotazione esiste: chi chiede è uno sconosciuto.
    return leave("cancel", input, ctx);
  },

  async cliente_messaggio_lascia(input, ctx) {
    return leave("message", input, ctx);
  },
};
