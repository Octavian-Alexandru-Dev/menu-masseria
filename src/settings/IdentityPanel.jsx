// Locale e grafica: nome, località, frasi del menù, tema.
import React, { useState } from "react";
import { THEMES } from "../shared";
import { menuEdits } from "../menuEdit";
import { FONT, SidePanel, SectionTitle, Field, tillInputStyle } from "../TillUi";
import { useSaver, changedFields, PanelHeader, SaveFooter } from "./SettingsUi";

export default function IdentityPanel({ t, menu, onPatch, onBack, sheet }) {
  const [opened, setOpened] = useState(() => ({
    restaurantName: menu.restaurantName || "", location: menu.location || "", tagline: menu.tagline || "",
    footerNote: menu.footerNote || "", theme: menu.theme || "minimal",
  }));
  const [values, setValues] = useState(opened);
  const saver = useSaver(onPatch);
  const input = tillInputStyle(t);
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));
  const changed = changedFields(values, opened);

  const save = async () => {
    if (Object.keys(changed).length === 0) { saver.setNotice({ tone: "info", text: "Nessuna modifica da salvare." }); return; }
    if (await saver.run(menuEdits.updateFields(changed), "Salvato.")) setOpened(values);
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Locale e grafica"
      header={<PanelHeader t={t} title="Locale e grafica" onBack={onBack} />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} />}>
      <div style={{ display: "grid", gap: 18, paddingTop: 6 }}>
        <Field t={t} label="Nome del ristorante"><input aria-label="Nome del ristorante" style={input} value={values.restaurantName} onChange={set("restaurantName")} /></Field>
        <Field t={t} label="Località"><input aria-label="Località" style={input} value={values.location} onChange={set("location")} /></Field>
        <Field t={t} label="Frase di apertura" hint="Sotto il nome, in cima al menù."><input aria-label="Frase di apertura" style={input} value={values.tagline} onChange={set("tagline")} /></Field>
        <Field t={t} label="Nota a piè di pagina"><input aria-label="Nota a piè di pagina" style={input} value={values.footerNote} onChange={set("footerNote")} /></Field>
        <div>
          <SectionTitle t={t} style={{ marginBottom: 8 }}>Grafica del menù</SectionTitle>
          <div role="group" aria-label="Grafica del menù" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 8 }}>
            {Object.entries(THEMES).map(([key, th]) => {
              const active = values.theme === key;
              return (
                <button key={key} type="button" aria-pressed={active} onClick={() => setValues((v) => ({ ...v, theme: key }))} className="mdp-btn" style={{
                  minHeight: 64, padding: "8px 12px", borderRadius: 12, cursor: "pointer", fontFamily: FONT, textAlign: "left",
                  border: `${active ? 3 : 1.5}px solid ${active ? t.ink : t.line}`, background: th.bg, color: th.ink,
                  display: "flex", alignItems: "center", gap: 10,
                }}>
                  {/* Due pallini (primario + accento): i temi su bianco hanno lo
                      stesso sfondo, li distingue il colore. */}
                  <span aria-hidden="true" style={{ display: "flex", flexShrink: 0 }}>
                    <span style={{ width: 22, height: 22, borderRadius: 11, background: th.primary, border: `2px solid ${th.line}` }} />
                    <span style={{ width: 22, height: 22, borderRadius: 11, background: th.accent, border: `2px solid ${th.line}`, marginLeft: -8 }} />
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{th.name}{active && <span style={{ display: "block", fontSize: 12, fontWeight: 700 }}>scelta</span>}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </SidePanel>
  );
}
