// Telefono › Nuovo tavolo, o avvio di una prenotazione.
import React, { useState } from "react";
import { Map as MapIcon } from "lucide-react";
import { BackButton } from "../shared";
import { coversLabel } from "../reservationsData";
import { chosenTables, openOrderAt, tablesOf } from "../core/tables";
import { bookedAt, bookedText, newTableStep, occupiedText, peopleOf } from "../core/seating";
import { TOUCH, FONT, STATUS, TillButton, Stepper, SidePanel, SectionTitle, Field, tillInputStyle, Notice } from "../TillUi";

// Opening a table (or starting a booked one, `reservation`): a full-screen
// page. The phone has its own keyboard, so the number is typed; covers with
// +/−; it warns when that table is already open.
// If the people don't fit there, the main button leads to the floor plan to
// pick more tables (onPickOnMap); `initial`: the fields, coming back from it.
export function NewTableForm({ t, plan, openOrders, reservations = [], reservation, initial = {}, onCancel, onCreate, onPickOnMap, onGoTo, busy, error }) {
  const [tableNumber, setTableNumber] = useState(String(initial.tableNumber || reservation?.tableNumber || ""));
  const [tableName, setTableName] = useState(initial.tableName || "");
  const [adults, setAdults] = useState(initial.adults || 0);
  const [children, setChildren] = useState(initial.children || 0);
  const [notes, setNotes] = useState(initial.notes || "");
  const number = parseInt(tableNumber, 10) || 0;
  const tables = chosenTables(number, reservation, initial.joined);
  // Mentre si apre, la comanda appena creata arriva già nell'elenco: è la nostra, non un doppione.
  const alreadyOpen = busy ? null : openOrderAt(openOrders, tables);
  const booked = bookedAt(reservations, tables, reservation?.id);
  const input = tillInputStyle(t);

  const fields = { tableNumber: number, tables, tableName: tableName.trim(), adults, children, notes, joined: initial.joined };
  const step = newTableStep(plan, { number, tables, people: peopleOf(reservation?.covers || fields) });

  const open = () => { if (number && !busy && !alreadyOpen) onCreate(fields); };
  const submit = () => {
    if (step.map && !busy && !alreadyOpen) onPickOnMap(fields);
    else open();
  };

  return (
    <SidePanel
      t={t}
      sheet
      label={reservation ? `Avvia ${reservation.name || "prenotazione"}` : "Nuovo tavolo"}
      header={(
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <BackButton t={t} onClick={onCancel} label="Tavoli" />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 21, fontWeight: 700 }}>{reservation ? `Avvia ${reservation.name || "prenotazione"}` : "Nuovo tavolo"}</div>
            {reservation && <div style={{ fontSize: 14, color: t.inkSoft }}>{coversLabel(reservation.covers)}{reservation.notes ? ` · ${reservation.notes}` : ""}</div>}
          </div>
        </div>
      )}
      footer={(
        <div style={{ display: "grid", gap: 8 }}>
          {step.map && step.text && <Notice notice={{ tone: "info", text: step.text }} />}
          <TillButton t={t} variant="primary" size={60} icon={step.map ? MapIcon : undefined} disabled={(!number && !step.map) || busy || Boolean(alreadyOpen)} onClick={submit}>
            {busy ? "Apertura…" : step.map ? "Scegli i tavoli" : reservation ? "Apri comanda" : number ? `Apri tavolo ${number}` : "Apri tavolo"}
          </TillButton>
          {step.map && number > 0 && !alreadyOpen && <TillButton t={t} size={TOUCH} disabled={busy} onClick={open}>Apri solo il {number} lo stesso</TillButton>}
        </div>
      )}
    >
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ display: "grid", gap: 20, paddingTop: 4, maxWidth: 560, margin: "0 auto" }}>
        <Field t={t} label="Numero tavolo">
          <input
            type="number" min="1" inputMode="numeric" enterKeyHint="done" value={tableNumber} autoFocus={!initial.tableNumber}
            onChange={(e) => setTableNumber(e.target.value)} aria-label="Numero tavolo"
            style={{ ...input, minHeight: 64, fontSize: 30, fontWeight: 700, textAlign: "center", border: `2px solid ${t.primary}` }}
          />
        </Field>
        {alreadyOpen && (
          <div role="alert" style={{ padding: "10px 12px", borderRadius: 12, background: "#fff4e0", color: "#7a4a00", fontSize: 16, display: "grid", gap: 8 }}>
            {occupiedText(alreadyOpen, tables)}
            <button type="button" onClick={() => onGoTo(alreadyOpen.id)} className="mdp-btn" style={{
              minHeight: TOUCH, borderRadius: 10, border: "none", background: "#7a4a00", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: FONT,
            }}>Vai al tavolo {tablesOf(alreadyOpen)[0]}</button>
          </div>
        )}
        {!alreadyOpen && booked && <div role="status" style={{ fontSize: 16, fontWeight: 600, color: STATUS.waiting, lineHeight: 1.4 }}>{bookedText(booked)}</div>}
        {error && <Notice notice={{ tone: "error", text: error }} />}
        {!reservation && (
          <>
            <div style={{ display: "grid", gap: 12 }}>
              <SectionTitle t={t}>Coperti</SectionTitle>
              <Stepper t={t} label="Adulti" value={adults} onChange={setAdults} size={TOUCH} />
              <Stepper t={t} label="Bambini" value={children} onChange={setChildren} size={TOUCH} />
            </div>
            <Field t={t} label="Nome (facoltativo)">
              <input style={input} placeholder="es. Famiglia Rossi, Compleanno…" value={tableName} onChange={(e) => setTableName(e.target.value)} />
            </Field>
            <Field t={t} label="Note (allergie, richieste…)">
              <textarea aria-label="Note (allergie, richieste…)" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
                style={{ ...input, minHeight: 80, padding: "12px 14px", resize: "vertical", lineHeight: 1.4 }} />
            </Field>
          </>
        )}
      </form>
    </SidePanel>
  );
}
