// Le stampanti del locale (core/printers.js): quella della cassa, sempre, e le
// altre registrate qui, ognuna con quello che deve uscirne.
import React, { useEffect, useState } from "react";
import { Plus, Printer, Search, Trash2 } from "lucide-react";
import { DEFAULT_PORT, MAX_PRINTERS, PRINT_KINDS, TILL_PRINTER, parsePrinter, printsAtTill, printsText } from "../core/printers";
import { subscribePrinters, savePrinter, removePrinter } from "../printersData";
import { enqueuePrinterTest } from "../printJobs";
import { getDesktopBridge } from "../desktop";
import { confirmAction } from "../confirmDialog";
import { Field, Notice, SectionTitle, SidePanel, TillButton, ToggleGroup, tillInputStyle } from "../TillUi";
import { HubRow, PanelHeader, SaveFooter, saveRemotely, useSaver } from "./SettingsUi";
import PrintNow from "./PrintNow";

const TITLE = "Stampanti";
const KIND_OPTIONS = PRINT_KINDS.map((k) => ({ value: k.key, label: k.label }));

/** Cerca le stampanti accese nella rete: lo sa fare solo il programma della cassa. */
function PrinterSearch({ t, onPick }) {
  const bridge = getDesktopBridge();
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (typeof bridge?.discoverPrinters !== "function") {
    return <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>{bridge ? "Per cercarla in automatico il programma della cassa va aggiornato." : "Per cercarla in automatico apri questa pagina alla cassa."} L'indirizzo si legge anche sul foglio di prova che la stampante stampa da sola.</div>;
  }
  const search = async () => {
    setBusy(true);
    setError(null);
    try { setFound((await bridge.discoverPrinters()).filter((p) => !p.till)); } catch (err) { setError(err?.message || String(err)); } finally { setBusy(false); }
  };
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <TillButton t={t} icon={Search} disabled={busy} onClick={search}>{busy ? "Cerco…" : "Cerca nella rete"}</TillButton>
      <Notice notice={error && { tone: "error", text: `Ricerca non riuscita: ${error}` }} />
      {found?.length === 0 && <div role="status" style={{ fontSize: 15, color: t.inkSoft }}>Nessun'altra stampante trovata: è accesa e collegata alla rete?</div>}
      {found?.map((p) => <HubRow key={`${p.host}:${p.port}`} t={t} icon={Printer} label={p.model || "Stampante"} description={p.host} onClick={() => onPick(p)} />)}
    </div>
  );
}

function PrinterForm({ t, sheet, initial, saved, others, onBack }) {
  const [form, setForm] = useState(() => ({ ...initial, port: String(initial.port) }));
  const saver = useSaver(saveRemotely);
  const put = (fields) => { saver.setNotice(null); setForm((f) => ({ ...f, ...fields })); };
  const changed = !saved || ["name", "host"].some((k) => form[k].trim() !== saved[k]) || Number(form.port) !== saved.port || [...form.prints].sort().join() !== [...saved.prints].sort().join();
  const save = () => {
    const { error, value } = parsePrinter(form, others);
    if (error) saver.setNotice({ tone: "error", text: error });
    else saver.run(() => savePrinter(value), "Salvato.");
  };
  const remove = async () => {
    const ok = await confirmAction({ title: `Togliere «${saved.name}»?`, message: "Quello che stampava uscirà dalla stampante della cassa.", confirmLabel: "Togli" });
    if (ok && await saver.run(() => removePrinter(saved.id))) onBack();
  };
  return (
    <SidePanel t={t} sheet={sheet} label={saved ? saved.name : "Nuova stampante"}
      header={<PanelHeader t={t} title={saved ? saved.name : "Nuova stampante"} onBack={onBack} backLabel="Elenco" />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} disabled={!changed} />}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <Field t={t} label="Nome"><input aria-label="Nome della stampante" value={form.name} maxLength={24} placeholder="es. Cucina" onChange={(e) => put({ name: e.target.value })} style={tillInputStyle(t)} /></Field>
        <PrinterSearch t={t} onPick={(p) => put({ host: p.host, port: String(p.port) })} />
        <Field t={t} label="Indirizzo nella rete"><input aria-label="Indirizzo nella rete" value={form.host} inputMode="decimal" placeholder="es. 192.168.1.50" onChange={(e) => put({ host: e.target.value.replace(",", ".") })} style={tillInputStyle(t)} /></Field>
        <Field t={t} label="Porta" hint={`Quasi sempre ${DEFAULT_PORT}.`}><input aria-label="Porta" value={form.port} inputMode="numeric" onChange={(e) => put({ port: e.target.value })} style={tillInputStyle(t)} /></Field>
        <SectionTitle t={t}>Cosa esce da qui</SectionTitle>
        <ToggleGroup t={t} label="Cosa esce da qui" options={KIND_OPTIONS} values={form.prints} onChange={(prints) => put({ prints })} />
        <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>Il resto esce dalla stampante della cassa. Per le stampe automatiche la stampante si sceglie nella loro pagina.</div>
        {saved && (
          <>
            <PrintNow key={JSON.stringify(saved)} t={t} enqueue={enqueuePrinterTest} item={saved} label="Stampa di prova" statusLabel="Stato della prova" disabled={changed} />
            <TillButton t={t} variant="danger" icon={Trash2} onClick={remove}>Togli</TillButton>
          </>
        )}
      </div>
    </SidePanel>
  );
}

export default function PrintersPanel({ t, onBack, sheet }) {
  const [printers, setPrinters] = useState(null);
  const [open, setOpen] = useState(null);
  const [notice, setNotice] = useState(null);
  useEffect(() => subscribePrinters(setPrinters, (err) => {
    console.error("[impostazioni] Stampanti non lette:", err);
    setNotice({ tone: "error", text: "Impossibile leggere le stampanti." });
  }), []);

  if (open) {
    return <PrinterForm key={open.id} t={t} sheet={sheet} initial={open} saved={printers.find((p) => p.id === open.id) || null} others={printers} onBack={() => setOpen(null)} />;
  }
  const atTill = printers ? printsAtTill(printers).map((k) => k.key) : [];
  return (
    <SidePanel t={t} sheet={sheet} label={TITLE} header={<PanelHeader t={t} title={TITLE} onBack={onBack} />}
      footer={(
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Plus} disabled={!printers || printers.length >= MAX_PRINTERS} onClick={() => setOpen({ id: `${Date.now()}`, name: "", host: "", port: DEFAULT_PORT, prints: [] })}>Aggiungi stampante</TillButton>
        </>
      )}>
      <div style={{ display: "grid", gap: 12, paddingTop: 6 }}>
        <div role="group" aria-label={TILL_PRINTER.name} style={{ padding: "12px 14px", borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg, display: "grid", gap: 4 }}>
          <div style={{ fontSize: 17, fontWeight: 600 }}>{TILL_PRINTER.name}</div>
          <div style={{ fontSize: 15 }}>{atTill.length > 0 ? printsText(atTill) : "Solo le stampe automatiche"}</div>
          <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>Si imposta alla cassa: menu Cassa › Impostazioni stampante.</div>
        </div>
        {printers?.map((p) => <HubRow key={p.id} t={t} icon={Printer} label={p.name} description={`${printsText(p.prints) || "Niente di fisso"} · ${p.host}`} onClick={() => setOpen(p)} />)}
      </div>
    </SidePanel>
  );
}
