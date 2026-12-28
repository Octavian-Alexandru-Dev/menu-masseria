import React, { useState, useEffect } from "react";
import { Printer, Check } from "lucide-react";
import { TillButton, SidePanel, SectionTitle, SwitchRow, Segmented, Notice, Stepper, ToggleGroup, PrintStatusLine } from "../TillUi";
import { WEEKDAYS, subscribeHaccpPrint, saveHaccpPrint, nextPrintAt, describePrintAt } from "../haccpPrint";
import { enqueueHaccpStatusPrint } from "../printJobs";
import { usePrintJob } from "../usePrintJob";
import { PanelHeader } from "./SettingsUi";

const MINUTES = [0, 15, 30, 45].map((m) => ({ value: m, label: `:${String(m).padStart(2, "0")}` }));

const sameDays = (a, b) => [...a].sort().join() === [...b].sort().join();

// The till's HACCP status ticket (haccpPrint.js, haccpStatus.js): on/off,
// days and time of the automatic print, and "Stampa ora". Same page on the
// till and on phones; the time is set with touch controls (no keyboard).
export default function HaccpPrintPanel({ t, onBack, sheet }) {
  const [config, setConfig] = useState(null);
  const [values, setValues] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const printer = usePrintJob(enqueueHaccpStatusPrint);

  useEffect(() => subscribeHaccpPrint((c) => {
    setConfig(c);
    setValues((v) => v || c);
  }, (err) => {
    console.error("[menu] Lettura stampa HACCP fallita:", err);
    setNotice({ tone: "error", text: "Impossibile leggere le impostazioni della stampa HACCP." });
  }), []);

  const set = (key) => (value) => { setNotice(null); setValues((v) => ({ ...v, [key]: value })); };
  const [hour, minute] = values ? values.time.split(":").map(Number) : [11, 30];
  const setTime = (h, m) => set("time")(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
  const changed = values && config && (values.enabled !== config.enabled || values.time !== config.time || !sameDays(values.days, config.days));
  const next = config ? nextPrintAt(config, new Date()) : null;

  const save = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await saveHaccpPrint(values);
      setNotice({ tone: "ok", text: "Salvato." });
    } catch (err) {
      console.error("[menu] Salvataggio stampa HACCP fallito:", err);
      setNotice({ tone: "error", text: err?.code === "permission-denied" ? "Solo un amministratore può cambiare la stampa HACCP." : "Salvataggio non riuscito. Verifica la connessione e riprova." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Stampa stato HACCP"
      header={<PanelHeader t={t} title="Stampa stato HACCP" subtitle="Scontrino dei registri alla cassa" onBack={onBack} />}
      footer={(
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy || !changed} onClick={save}>
            {busy ? "Salvataggio…" : "Salva"}
          </TillButton>
        </>
      )}>
      {!values ? (
        <div style={{ color: t.inkSoft, fontSize: 16, paddingTop: 6 }}>Caricamento…</div>
      ) : (
        <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
          <SwitchRow t={t} label="Stampa automatica" checked={values.enabled} onChange={set("enabled")}
            description="Nei giorni e all'ora scelti la cassa stampa lo stato dei registri HACCP: cosa è stato compilato, cosa manca, gli ultimi 30 giorni. Se a quell'ora è spenta, lo stampa appena si accende, una volta sola." />
          <SectionTitle t={t}>Giorni</SectionTitle>
          <ToggleGroup t={t} label="Giorni" options={WEEKDAYS} values={values.days} onChange={set("days")} />
          <SectionTitle t={t}>Ora</SectionTitle>
          <Stepper t={t} label="Ora" value={hour} min={0} onChange={(h) => setTime(Math.min(23, h), minute)} />
          <div style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Minuti</span>
            <Segmented t={t} label="Minuti" value={minute} onChange={(m) => setTime(hour, m)} options={MINUTES} />
          </div>
          <div data-testid="haccp-next-print" style={{ fontSize: 16, lineHeight: 1.4 }}>
            {next ? <>Prossima stampa: <strong>{describePrintAt(next)}</strong></> : "Nessuna stampa automatica."}
            {changed && <span style={{ color: t.inkSoft }}> (le modifiche valgono dopo «Salva»)</span>}
          </div>
          <SectionTitle t={t}>Adesso</SectionTitle>
          <TillButton t={t} icon={Printer} disabled={printer.busy} onClick={() => printer.print()}>
            {printer.failed ? "Riprova stampa" : "Stampa ora"}
          </TillButton>
          <PrintStatusLine status={printer.status} label="Stato stampa HACCP" />
          <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>
            La cassa legge i registri dell'HACCP: nell'HACCP il suo account deve avere il ruolo «cassa» (sola lettura).
            L'anteprima dello scontrino è nell'app HACCP, in «Scontrino stato HACCP».
          </div>
        </div>
      )}
    </SidePanel>
  );
}
