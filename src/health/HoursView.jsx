// Le ore di lavoro sull'app, mese per mese. Le misure vengono da `npm run ore`;
// chi sviluppa controlla e conferma ogni giornata, chi amministra vede solo
// quelle confermate (core/workLog.js).
import React, { useRef, useState } from "react";
import { Check, Copy, FileUp, Minus, Pencil, Plus } from "lucide-react";
import { STATUS, SidePanel, StatusPill, TillButton, SectionTitle, Field, Notice, tillInputStyle } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import { dayName, Tile, Tiles } from "../staff/StaffCharts";
import { hoursText } from "../core/shifts.js";
import { BILLING_STEP, invoiceText, proposedMinutes, readWorkFile, tokensText, workByMonth } from "../core/workLog.js";
import { confirmWorkDay, importWorkDays, reopenWorkDay } from "../workLogData";
import { Empty, List, Page, Row } from "./HealthUi";

const monthName = (month) => new Date(`${month}-15T12:00:00`).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
const fullDay = (day) => dayName(day, { weekday: "long", day: "numeric", month: "long" });
const tokens = (d) => (d.tokens?.input || 0) + (d.tokens?.output || 0) + (d.tokens?.cache || 0);

function DayPage({ t, d, canEdit, onBack }) {
  const [minutes, setMinutes] = useState(d.confirmed ? d.billedMinutes : proposedMinutes(d));
  const [note, setNote] = useState(d.note || "");
  const [notice, setNotice] = useState(null);
  const run = async (write) => { setNotice(null); try { await write(); return true; } catch { setNotice({ tone: "error", text: "Non salvato. Riprova." }); return false; } };
  const editing = canEdit && !d.confirmed;
  return (
    <SidePanel t={t} sheet label={fullDay(d.day)} header={<PanelHeader t={t} title={fullDay(d.day)} onBack={onBack} backLabel="Ore" />}
      footer={canEdit && (
        <>
          <Notice notice={notice} />
          {editing
            ? <TillButton t={t} variant="primary" size={60} icon={Check} onClick={async () => { if (await run(() => confirmWorkDay(d.day, { billedMinutes: minutes, note }))) onBack(); }}>Conferma {hoursText(minutes)}</TillButton>
            : <TillButton t={t} size={60} icon={Pencil} onClick={() => run(() => reopenWorkDay(d.day))}>Correggi</TillButton>}
        </>
      )}>
      <Page>
        {editing ? (
          <>
            <section aria-label="Ore da fatturare" style={{ display: "grid", gap: 10 }}>
              <SectionTitle t={t}>Ore da fatturare</SectionTitle>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <TillButton t={t} icon={Minus} aria-label="Un quarto d'ora in meno" disabled={minutes <= 0} onClick={() => setMinutes((m) => Math.max(0, m - BILLING_STEP))} />
                <output style={{ flex: 1, textAlign: "center", fontSize: 28, fontWeight: 800 }}>{hoursText(minutes)}</output>
                <TillButton t={t} icon={Plus} aria-label="Un quarto d'ora in più" onClick={() => setMinutes((m) => m + BILLING_STEP)} />
              </div>
              <span style={{ fontSize: 14, color: t.inkSoft }}>La proposta è il tuo tempo stimato: {hoursText(d.minutes)}</span>
            </section>
            <Field t={t} label="Cosa hai fatto (facoltativo)" hint="Senza, nel riepilogo vanno i lavori qui sotto"><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} style={tillInputStyle(t)} /></Field>
          </>
        ) : <div style={{ fontSize: 34, fontWeight: 800 }}>{hoursText(d.billedMinutes)}</div>}
        {!editing && d.note && <p style={{ margin: 0, fontSize: 17, lineHeight: 1.45 }}>{d.note}</p>}
        {d.done?.length > 0 && <section aria-label="Lavori"><strong style={{ fontSize: 16 }}>Lavori</strong><ul style={{ margin: "8px 0 0", paddingLeft: 20, fontSize: 16, lineHeight: 1.5 }}>{d.done.map((x) => <li key={x} style={{ overflowWrap: "anywhere" }}>{x}</li>)}</ul></section>}
        <Tiles>
          <Tile t={t} label="Lavoro di Claude" value={hoursText(d.agentMinutes)} note="Anche mentre nessuno guarda" />
          <Tile t={t} label="Conversazioni" value={d.sessions} />
          <Tile t={t} label="Token" value={tokensText(tokens(d))} note={`${tokensText(d.tokens?.output || 0)} scritti`} />
        </Tiles>
      </Page>
    </SidePanel>
  );
}

export default function HoursView({ t, work, canEdit, appName }) {
  const [openDay, setOpenDay] = useState(null);
  const [notice, setNotice] = useState(null);
  const input = useRef(null);
  const months = workByMonth(work);
  const current = work.find((d) => d.day === openDay);
  const load = async (file) => {
    if (!file) return;
    const { days, error } = readWorkFile(await file.text());
    if (error) { setNotice({ tone: "error", text: error }); return; }
    try {
      const n = await importWorkDays(days, work);
      setNotice({ tone: "ok", text: `${n === 1 ? "1 giornata caricata" : `${n} giornate caricate`}. Aprile e conferma le ore.` });
    } catch { setNotice({ tone: "error", text: "Non caricate. Riprova." }); }
  };
  const copy = async (month) => {
    try { await navigator.clipboard.writeText(invoiceText(month, `${appName}, ${monthName(month.month)}`)); setNotice({ tone: "ok", text: "Copiato: incollalo nella fattura." }); } catch { setNotice({ tone: "error", text: "Copia non riuscita." }); }
  };
  return (
    <Page>
      {canEdit && (
        <>
          <input ref={input} type="file" accept="application/json,.json" aria-label="File delle ore" hidden onChange={(e) => { load(e.target.files[0]); e.target.value = ""; }} />
          <TillButton t={t} icon={FileUp} onClick={() => input.current.click()}>Carica le ore dal computer</TillButton>
        </>
      )}
      <Notice notice={notice} />
      {months.length === 0 && <Empty t={t}>{canEdit ? "Sul computer lancia «npm run ore», poi carica qui il file." : "Ancora nessuna giornata confermata."}</Empty>}
      {months.map((m) => (
        <section key={m.month} aria-label={monthName(m.month)} style={{ display: "grid", gap: 12 }}>
          <h3 style={{ margin: "8px 0 0", fontSize: 20, textTransform: "capitalize" }}>{monthName(m.month)}</h3>
          <Tiles>
            <Tile t={t} label="Ore confermate" value={hoursText(m.billed)} note={canEdit && m.waiting > 0 ? `${m.waiting} da confermare` : null} />
            <Tile t={t} label="Lavoro di Claude" value={hoursText(m.agentMinutes)} />
            <Tile t={t} label="Conversazioni" value={m.sessions} note={`${tokensText(m.tokens)} di token`} />
          </Tiles>
          {m.billed > 0 && <TillButton t={t} icon={Copy} onClick={() => copy(m)}>Copia il riepilogo del mese</TillButton>}
          <List label={`Giornate di ${monthName(m.month)}`}>
            {m.days.map((d) => (
              <Row key={d.day} t={t} title={fullDay(d.day)} detail={d.note || d.done?.[0] || "Nessun lavoro registrato"} onClick={() => setOpenDay(d.day)}
                status={d.confirmed ? <StatusPill color={STATUS.ok}>{hoursText(d.billedMinutes)}</StatusPill> : <StatusPill color={STATUS.waiting}>Da confermare · {hoursText(proposedMinutes(d))}</StatusPill>} />
            ))}
          </List>
        </section>
      ))}
      {current && <DayPage key={current.day} t={t} d={current} canEdit={canEdit} onBack={() => setOpenDay(null)} />}
    </Page>
  );
}
