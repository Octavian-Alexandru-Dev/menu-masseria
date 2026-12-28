import React, { useState, useEffect } from "react";
import { Printer, Check } from "lucide-react";
import { TillButton, SidePanel, SectionTitle, SwitchRow, Notice, PrintStatusLine } from "../TillUi";
import { subscribeHaccpPrint, saveHaccpPrint, nextPrintAt, describePrintAt } from "../haccpPrint";
import { enqueueHaccpStatusPrint } from "../printJobs";
import { usePrintJob } from "../usePrintJob";
import { PanelHeader } from "./SettingsUi";
import PrintTiming from "./PrintTiming";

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
          <PrintTiming t={t} days={values.days} time={values.time} onDays={set("days")} onTime={set("time")} />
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
