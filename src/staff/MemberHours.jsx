// Le ore di una persona, turno per turno: si correggono e si aggiungono qui
// (chi ha staff.edit). Un'uscita dimenticata si chiude correggendo il turno.
import React, { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { FONT, STATUS, TOUCH, Field, Notice, SidePanel, StatusPill, TillButton, tillInputStyle } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import { confirmAction } from "../confirmDialog";
import { useCan } from "../usePermissions";
import { useNow, usePay, useShifts } from "../useStaffHours";
import { deleteShift, saveShift, shiftErrorText } from "../shiftsData";
import { buildShift, costCents, hoursText, timeText, toDate, workDay, workedMinutes } from "../core/shifts.js";
import { dayKeyOf, shiftDay } from "../core/service.js";
import { dayName, euro } from "./StaffCharts";

// Come è nata l'entrata, quando non è un tocco normale. Una nuova è una voce qui.
const SOURCE_PILLS = {
  manual: { label: "A mano", color: STATUS.info },
  wifi: { label: "Da sola", color: STATUS.ok },
  phone: { label: "Ora proposta dal telefono", color: STATUS.waiting },
};

export function ShiftForm({ t, person, shift = null, onDone, sheet }) {
  const [form, setForm] = useState(() => ({
    day: shift?.day || workDay(new Date()), from: shift ? timeText(shift.start) : "18:00", to: shift ? timeText(shift.end) : "23:30", breakMinutes: String(shift?.breakMinutes || 0), note: shift?.note || "",
  }));
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const built = buildShift({ uid: person.uid, name: person.name, ...form });
  const run = async (write) => {
    setBusy(true); setNotice(null);
    try { await write(); onDone(); } catch (err) { setNotice({ tone: "error", text: shiftErrorText(err) }); setBusy(false); }
  };
  const remove = async () => {
    if (await confirmAction({ title: "Eliminare questo turno?", message: `${dayName(shift.day)}, ${hoursText(workedMinutes(shift))}: non si può annullare.`, confirmLabel: "Elimina", danger: true })) await run(() => deleteShift(shift.id));
  };
  const input = { ...tillInputStyle(t), minWidth: 0 };
  return (
    <SidePanel t={t} sheet={sheet} label={shift ? "Correggi il turno" : "Aggiungi ore"}
      header={<PanelHeader t={t} title={shift ? "Correggi il turno" : "Aggiungi ore"} subtitle={person.name} onBack={onDone} backLabel="Indietro" />}
      footer={<>
        <Notice notice={notice || (built.error ? { tone: "error", text: built.error } : null)} />
        <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy || Boolean(built.error)} onClick={() => run(() => saveShift(shift?.id, built.shift))}>Salva{built.shift ? ` · ${hoursText(workedMinutes(built.shift))}` : ""}</TillButton>
      </>}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <Field t={t} label="Giorno"><input type="date" style={input} value={form.day} onChange={set("day")} /></Field>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
          <Field t={t} label="Entrata"><input type="time" style={input} value={form.from} onChange={set("from")} /></Field>
          <Field t={t} label="Uscita"><input type="time" style={input} value={form.to} onChange={set("to")} /></Field>
        </div>
        <Field t={t} label="Pausa (minuti)"><input inputMode="numeric" style={input} value={form.breakMinutes} onChange={(e) => setForm((f) => ({ ...f, breakMinutes: e.target.value.replace(/\D/g, "").slice(0, 3) }))} /></Field>
        <Field t={t} label="Nota"><input style={input} maxLength={200} value={form.note} onChange={set("note")} placeholder="es. uscita dimenticata" /></Field>
        {shift && <TillButton t={t} variant="danger" icon={Trash2} disabled={busy} onClick={remove}>Elimina il turno</TillButton>}
      </div>
    </SidePanel>
  );
}

export default function MemberHours({ t, person, onBack, sheet }) {
  const can = useCan();
  const now = useNow(60_000);
  const [month, setMonth] = useState(() => dayKeyOf(new Date()).slice(0, 7));
  const [editing, setEditing] = useState(null); // turno | "new"
  const next = shiftDay(`${month}-28`, 7).slice(0, 7);
  const shifts = useShifts({ from: `${month}-01`, to: `${month}-31`, uid: person.uid });
  const pay = usePay(can("staff.pay"));
  if (editing) return <ShiftForm t={t} sheet={sheet} person={person} shift={editing === "new" ? null : editing} onDone={() => setEditing(null)} />;
  const list = [...(shifts || [])].sort((a, b) => toDate(b.start) - toDate(a.start));
  const minutes = list.reduce((n, s) => n + workedMinutes(s), 0);
  const arrow = (label, Icon, to) => <TillButton t={t} size={TOUCH} aria-label={label} disabled={to > dayKeyOf(now).slice(0, 7)} onClick={() => setMonth(to)} style={{ padding: "0 12px" }}><Icon size={20} aria-hidden="true" /></TillButton>;
  return (
    <SidePanel t={t} sheet={sheet} label={`Ore di ${person.name}`}
      header={<PanelHeader t={t} title={person.name} subtitle="Le ore, turno per turno" onBack={onBack} backLabel="Indietro" />}
      footer={can("staff.edit") && <TillButton t={t} variant="primary" size={60} icon={Plus} onClick={() => setEditing("new")}>Aggiungi ore</TillButton>}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "space-between", paddingTop: 6 }}>
        {arrow("Mese prima", ChevronLeft, shiftDay(`${month}-01`, -1).slice(0, 7))}
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 16, fontWeight: 600, textTransform: "capitalize", color: t.inkSoft }}>{dayName(`${month}-01`, { month: "long", year: "numeric" })}</div>
          <div style={{ fontSize: 28, fontWeight: 800 }}>{hoursText(minutes)}</div>
          {pay[person.uid] > 0 && <div style={{ fontSize: 15, color: t.inkSoft }}>{euro(costCents(minutes, pay[person.uid]))}</div>}
        </div>
        {arrow("Mese dopo", ChevronRight, next)}
      </div>
      {shifts && list.length === 0 && <div style={{ padding: "20px 0", fontSize: 16, color: t.inkSoft, textAlign: "center" }}>Nessun turno in questo mese.</div>}
      <div role="list" aria-label="Turni fatti" style={{ marginTop: 12 }}>
        {list.map((s) => {
          const inner = (
            <>
              <span style={{ width: 62, fontSize: 15, fontWeight: 600, textTransform: "capitalize", color: t.inkSoft }}>{dayName(s.day)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{timeText(s.start)} – {timeText(s.end)}</span>
                {(s.note || s.breakMinutes > 0) && <span style={{ display: "block", fontSize: 14, color: t.inkSoft }}>{[s.breakMinutes > 0 && `pausa ${s.breakMinutes} min`, s.note].filter(Boolean).join(" · ")}</span>}
              </span>
              {SOURCE_PILLS[s.source] && <StatusPill color={SOURCE_PILLS[s.source].color}>{SOURCE_PILLS[s.source].label}</StatusPill>}
              <span style={{ fontSize: 17, fontWeight: 700, whiteSpace: "nowrap" }}>{hoursText(workedMinutes(s))}</span>
              {can("staff.edit") && <Pencil size={18} color={t.inkSoft} aria-hidden="true" />}
            </>
          );
          const row = { display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 60, padding: "8px 0", border: "none", borderTop: `1px solid ${t.line}`, background: "none", color: t.ink, fontFamily: FONT, textAlign: "left" };
          return <div role="listitem" key={s.id}>{can("staff.edit") ? <button type="button" className="mdp-btn" onClick={() => setEditing(s)} style={{ ...row, cursor: "pointer" }}>{inner}</button> : <div style={row}>{inner}</div>}</div>;
        })}
      </div>
    </SidePanel>
  );
}
