// Ore, agenti e costi del lavoro sull'app, in tutto e mese per mese. Le misure vengono da `npm run ore`;
// chi sviluppa controlla e conferma ogni giornata, chi amministra vede solo
// quelle confermate (core/workLog.js).
import React, { useRef, useState } from "react";
import { Check, CheckCheck, Copy, Euro, FileUp, Minus, Pencil, Plus } from "lucide-react";
import { STATUS, SidePanel, StatusPill, TillButton, SectionTitle, Field, Notice, tillInputStyle } from "../TillUi";
import { confirmAction } from "../confirmDialog";
import { PanelHeader } from "../settings/SettingsUi";
import { dayName, Tile, Tiles } from "../staff/StaffCharts";
import { hoursText } from "../core/shifts.js";
import { BILLING_STEP, invoiceText, proposedMinutes, readWorkFile, tokensText, workByMonth, workTotals } from "../core/workLog.js";
import { dollarText } from "../core/workBilling.js";
import { confirmWorkDay, confirmWorkDays, importWorkDays, reopenWorkDay } from "../workLogData";
import { Empty, List, Page, Row } from "./HealthUi";
import WorkSummary, { EstimateRows, ModelRows, WorkTiles } from "./WorkSummary";
import BillingPage from "./BillingPage";

const monthName = (month) => new Date(`${month}-15T12:00:00`).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
const fullDay = (day) => dayName(day, { weekday: "long", day: "numeric", month: "long" });

/** Il tempo di ogni agente della giornata, con una barra per confrontarli. */
function CrewList({ t, crew }) {
  if (!crew?.length) return null;
  const longest = crew[0].minutes;
  const names = crew.map((a, i) => `${a.helper ? "Aiutante" : "Agente"} ${crew.slice(0, i + 1).filter((x) => x.helper === a.helper).length}`);
  return (
    <section aria-label="Tempo di ogni agente">
      <strong style={{ fontSize: 16 }}>Tempo di ogni agente</strong>
      <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0, display: "grid", gap: 10 }}>
        {crew.map((a, i) => (
          <li key={names[i]} style={{ fontSize: 16 }}>
            <span style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span>{names[i]}</span><strong>{hoursText(a.minutes)}</strong></span>
            <span aria-hidden="true" style={{ display: "block", height: 8, marginTop: 4, borderRadius: 4, width: `max(8px, ${(a.minutes / longest) * 100}%)`, background: t.primary, opacity: a.helper ? 0.55 : 1 }} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function DayPage({ t, d, canEdit, onBack }) {
  const [minutes, setMinutes] = useState(d.confirmed ? d.billedMinutes : proposedMinutes(d));
  const [note, setNote] = useState(d.note || "");
  const [notice, setNotice] = useState(null);
  const run = async (write) => { setNotice(null); try { await write(); return true; } catch { setNotice({ tone: "error", text: "Non salvato. Riprova." }); return false; } };
  const editing = canEdit && !d.confirmed;
  const totals = workTotals([d]);
  return (
    <SidePanel t={t} sheet label={fullDay(d.day)} header={<PanelHeader t={t} title={fullDay(d.day)} onBack={onBack} backLabel="Ore e costi" />}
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
              <span style={{ fontSize: 14, color: t.inkSoft }}>{d.estimated ? "Stimato dai lavori consegnati" : "La proposta è il tuo tempo stimato"}: {hoursText(d.minutes)}</span>
            </section>
            <Field t={t} label="Cosa hai fatto (facoltativo)" hint="Senza, nel riepilogo vanno i lavori qui sotto"><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} style={tillInputStyle(t)} /></Field>
          </>
        ) : <div style={{ fontSize: 34, fontWeight: 800 }}>{hoursText(d.billedMinutes)}</div>}
        {!editing && d.note && <p style={{ margin: 0, fontSize: 17, lineHeight: 1.45 }}>{d.note}</p>}
        {d.done?.length > 0 && <section aria-label="Lavori"><strong style={{ fontSize: 16 }}>Lavori</strong><ul style={{ margin: "8px 0 0", paddingLeft: 20, fontSize: 16, lineHeight: 1.5 }}>{d.done.map((x) => <li key={x} style={{ overflowWrap: "anywhere" }}>{x}</li>)}</ul></section>}
        {d.estimated && !editing && <p style={{ margin: 0, fontSize: 15, color: t.inkSoft }}>Giornata stimata dai lavori consegnati.</p>}
        <WorkTiles t={t} totals={totals} />
        <ModelRows t={t} models={totals.models} />
        <CrewList t={t} crew={d.crew} />
      </Page>
    </SidePanel>
  );
}

export default function HoursView({ t, work, billing, canEdit, appName }) {
  const [pricing, setPricing] = useState(false);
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
    try { await navigator.clipboard.writeText(invoiceText(month, `${appName}, ${monthName(month.month)}`, billing)); setNotice({ tone: "ok", text: "Copiato: incollalo nella fattura." }); } catch { setNotice({ tone: "error", text: "Copia non riuscita." }); }
  };
  const confirmAll = async (month) => {
    const waiting = month.days.filter((d) => !d.confirmed);
    const minutes = waiting.reduce((total, d) => total + proposedMinutes(d), 0);
    if (!(await confirmAction({ title: waiting.length === 1 ? "Confermare la giornata?" : `Confermare ${waiting.length} giornate?`, message: `Sono ${hoursText(minutes)}, con le ore proposte. Poi le vede anche il cliente; ognuna si può ancora correggere.`, confirmLabel: "Conferma" }))) return;
    try { await confirmWorkDays(waiting); setNotice({ tone: "ok", text: "Confermate." }); } catch (err) { console.error("[ore] Conferma del mese:", err); setNotice({ tone: "error", text: "Non salvato. Riprova." }); }
  };
  return (
    <Page>
      {work.length > 0 && (
        <WorkSummary t={t} totals={workTotals(work)} billing={billing}>
          {canEdit && <TillButton t={t} icon={Euro} onClick={() => setPricing(true)}>{billing ? "Cambia la tariffa" : "Scrivi la tariffa"}</TillButton>}
        </WorkSummary>
      )}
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
            <Tile t={t} label="Ore degli agenti" value={hoursText(m.totals.crewMinutes)} />
            <Tile t={t} label="Token" value={tokensText(m.totals.tokens)} note={m.totals.models.length ? `${dollarText(m.totals.cost)} di listino` : null} />
          </Tiles>
          {m.billed > 0 && <EstimateRows t={t} minutes={m.billed} cost={m.billedCost} billing={billing} />}
          {canEdit && m.waiting > 0 && <TillButton t={t} icon={CheckCheck} onClick={() => confirmAll(m)}>Conferma tutte le giornate</TillButton>}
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
      {pricing && <BillingPage t={t} billing={billing} onBack={() => setPricing(false)} />}
    </Page>
  );
}
