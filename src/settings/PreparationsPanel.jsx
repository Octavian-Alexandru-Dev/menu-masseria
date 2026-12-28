// Preparazioni: quante cose a persona, per il prospetto (core/prospetto.js).
import React, { useState } from "react";
import { Trash2, Plus } from "lucide-react";
import { menuEdits } from "../menuEdit";
import { parsePreparations, preparations, preparationText } from "../core/prospetto";
import { TOUCH, TillButton, SidePanel, Field, tillInputStyle, Stepper } from "../TillUi";
import { useSaver, PanelHeader, SaveFooter } from "./SettingsUi";

export default function PreparationsPanel({ t, menu, onPatch, onBack, sheet }) {
  const [rows, setRows] = useState(() => preparations(menu));
  const saver = useSaver(onPatch);
  const set = (i, fields) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...fields } : r)));
  const save = () => {
    const { value, error } = parsePreparations(rows);
    if (error) saver.setNotice({ tone: "error", text: error });
    else saver.run(menuEdits.updateFields({ preparations: value }), "Salvato.");
  };
  return (
    <SidePanel t={t} sheet={sheet} label="Preparazioni"
      header={<PanelHeader t={t} title="Preparazioni" onBack={onBack} />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} />}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
          Quello che la cucina prepara per ogni cliente. Il prospetto (Tavoli › Piantina › Prospetto) fa i conti sulle persone del turno, gruppo per gruppo.
        </div>
        {rows.map((r, i) => (
          <div key={r.id} role="group" aria-label={r.name || "Nuova preparazione"} style={{ display: "grid", gap: 12, padding: 14, borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg }}>
            <Field t={t} label="Nome"><input aria-label="Nome della preparazione" value={r.name} maxLength={18} placeholder="es. Tagliere" onChange={(e) => set(i, { name: e.target.value })} style={tillInputStyle(t)} /></Field>
            <Stepper t={t} label="Per adulto" size={TOUCH} value={r.adults} onChange={(adults) => set(i, { adults })} />
            <Stepper t={t} label="Per bambino" size={TOUCH} value={r.children} onChange={(children) => set(i, { children })} />
            <Stepper t={t} label="Ogni quante persone" min={1} size={TOUCH} value={r.every} onChange={(every) => set(i, { every })} />
            <div style={{ fontSize: 15, fontWeight: 600 }}>{preparationText(r)}</div>
            <TillButton t={t} variant="danger" size={TOUCH} icon={Trash2} onClick={() => setRows((list) => list.filter((_, j) => j !== i))}>Togli</TillButton>
          </div>
        ))}
        <TillButton t={t} icon={Plus} onClick={() => setRows((list) => [...list, { id: `prep-${Date.now()}`, name: "", adults: 1, children: 1, every: 1 }])}>Aggiungi preparazione</TillButton>
      </div>
    </SidePanel>
  );
}
