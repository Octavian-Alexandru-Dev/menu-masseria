// Tariffa e cambio per il preventivo, scritti da chi sviluppa (core/workBilling.js).
import React, { useState } from "react";
import { Check } from "lucide-react";
import { Field, Notice, SidePanel, SwitchRow, TillButton, tillInputStyle } from "../TillUi";
import { PanelHeader } from "../settings/SettingsUi";
import { buildBilling, DEFAULT_BILLING } from "../core/workBilling.js";
import { saveBilling } from "../workLogData";
import { Page } from "./HealthUi";

const typed = (n) => (n ? String(n).replace(".", ",") : "");

export default function BillingPage({ t, billing, onBack }) {
  const saved = { ...DEFAULT_BILLING, ...billing };
  const [draft, setDraft] = useState({ ...saved, hourlyRate: typed(saved.hourlyRate), euroPerDollar: typed(saved.euroPerDollar) });
  const [notice, setNotice] = useState(null);
  const set = (key) => (value) => setDraft((d) => ({ ...d, [key]: value }));
  const save = async () => {
    const { value, error } = buildBilling(draft);
    if (error) { setNotice({ tone: "error", text: error }); return; }
    try { await saveBilling(value); onBack(); } catch (err) { console.error("[ore] Salvataggio tariffa:", err); setNotice({ tone: "error", text: "Non salvato. Riprova." }); }
  };
  return (
    <SidePanel t={t} sheet label="Tariffa" header={<PanelHeader t={t} title="Tariffa" onBack={onBack} backLabel="Ore e costi" />}
      footer={<><Notice notice={notice} /><TillButton t={t} variant="primary" size={60} icon={Check} onClick={save}>Salva</TillButton></>}>
      <Page>
        <Field t={t} label="Euro per un'ora di lavoro"><input inputMode="decimal" value={draft.hourlyRate} onChange={(e) => set("hourlyRate")(e.target.value)} style={tillInputStyle(t)} /></Field>
        <Field t={t} label="Quanti euro vale un dollaro" hint="I prezzi di Claude sono in dollari"><input inputMode="decimal" value={draft.euroPerDollar} onChange={(e) => set("euroPerDollar")(e.target.value)} style={tillInputStyle(t)} /></Field>
        <SwitchRow t={t} label="Aggiungi l'intelligenza artificiale" description="Somma al preventivo il valore dei token" checked={draft.includeAi} onChange={set("includeAi")} />
        <SwitchRow t={t} label="Il cliente vede il preventivo" description="Ore, agenti, token e valore delle giornate confermate li vede sempre" checked={draft.shared} onChange={set("shared")} />
      </Page>
    </SidePanel>
  );
}
