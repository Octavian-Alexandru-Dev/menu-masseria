// Atelier dello Scontrino (Impostazioni › Scontrino del conto):
// poche scelte grafiche d'impatto con anteprima dal vivo su carta termica
// (incisioni 1-bit, cornice storica, disegno col dito/foto, pensieri a
// rotazione o QR) e stampa di prova reale alla cassa.
import React, { useMemo, useState } from "react";
import { Printer, RefreshCw, Sparkles } from "lucide-react";
import { menuEdits } from "../menuEdit";
import {
  RECEIPT_PRESETS, RECEIPT_STAMPS, RECEIPT_SURPRISES, RECEIPT_DEDICATIONS,
  receiptStyleOf, parseQuotesText,
} from "../core/receiptStyle";
import { buildSampleReceiptPayload, enqueueReceiptSamplePrint } from "../printJobs";
import { usePrintJob } from "../usePrintJob";
import {
  FONT, TOUCH, SidePanel, SectionTitle, Field, ChoiceChips, Segmented,
  SwitchRow, TillButton, PrintStatusLine, Notice, tillInputStyle,
} from "../TillUi";
import { useSaver, PanelHeader } from "./SettingsUi";
import ThermalReceiptPreview from "./ThermalReceiptPreview";
import ReceiptSketchPad from "./ReceiptSketchPad";

function formFromStyle(style) {
  return {
    preset: style.preset,
    showLogo: style.showLogo,
    showCheckBox: style.showCheckBox,
    greeting: style.greeting,
    stamp: style.stamp,
    sketch: style.sketch,
    surpriseMode: style.surpriseMode,
    quotesText: (style.quotes || []).join("\n"),
    qrUrl: style.qrUrl || "",
    qrCaption: style.qrCaption || "",
  };
}

function styleFromForm(form) {
  const quotes = parseQuotesText(form.quotesText);
  return {
    preset: form.preset,
    showLogo: form.showLogo,
    showCheckBox: form.showCheckBox,
    greeting: form.greeting.trim(),
    stamp: form.stamp === "sketch" && !form.sketch ? "none" : form.stamp,
    sketch: form.sketch || "",
    surpriseMode: form.surpriseMode,
    quotes,
    qrUrl: form.qrUrl.trim(),
    qrCaption: form.qrCaption.trim(),
  };
}

export default function ReceiptStylePanel({ t, menu, onPatch, onBack, sheet }) {
  const [opened, setOpened] = useState(() => formFromStyle(receiptStyleOf(menu)));
  const [form, setForm] = useState(opened);
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [previewDedication, setPreviewDedication] = useState("");
  const saver = useSaver(onPatch);
  const testPrint = usePrintJob(enqueueReceiptSamplePrint);
  const input = tillInputStyle(t);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const dirty = JSON.stringify(form) !== JSON.stringify(opened);

  const draftStyle = useMemo(() => styleFromForm(form), [form]);
  const samplePayload = useMemo(
    () => buildSampleReceiptPayload(menu, { styleOverride: draftStyle, dedication: previewDedication, quoteIndex }),
    [menu, draftStyle, previewDedication, quoteIndex],
  );

  const save = async () => {
    if (!dirty) { saver.setNotice({ tone: "info", text: "Nessuna modifica da salvare." }); return; }
    if (form.surpriseMode === "quotes" && draftStyle.quotes.length === 0) {
      saver.setNotice({ tone: "error", text: "Scrivi almeno un pensiero (uno per riga), oppure scegli un'altra sorpresa." });
      return;
    }
    if (await saver.run(menuEdits.updateFields({ receiptStyle: draftStyle }), "Grafica dello scontrino salvata.")) {
      setOpened(form);
    }
  };

  const printSample = () => testPrint.printNew(menu, { styleOverride: draftStyle, dedication: previewDedication, quoteIndex });

  return (
    <SidePanel
      t={t}
      sheet={sheet}
      label="Scontrino del conto"
      header={<PanelHeader t={t} title="Scontrino del conto" subtitle="Grafica, incisioni e sorprese sul preconto" onBack={onBack} />}
      footer={(
        <>
          <PrintStatusLine status={testPrint.status} label="Stato stampa prova scontrino" />
          <Notice notice={saver.notice} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <TillButton t={t} size={56} icon={Printer} disabled={testPrint.busy} onClick={printSample}>
              {testPrint.busy ? "Invio…" : "Stampa prova"}
            </TillButton>
            <TillButton t={t} variant="primary" size={56} icon={Sparkles} disabled={saver.busy} onClick={save}>
              {saver.busy ? "Salvataggio…" : "Salva"}
            </TillButton>
          </div>
        </>
      )}
    >
      <div style={{ display: "grid", gap: 18, paddingTop: 6 }}>
        <ThermalReceiptPreview payload={samplePayload} compact={sheet} />

        {form.surpriseMode === "quotes" && draftStyle.quotes.length > 1 && (
          <div style={{ display: "flex", justifyContent: "center" }}>
            <TillButton t={t} size={TOUCH} icon={RefreshCw} onClick={() => setQuoteIndex((n) => n + 1)}>
              Prova un'altra frase ({(quoteIndex % draftStyle.quotes.length) + 1}/{draftStyle.quotes.length})
            </TillButton>
          </div>
        )}

        <div style={{ display: "grid", gap: 8 }}>
          <SectionTitle t={t}>Stile tipografico</SectionTitle>
          <ChoiceChips
            t={t}
            label="Stile tipografico dello scontrino"
            value={form.preset}
            onChange={set("preset")}
            options={RECEIPT_PRESETS.map((p) => ({ value: p.key, label: p.label }))}
          />
          <div style={{ fontSize: 14, color: t.inkSoft, fontFamily: FONT }}>
            {RECEIPT_PRESETS.find((p) => p.key === form.preset)?.description}
          </div>
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <SectionTitle t={t}>Incisione o timbro</SectionTitle>
          <ChoiceChips
            t={t}
            label="Incisione sullo scontrino"
            value={form.stamp}
            onChange={set("stamp")}
            options={RECEIPT_STAMPS.map((s) => ({ value: s.key, label: s.label }))}
          />
          {form.stamp === "sketch" && (
            <ReceiptSketchPad t={t} value={form.sketch} onChange={set("sketch")} />
          )}
        </div>

        <div style={{ display: "grid", gap: 10 }}>
          <SectionTitle t={t}>Sorpresa di fine pasto</SectionTitle>
          <Segmented
            t={t}
            label="Sorpresa di fine pasto"
            value={form.surpriseMode}
            onChange={set("surpriseMode")}
            options={RECEIPT_SURPRISES.map((s) => ({ value: s.key, label: s.label }))}
          />
          {form.surpriseMode === "quotes" && (
            <Field t={t} label="Frasi a rotazione" hint="Una per riga: ogni scontrino ne stampa una diversa a sorpresa.">
              <textarea
                aria-label="Frasi a rotazione"
                rows={4}
                value={form.quotesText}
                onChange={(e) => set("quotesText")(e.target.value)}
                style={{ ...input, minHeight: 112, padding: "10px 14px", lineHeight: 1.4, resize: "vertical" }}
              />
            </Field>
          )}
          {form.surpriseMode === "qr" && (
            <div style={{ display: "grid", gap: 12 }}>
              <Field t={t} label="Indirizzo del codice QR" hint="Vuoto: usa il link recensioni (se acceso) o il menù digitale del locale.">
                <input aria-label="Indirizzo del codice QR" value={form.qrUrl} onChange={(e) => set("qrUrl")(e.target.value)} style={input} placeholder="https://…" />
              </Field>
              <Field t={t} label="Scritta sotto il QR">
                <input aria-label="Scritta sotto il QR" value={form.qrCaption} onChange={(e) => set("qrCaption")(e.target.value)} style={input} />
              </Field>
            </div>
          )}
        </div>

        <div style={{ display: "grid", gap: 10 }}>
          <SectionTitle t={t}>Intestazione e saluto</SectionTitle>
          <SwitchRow t={t} label="Stampa il logo in cima" checked={form.showLogo} onChange={set("showLogo")}
            description="Spento: stampa il nome del locale a caratteri grandi." />
          <SwitchRow t={t} label="Riquadro «Qualcosa non torna?»" checked={form.showCheckBox} onChange={set("showCheckBox")}
            description="L'invito gentile a controllare il conto prima di saldare." />
          <Field t={t} label="Saluto finale" hint="Lascia vuoto per non stampare una riga di saluto.">
            <input aria-label="Saluto finale" value={form.greeting} onChange={(e) => set("greeting")(e.target.value)} style={input} />
          </Field>
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <SectionTitle t={t}>Prova dedica al tavolo</SectionTitle>
          <div style={{ fontSize: 14, color: t.inkSoft, fontFamily: FONT }}>
            Solo per vedere come viene: ogni tavolo può scegliere la sua dedica al volo prima di stampare.
          </div>
          <ChoiceChips
            t={t}
            label="Prova dedica"
            value={previewDedication}
            onChange={setPreviewDedication}
            options={RECEIPT_DEDICATIONS.map((d) => ({ value: d.key, label: d.label }))}
          />
        </div>
      </div>
    </SidePanel>
  );
}
