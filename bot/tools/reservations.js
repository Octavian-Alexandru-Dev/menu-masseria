// Prenotazioni: cercarle e prenderne di nuove (cambiarle e disdirle: reservationChanges.js).
import { coversLabel, isBooked, buildReservation } from "../../src/core/reservations.js";
import { changeFields, changesOf, chosenFields, reasonsText, shiftText, tableForBooking } from "../../src/core/tablePlanner.js";
import { numberText, tablesOf } from "../../src/core/tables.js";
import { marksText, seatKinds, stockProblems, withKindCount } from "../../src/core/seatKinds.js";
import { serviceNow, serviceOfTime } from "../../src/core/service.js";
import { partiesOf } from "../../src/core/seating.js";
import { byName } from "../findReservation.js";
import { normalize } from "../text.js";

const STATUS = { confirmed: "confermata", pending: "confermata", started: "arrivati (tavolo aperto)", cancelled: "disdetta", no_show: "non presentati", rejected: "rifiutata" };

// Il tavolo migliore per quel turno, con i motivi: la stessa scelta dell'app (src/autoTables.js).
export async function proposal(ctx, booking, reservations) {
  const now = serviceNow(ctx.clock.wall || ctx.clock.now);
  const [menu, room, dayDoc, orders] = await Promise.all([
    ctx.db.get("menu/data"), ctx.db.get("config/floorPlan"), ctx.db.get(`floorDays/${booking.date}`),
    booking.date === now.day ? ctx.db.query("orders", { where: [["status", "==", "open"]] }) : [],
  ]);
  return tableForBooking({ menu, room, dayDoc, reservations, orders, now, booking });
}

/** Chi cambia tavolo o numero, e la sala di quel giorno: scritti solo se nel frattempo non sono cambiati. */
export async function roomWrites(ctx, date, spot) {
  const update = async (path, data) => {
    const { doc, updateTime } = await ctx.db.get(path, { meta: true });
    return doc ? { op: "update", path, ifUpdateTime: updateTime, fields: Object.keys(data), data } : { op: "create", path, data };
  };
  return Promise.all([
    ...changesOf(spot).map((change) => update(`reservations/${change.party.id}`, changeFields(change))),
    ...(spot?.day ? [update(`floorDays/${date}`, { tables: spot.day.tables, updatedAt: ctx.db.SERVER_TIME, updatedBy: { uid: ctx.user.uid } })] : []),
  ]);
}

export const reservationsTools = {
  async menu_prenotazioni_cerca({ data, al, nome }, ctx) {
    const from = data || ctx.clock.today;
    const to = al || (nome && !data ? null : from); // un nome senza giorno: da oggi in avanti
    if (![from, to].every((d) => d === null || /^\d{4}-\d{2}-\d{2}$/.test(d))) throw new ctx.ToolError("INVALID_INPUT", "Date nel formato AAAA-MM-GG.");
    // Stessa query dell'app (subscribeReservationsForRange): niente indice composito.
    const all = await ctx.db.query("reservations", { where: [["date", ">=", from], ...(to ? [["date", "<=", to]] : [])], orderBy: [["date", "asc"]] });
    const list = nome ? byName(all, nome).found : all;
    const rows = list
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
      .map((r) => ({
        id: r.id, data: r.date, ora: r.time || "", nome: r.name, coperti: coversLabel(r.covers), tavolo: r.tableNumber || null, ...(tablesOf(r).length > 1 ? { tavoliUniti: tablesOf(r) } : {}),
        note: r.notes || "", stato: STATUS[r.status] || r.status,
      }));
    const booked = list.filter(isBooked);
    const people = booked.reduce((s, r) => s + (r.covers?.adults || 0) + (r.covers?.children || 0), 0);
    return ctx.ok({ dal: from, al: to || list[list.length - 1]?.date || from, prenotazioniAttive: booked.length, persone: people, prenotazioni: rows });
  },

  async menu_prenotazione_prepara({ data, ora, nome, adulti, bambini = 0, telefono = "", note = "", tavolo = null, ospiti = [] }, ctx) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new ctx.ToolError("INVALID_INPUT", "La data va nel formato AAAA-MM-GG.");
    if (!/^\d{1,2}:\d{2}$/.test(ora)) throw new ctx.ToolError("INVALID_INPUT", "L'ora va nel formato HH:MM.");
    if (!(adulti >= 1)) throw new ctx.ToolError("INVALID_INPUT", "Serve almeno un adulto.");
    const time = ora.padStart(5, "0");
    const warnings = [];
    if (data < ctx.clock.today) warnings.push(`La data ${data} è già passata.`);
    const sameDay = await ctx.db.query("reservations", { where: [["date", ">=", data], ["date", "<=", data]], orderBy: [["date", "asc"]] });
    const dup = sameDay.find((r) => isBooked(r) && normalize(r.name) === normalize(nome));
    if (dup) warnings.push(`C'è già una prenotazione a nome ${dup.name} lo stesso giorno alle ${dup.time}.`);
    if (tavolo && sameDay.some((r) => isBooked(r) && tablesOf(r).includes(tavolo) && r.time === time)) warnings.push(`Il tavolo ${tavolo} è già prenotato alle ${time}.`);
    const covers = { adults: adulti, children: bambini || 0 };
    // Seggioloni, celiaci…: gli stessi segni che si mettono dal modulo.
    const kinds = seatKinds(ospiti.length > 0 ? await ctx.db.get("menu/data") : null);
    let guestMarks = [];
    for (const { tipo, quanti } of ospiti) {
      const kind = kinds.find((k) => normalize(k.name) === normalize(tipo));
      if (!kind) throw new ctx.ToolError("INVALID_INPUT", `Non c'è un tipo di ospite «${tipo}». Ci sono: ${kinds.map((k) => k.name).join(", ")}.`);
      if (!(quanti >= 1 && quanti <= covers.adults + covers.children)) throw new ctx.ToolError("INVALID_INPUT", `${kind.name}: il numero va da 1 alle persone della prenotazione.`);
      guestMarks = withKindCount(kinds, guestMarks, kind.id, quanti, covers.adults + covers.children);
    }
    const others = partiesOf({ reservations: sameDay, service: serviceOfTime(time), live: false });
    if (guestMarks.length > 0) warnings.push(...stockProblems(kinds, [...others.flatMap((p) => p.marks), ...guestMarks]));
    const spot = tavolo ? null : await proposal(ctx, { name: nome.trim(), date: data, time, covers }, sameDay);
    if (spot?.status === "full") warnings.push("Nessun tavolo libero basta per tutti: la prenotazione resta senza tavolo, da sistemare sulla piantina.");
    const chosen = spot?.status === "ok" ? spot : null;
    const shifts = (chosen?.shifts || []).map(shiftText);
    if (shifts.length > 0) warnings.push(`Per fare posto cambia tavolo: ${shifts.join(", ")}.`);
    const renamed = (chosen?.renamed || []).map(shiftText);
    if (renamed.length > 0) warnings.push(`Per tenere i numeri in fila cambia numero: ${renamed.join(", ")}.`);
    const doc = buildReservation({
      date: data, time, name: nome.trim(), phone: telefono.trim(), covers, notes: note.trim(), tableNumber: tavolo || null, ...chosenFields(spot), guestMarks,
      createdByUid: ctx.user.uid, createdByName: ctx.user.name, via: ctx.via, conversationId: ctx.conversationId,
    }, ctx.db.SERVER_TIME);
    const [y, m, d] = data.split("-");
    return ctx.draft({
      summary: `Prenotazione: ${nome.trim()} · ${d}/${m}/${y} alle ${time} · ${coversLabel(covers)}${guestMarks.length > 0 ? ` (${marksText(kinds, guestMarks)})` : ""}${tavolo || chosen ? ` · tavolo ${chosen ? numberText(chosen.tables) : tavolo}` : ""}${note.trim() ? ` · ${note.trim()}` : ""}`,
      preview: { data, ora: time, nome: nome.trim(), coperti: coversLabel(covers), ...(guestMarks.length > 0 ? { ospiti: marksText(kinds, guestMarks) } : {}), tavolo: chosen ? numberText(chosen.tables) : tavolo || null, ...(chosen ? { perche: reasonsText(chosen.reasons) } : {}), note: note.trim() },
      warnings,
      writes: [{ op: "create", path: `reservations/${ctx.db.newId()}`, data: doc }, ...await roomWrites(ctx, data, chosen)],
      info: { tavoloScelto: chosen ? { tavolo: numberText(chosen.tables), perche: chosen.reasons, spostati: shifts, numeriCambiati: renamed } : null },
    });
  },
};
