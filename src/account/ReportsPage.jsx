// Profilo › Riassunti: la giornata e la settimana, da leggere, mandare a
// qualcuno o ricevere per email (core/emailReports.js).
import React, { useCallback, useEffect, useState } from "react";
import { Mail, Newspaper, Send } from "lucide-react";
import { Field, Notice, SidePanel, SwitchRow, TillButton, tillInputStyle } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import { CONTACT_AVAILABLE, chooseReport, loadReports, readReport } from "../accountData";
import { reportText } from "../core/emailReports.js";
import { shareText } from "../shareText";

function Report({ t, report, byEmail, onChange }) {
  const [content, setContent] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async (work) => {
    setBusy(true); setNotice(null);
    try { await work(); } catch (err) { setNotice({ tone: "error", text: err.message }); }
    setBusy(false);
  };
  const choose = (time) => run(async () => { await chooseReport(report.id, time); onChange(report.id, time); });
  return (
    <section aria-label={report.name} style={{ display: "grid", gap: 12, padding: 16, borderRadius: 16, border: `1.5px solid ${t.line}`, background: t.card }}>
      <div>
        <div style={{ fontSize: 19, fontWeight: 700 }}>{content?.title || report.name}</div>
        {!content && <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.4, marginTop: 2 }}>{report.when}</div>}
      </div>
      {content
        ? <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8, fontSize: 17, lineHeight: 1.45 }}>{content.lines.map((line) => <li key={line}>{line}</li>)}</ul>
        : <TillButton t={t} variant="primary" icon={Newspaper} disabled={busy} onClick={() => run(async () => setContent(await readReport(report.id)))}>{busy ? "Un attimo…" : "Leggi"}</TillButton>}
      {content && <TillButton t={t} variant="primary" icon={Send} onClick={() => shareText(reportText(content))}>Manda a qualcuno</TillButton>}
      {byEmail && <SwitchRow t={t} label="Ricevilo per email" checked={Boolean(report.time)} disabled={busy} onChange={(on) => choose(on ? report.proposed : null)} />}
      {byEmail && report.time && <Field t={t} label="A che ora"><input type="time" step="900" style={tillInputStyle(t)} defaultValue={report.time} onBlur={(e) => { if (e.target.value && e.target.value !== report.time) choose(e.target.value); }} /></Field>}
      <Notice notice={notice} />
    </section>
  );
}

export default function ReportsPage({ t, backLabel, onBack, onAccount }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => { setError(null); loadReports().then(setData, (err) => setError(err.message)); }, []);
  useEffect(load, [load]);
  const change = (id, time) => setData((d) => ({ ...d, reports: d.reports.map((r) => (r.id === id ? { ...r, time } : r)) }));
  const mail = CONTACT_AVAILABLE && data?.active;
  return (
    <SidePanel t={t} sheet label="Riassunti" header={<PanelHeader t={t} title="Riassunti" onBack={onBack} backLabel={backLabel} />}>
      <div style={{ display: "grid", gap: 14, paddingTop: 6 }}>
        {!data && !error && <div style={{ fontSize: 16, color: t.inkSoft }}>Caricamento…</div>}
        {error && <><Notice notice={{ tone: "error", text: error }} /><TillButton t={t} onClick={load}>Riprova</TillButton></>}
        {data?.reports.length === 0 && <div style={{ fontSize: 16, color: t.inkSoft }}>Per ora non c'è nessun riassunto per te.</div>}
        {data?.reports.map((r) => <Report key={r.id} t={t} report={r} byEmail={mail && Boolean(data.email)} onChange={change} />)}
        {mail && !data.email && data.reports.length > 0 && <TillButton t={t} icon={Mail} onClick={onAccount}>Aggiungi la tua email per riceverli da soli</TillButton>}
      </div>
    </SidePanel>
  );
}
