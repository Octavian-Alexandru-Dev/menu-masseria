// Turni previsti della settimana, giorno per giorno. Li vedono tutti (i propri
// in evidenza); li scrive chi ha staff.edit.
import React, { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import { FONT, TOUCH, ChoiceChips, Field, Notice, SidePanel, TillButton, tillInputStyle } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import { useCan } from "../usePermissions";
import { useNow, useRota } from "../useStaffHours";
import { copyRota, deleteRota, saveRota, shiftErrorText } from "../shiftsData";
import { hoursText, plannedSpan, weekOf, workDay, workedMinutes } from "../core/shifts.js";
import { shiftDay } from "../core/service.js";
import { Avatar, dayName } from "./StaffCharts";

const USUAL = [{ label: "Pranzo", from: "11:00", to: "16:00" }, { label: "Cena", from: "18:00", to: "23:30" }];

function RotaForm({ t, day, entry, people, onDone, sheet }) {
  const [uid, setUid] = useState(entry?.uid || null);
  const [time, setTime] = useState({ from: entry?.from || USUAL[1].from, to: entry?.to || USUAL[1].to });
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const person = people.find((p) => p.uid === uid) || (entry?.uid === uid ? entry : null);
  const span = plannedSpan({ day, ...time });
  const run = async (write) => { setBusy(true); try { await write(); onDone(); } catch (err) { setNotice({ tone: "error", text: shiftErrorText(err) }); setBusy(false); } };
  const input = { ...tillInputStyle(t), minWidth: 0 };
  return (
    <SidePanel t={t} sheet={sheet} label="Turno"
      header={<PanelHeader t={t} title={entry ? "Cambia il turno" : "Nuovo turno"} subtitle={dayName(day, { weekday: "long", day: "numeric", month: "long" })} onBack={onDone} backLabel="Turni" />}
      footer={<><Notice notice={notice} /><TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy || !person || !span.start || !span.end} onClick={() => run(() => saveRota(entry?.id, { uid, name: person.name, day, ...time }))}>Salva</TillButton></>}>
      <div style={{ display: "grid", gap: 18, paddingTop: 6 }}>
        <ChoiceChips t={t} label="Chi" value={uid} onChange={setUid} options={people.map((p) => ({ value: p.uid, label: p.name }))} />
        <ChoiceChips t={t} label="Turno" value={`${time.from}-${time.to}`} onChange={(v) => { const [from, to] = v.split("-"); setTime({ from, to }); }} options={USUAL.map((u) => ({ value: `${u.from}-${u.to}`, label: u.label }))} />
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
          <Field t={t} label="Dalle"><input type="time" style={input} value={time.from} onChange={(e) => setTime((x) => ({ ...x, from: e.target.value }))} /></Field>
          <Field t={t} label="Alle"><input type="time" style={input} value={time.to} onChange={(e) => setTime((x) => ({ ...x, to: e.target.value }))} /></Field>
        </div>
        {entry && <TillButton t={t} variant="danger" icon={Trash2} disabled={busy} onClick={() => run(() => deleteRota(entry.id))}>Togli il turno</TillButton>}
      </div>
    </SidePanel>
  );
}

export default function RotaView({ t, session, people, compact, openPanel, closePanel }) {
  const can = useCan();
  const edits = can("staff.edit");
  const today = workDay(useNow(60_000));
  const [week, setWeek] = useState(() => weekOf(today));
  const rota = useRota({ from: week[0], to: week[6] });
  const [notice, setNotice] = useState(null);
  const go = (delta) => { closePanel(); setNotice(null); setWeek(weekOf(shiftDay(week[0], delta))); };
  const edit = (day, entry = null) => openPanel(({ sheet }) => <RotaForm key={entry?.id || day} t={t} sheet={sheet} day={day} entry={entry} people={people} onDone={closePanel} />);
  const copy = async () => {
    try {
      const n = await copyRota(rota, (day) => shiftDay(day, 7));
      go(7);
      setNotice({ tone: "ok", text: n === 0 ? "I turni c'erano già." : `Copiati ${n} turni in questa settimana.` });
    } catch (err) { setNotice({ tone: "error", text: shiftErrorText(err) }); }
  };
  const total = (rota || []).reduce((n, r) => n + workedMinutes(plannedSpan(r)), 0);
  const arrow = (label, Icon, delta) => <TillButton t={t} size={TOUCH} aria-label={label} onClick={() => go(delta)} style={{ padding: "0 12px" }}><Icon size={20} aria-hidden="true" /></TillButton>;
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        {arrow("Settimana prima", ChevronLeft, -7)}
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>{dayName(week[0], { day: "numeric", month: "short" })} – {dayName(week[6], { day: "numeric", month: "short" })}</div>
          <div style={{ fontSize: 14, color: t.inkSoft }}>{hoursText(total)} in tutto</div>
        </div>
        {arrow("Settimana dopo", ChevronRight, 7)}
      </div>
      <Notice notice={notice} />
      <div style={{ display: "grid", gridTemplateColumns: compact ? "minmax(0, 1fr)" : "repeat(auto-fill, minmax(230px, 1fr))", gap: 10 }}>
        {week.map((day) => (
          <section key={day} aria-label={dayName(day, { weekday: "long", day: "numeric", month: "long" })} style={{ padding: 12, borderRadius: 16, border: `${day === today ? 2 : 1.5}px solid ${day === today ? t.primary : t.line}`, background: t.card }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: TOUCH }}>
              <span style={{ fontSize: 17, fontWeight: 700, textTransform: "capitalize" }}>{dayName(day, { weekday: "long", day: "numeric" })}{day === today ? " · oggi" : ""}</span>
              {edits && <TillButton t={t} size={TOUCH} icon={Plus} aria-label={`Aggiungi un turno: ${dayName(day, { weekday: "long" })}`} onClick={() => edit(day)} style={{ padding: "0 12px" }}>Turno</TillButton>}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 6, marginTop: 6 }}>
              {(rota || []).filter((r) => r.day === day).sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name)).map((r) => {
                const mine = r.uid === session.user.uid;
                const Row = edits ? "button" : "div";
                return (
                  <Row key={r.id} {...(edits ? { type: "button", className: "mdp-btn", onClick: () => edit(day, r) } : {})} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 52, padding: "6px 10px", borderRadius: 12, boxSizing: "border-box", border: `1.5px solid ${mine ? t.primary : "transparent"}`, background: t.bgAlt === t.card ? t.bg : t.bgAlt, color: t.ink, fontFamily: FONT, textAlign: "left", cursor: edits ? "pointer" : "default" }}>
                    <Avatar t={t} name={r.name} size={34} />
                    <span style={{ flex: 1, minWidth: 0, display: "flex", flexWrap: "wrap", justifyContent: "space-between", columnGap: 10 }}>
                      <span style={{ fontSize: 16, fontWeight: 600 }}>{r.name}{mine ? " (tu)" : ""}</span>
                      <span style={{ fontSize: 15, whiteSpace: "nowrap" }}>{r.from} – {r.to}</span>
                    </span>
                  </Row>
                );
              })}
              {rota && !rota.some((r) => r.day === day) && <span style={{ fontSize: 15, color: t.inkSoft }}>Nessuno</span>}
            </div>
          </section>
        ))}
      </div>
      {edits && rota?.length > 0 && <TillButton t={t} icon={Copy} onClick={copy}>Copia nella settimana dopo</TillButton>}
    </>
  );
}
