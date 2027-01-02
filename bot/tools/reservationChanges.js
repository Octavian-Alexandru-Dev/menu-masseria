// Cambiare o disdire una prenotazione: una richiesta detta tutta insieme
// («sposta i Rossi alle 21 e aggiungi due persone») è una chiamata sola e una
// bozza sola. Gli stessi campi e le stesse scelte del modulo dell'app
// (src/TillReservations.jsx, src/reservationsData.js).
import { coversLabel, isBooked } from "../../src/core/reservations.js";
import { marksOf } from "../../src/core/seatKinds.js";
import { serviceOfTime } from "../../src/core/service.js";
import { BY_HAND, chosenFields, reasonsText, shiftText } from "../../src/core/tablePlanner.js";
import { numberText, tableFields, tablesOf } from "../../src/core/tables.js";
import { findReservation, reservationText } from "../findReservation.js";
import { dmy } from "../text.js";
import { proposal, roomWrites } from "./reservations.js";

const KEPT_DAYS = 30; // una disdetta si cancella dopo un mese, come dall'app
const soundsWarning = (said, r) => `Ho sentito «${said}»: ho preso la prenotazione di ${r.name}.`;
const tableName = (tables) => (tables.length ? numberText(tables) : "nessuno");

export const reservationChangeTools = {
  async menu_prenotazione_modifica_prepara(input, ctx) {
    const { data, ora, adulti, bambini, aggiungi_adulti: moreAdults = 0, aggiungi_bambini: moreChildren = 0, nuovo_nome: newName, telefono, note, aggiungi_nota: moreNotes, tavolo } = input;
    if (data !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new ctx.ToolError("INVALID_INPUT", "La data nuova (data) va nel formato AAAA-MM-GG.");
    if (ora !== undefined && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(ora)) throw new ctx.ToolError("INVALID_INPUT", "L'ora nuova (ora) va nel formato HH:MM, per esempio 21:00.");
    if (adulti !== undefined && moreAdults) throw new ctx.ToolError("INVALID_INPUT", "Usa adulti (il totale nuovo) oppure aggiungi_adulti (quanti in più o in meno), non tutti e due.");
    if (bambini !== undefined && moreChildren) throw new ctx.ToolError("INVALID_INPUT", "Usa bambini (il totale nuovo) oppure aggiungi_bambini (quanti in più o in meno), non tutti e due.");
    const { r, updateTime, sounds } = await findReservation(ctx, input);

    const before = { adults: r.covers?.adults || 0, children: r.covers?.children || 0 };
    const covers = { adults: (adulti ?? before.adults) + moreAdults, children: (bambini ?? before.children) + moreChildren };
    if (covers.adults < 1 || covers.children < 0) throw new ctx.ToolError("INVALID_INPUT", `Ora sono ${coversLabel(before)}: con questo cambio non resterebbe nessun adulto. Quante persone saranno in tutto?`);
    const date = data ?? r.date;
    const time = ora ? ora.padStart(5, "0") : r.time || "";
    const name = newName?.trim() || r.name;
    const notes = note !== undefined ? note.trim() : [r.notes, moreNotes?.trim()].filter(Boolean).join(" · ");

    const moved = date !== r.date || time !== (r.time || "");
    const resized = covers.adults !== before.adults || covers.children !== before.children;
    const fields = {
      ...(date !== r.date ? { date } : {}), ...(time !== (r.time || "") ? { time } : {}), ...(name !== r.name ? { name } : {}),
      ...(telefono !== undefined && telefono.trim() !== (r.phone || "") ? { phone: telefono.trim() } : {}),
      ...(notes !== (r.notes || "") ? { notes } : {}), ...(resized ? { covers } : {}),
    };
    const people = covers.adults + covers.children;
    if (marksOf(r).length > people) fields.guestMarks = marksOf(r).slice(0, people);

    const warnings = [];
    if (sounds) warnings.push(soundsWarning(input.nome, r));
    if (data && date < ctx.clock.today) warnings.push(`La data ${dmy(date)} è già passata.`);
    const old = tablesOf(r);
    let tables = old;
    let spot = null;
    const sameDay = moved || resized || tavolo ? await ctx.db.query("reservations", { where: [["date", ">=", date], ["date", "<=", date]], orderBy: [["date", "asc"]] }) : [];
    if (tavolo) {
      // I tavoli si riscrivono solo se il numero cambia: quelli uniti dalla piantina restano.
      if (tavolo !== old[0]) { tables = [tavolo]; Object.assign(fields, tableFields(tables), BY_HAND); }
    } else if ((moved || resized) && r.tablesAuto === true) {
      // L'aveva scelto l'app: lo sceglie di nuovo per il nuovo turno.
      const found = await proposal(ctx, { id: r.id, name, date, time, covers }, sameDay);
      if (found.status !== "off") {
        spot = found.status === "ok" ? found : null;
        tables = spot ? spot.tables : [];
        Object.assign(fields, BY_HAND, chosenFields(found), tableFields(tables));
        if (!spot) warnings.push(found.status === "full" ? "Nessun tavolo libero basta per tutti: la prenotazione resta senza tavolo, da sistemare sulla piantina." : "A quest'ora il tavolo non si sceglie da solo: resta da assegnare.");
      }
    } else if ((moved || resized) && old.length) {
      warnings.push(`Il tavolo ${numberText(old)} l'ha scelto una persona e resta quello: controlla che vada ancora bene.`);
    }
    if (Object.keys(fields).length === 0) throw new ctx.ToolError("INVALID_INPUT", `La prenotazione è già così: ${reservationText(r)}. Cosa va cambiato?`);

    const service = serviceOfTime(time);
    const clash = spot ? null : sameDay.find((x) => x.id !== r.id && isBooked(x) && serviceOfTime(x.time) === service && tablesOf(x).some((n) => tables.includes(n)));
    if (clash) warnings.push(`Nello stesso turno il tavolo ${numberText(tablesOf(clash))} è anche di ${clash.name || "un'altra prenotazione"}${clash.time ? ` alle ${clash.time}` : ""}.`);
    const shifts = (spot?.shifts || []).map(shiftText);
    if (shifts.length) warnings.push(`Per fare posto cambia tavolo: ${shifts.join(", ")}.`);
    const renamed = (spot?.renamed || []).map(shiftText);
    if (renamed.length) warnings.push(`Per tenere i numeri in fila cambia numero: ${renamed.join(", ")}.`);

    const changes = [
      fields.name && `nome ${r.name} → ${name}`, fields.date && `giorno ${dmy(r.date)} → ${dmy(date)}`, fields.time && `ora ${r.time || "non detta"} → ${time}`,
      fields.covers && `persone ${coversLabel(before)} → ${coversLabel(covers)}`, tables.join() !== old.join() && `tavolo ${tableName(old)} → ${tableName(tables)}`,
      fields.phone !== undefined && "telefono", fields.notes !== undefined && `note: ${notes || "tolte"}`,
    ].filter(Boolean);
    return ctx.draft({
      summary: `Modifica prenotazione ${reservationText(r)}: ${changes.join(" · ") || "scelta del tavolo"}`,
      preview: { nome: name, data: date, ora: time, coperti: coversLabel(covers), tavolo: tables.length ? numberText(tables) : null, ...(spot ? { perche: reasonsText(spot.reasons) } : {}), note: notes, cambia: changes },
      warnings,
      writes: [{ op: "update", path: `reservations/${r.id}`, ifUpdateTime: updateTime, fields: Object.keys(fields), data: fields }, ...await roomWrites(ctx, date, spot)],
      info: { tavoloScelto: spot ? { tavolo: numberText(spot.tables), perche: spot.reasons, spostati: shifts, numeriCambiati: renamed } : null },
    });
  },

  async menu_disdetta_prepara(input, ctx) {
    const { r, updateTime, sounds } = await findReservation(ctx, input);
    const fields = {
      status: "cancelled", cancelledBy: { uid: ctx.user.uid, name: ctx.user.name }, cancelledAt: ctx.db.SERVER_TIME,
      expireAt: new Date(ctx.clock.now.getTime() + KEPT_DAYS * 86400_000),
    };
    return ctx.draft({
      summary: `Disdetta: ${reservationText(r)}${tablesOf(r).length ? ` · si libera il tavolo ${numberText(tablesOf(r))}` : ""}`,
      preview: { nome: r.name, data: r.date, ora: r.time || "", coperti: coversLabel(r.covers) },
      warnings: sounds ? [soundsWarning(input.nome, r)] : [],
      writes: [{ op: "update", path: `reservations/${r.id}`, ifUpdateTime: updateTime, fields: Object.keys(fields), data: fields }],
    });
  },
};
