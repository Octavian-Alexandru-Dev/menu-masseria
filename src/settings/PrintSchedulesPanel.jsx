// Stampe automatiche (core/printSchedules.js): l'elenco e, toccandone una, la
// sua pagina. Le segue la cassa (usePrintSchedules.js), qui si scelgono.
import React, { useEffect, useState } from "react";
import { AlarmClock, Plus, Trash2 } from "lucide-react";
import { MAX_SCHEDULES, newSchedule, parseSchedule, parseTasks, scheduleText } from "../core/printSchedules";
import { REPORTS } from "../core/dailyReports";
import { describePrintAt, nextRun } from "../core/printTimes";
import { printerOptions } from "../core/printers";
import { subscribePrintSchedules, savePrintSchedule, removePrintSchedule } from "../printSchedulesData";
import { subscribePrinters } from "../printersData";
import { enqueueReportPrint } from "../printJobs";
import { confirmAction } from "../confirmDialog";
import { ChoiceChips, Field, Notice, SectionTitle, SidePanel, SwitchRow, TillButton, tillInputStyle } from "../TillUi";
import { HubRow, PanelHeader, SaveFooter, saveRemotely, useSaver } from "./SettingsUi";
import PrintNow from "./PrintNow";
import PrintTiming from "./PrintTiming";

const TITLE = "Stampe automatiche";

function ScheduleForm({ t, sheet, initial, saved, printers, onBack }) {
  const [form, setForm] = useState(() => ({ ...initial, tasksText: initial.tasks.join("\n") }));
  const saver = useSaver(saveRemotely);
  const set = (key) => (value) => { saver.setNotice(null); setForm((f) => ({ ...f, [key]: value })); };
  const { tasksText, ...rest } = form;
  const draft = { ...rest, tasks: parseTasks(tasksText) };
  const same = (a, b) => JSON.stringify({ ...a, since: 0, days: [...a.days].sort() }) === JSON.stringify({ ...b, since: 0, days: [...b.days].sort() });
  const changed = !saved || !same(draft, saved);
  const next = saved && nextRun(saved);
  const toggle = (key) => (on) => set("reports")(REPORTS.map((r) => r.key).filter((k) => (k === key ? on : form.reports.includes(k))));

  const save = () => {
    const { error, value } = parseSchedule(draft, saved);
    if (error) saver.setNotice({ tone: "error", text: error });
    else saver.run(() => savePrintSchedule(value), "Salvato.");
  };
  const remove = async () => {
    const ok = await confirmAction({ title: `Togliere «${saved.name}»?`, message: "La cassa non la stamperà più.", confirmLabel: "Togli" });
    if (ok && await saver.run(() => removePrintSchedule(saved.id))) onBack();
  };

  return (
    <SidePanel t={t} sheet={sheet} label={saved ? saved.name : "Nuova stampa automatica"}
      header={<PanelHeader t={t} title={saved ? saved.name : "Nuova stampa"} onBack={onBack} backLabel="Elenco" />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} disabled={!changed} />}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <SwitchRow t={t} label="Attiva" checked={form.enabled} onChange={set("enabled")}
          description="Se a quell'ora la cassa è spenta, stampa appena si accende, una volta sola." />
        <Field t={t} label="Nome"><input aria-label="Nome della stampa" value={form.name} maxLength={40} onChange={(e) => set("name")(e.target.value)} style={tillInputStyle(t)} /></Field>
        <PrintTiming t={t} days={form.days} time={form.time} onDays={set("days")} onTime={set("time")} />
        <SectionTitle t={t}>Cosa stampa</SectionTitle>
        {REPORTS.map((r) => <SwitchRow key={r.key} t={t} label={r.label} description={r.description} checked={form.reports.includes(r.key)} onChange={toggle(r.key)} />)}
        {form.reports.includes("tasks") && (
          <Field t={t} label="Le cose da fare" hint="Una per riga.">
            <textarea aria-label="Le cose da fare" value={tasksText} rows={6} onChange={(e) => set("tasksText")(e.target.value)} placeholder={"es. Accendere il camino\nControllare i bagni"} style={{ ...tillInputStyle(t), padding: 14, resize: "vertical", lineHeight: 1.5 }} />
          </Field>
        )}
        {printers.length > 0 && (
          <>
            <SectionTitle t={t}>Su quale stampante</SectionTitle>
            <ChoiceChips t={t} label="Su quale stampante" options={printerOptions(printers)} value={printers.some((p) => p.id === form.printerId) ? form.printerId : ""} onChange={set("printerId")} />
          </>
        )}
        {saved && (
          <>
            <div data-testid="next-print" style={{ fontSize: 16, lineHeight: 1.4 }}>
              {next ? <>Prossima stampa: <strong>{describePrintAt(next)}</strong></> : "Nessuna stampa in programma."}
              {changed && <span style={{ color: t.inkSoft }}> (le modifiche valgono dopo «Salva»)</span>}
            </div>
            <PrintNow key={JSON.stringify(saved)} t={t} enqueue={enqueueReportPrint} item={saved} label="Stampa ora" statusLabel="Stato della stampa" disabled={changed} />
            <TillButton t={t} variant="danger" icon={Trash2} onClick={remove}>Togli</TillButton>
          </>
        )}
      </div>
    </SidePanel>
  );
}

export default function PrintSchedulesPanel({ t, onBack, sheet }) {
  const [schedules, setSchedules] = useState(null);
  const [printers, setPrinters] = useState([]);
  const [open, setOpen] = useState(null); // quella aperta: com'era aprendola
  const [notice, setNotice] = useState(null);
  useEffect(() => subscribePrintSchedules(setSchedules, (err) => {
    console.error("[impostazioni] Stampe automatiche non lette:", err);
    setNotice({ tone: "error", text: "Impossibile leggere le stampe automatiche." });
  }), []);
  useEffect(() => subscribePrinters(setPrinters, (err) => console.error("[impostazioni] Stampanti non lette:", err)), []);

  if (open) {
    return <ScheduleForm key={open.id} t={t} sheet={sheet} initial={open} saved={schedules.find((s) => s.id === open.id) || null} printers={printers} onBack={() => setOpen(null)} />;
  }
  return (
    <SidePanel t={t} sheet={sheet} label={TITLE} header={<PanelHeader t={t} title={TITLE} onBack={onBack} />}
      footer={(
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Plus} disabled={!schedules || schedules.length >= MAX_SCHEDULES} onClick={() => setOpen(newSchedule(`${Date.now()}`))}>Aggiungi stampa</TillButton>
        </>
      )}>
      <div style={{ display: "grid", gap: 12, paddingTop: 6 }}>
        <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
          La cassa stampa da sola quello che serve, nei giorni e all'ora scelti: prenotazioni, calendario del mese, sala, preparazioni, pulizie, cose da fare.
        </div>
        {!schedules && !notice && <div style={{ color: t.inkSoft, fontSize: 16 }}>Caricamento…</div>}
        {schedules?.length === 0 && <div style={{ fontSize: 17, fontWeight: 600 }}>Nessuna stampa automatica.</div>}
        {schedules?.map((s) => <HubRow key={s.id} t={t} icon={AlarmClock} label={s.name} description={scheduleText(s)} badge={s.enabled ? null : "Spenta"} onClick={() => setOpen(s)} />)}
      </div>
    </SidePanel>
  );
}
