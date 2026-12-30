// Un menù nuovo: di solito si parte da uno che c'è già e si cambiano piatti e prezzi.
import React, { useState } from "react";
import { SidePanel, SectionTitle, Field, ChoiceChips, SwitchRow, tillInputStyle } from "../TillUi";
import { useSaver, PanelHeader, SaveFooter } from "../settings/SettingsUi";
import { MAIN_MENU, parseFixedPrice } from "../core/menus";
import { COVERS_INCLUDED } from "./texts";

const EMPTY = "";

/** onCreate({ name, fromId | null, fixedPrice, included, coversIncluded }) crea e apre il menù. */
export default function NewMenuPanel({ t, menus, fromId = MAIN_MENU, onCreate, onClose, sheet }) {
  const [name, setName] = useState("");
  const [from, setFrom] = useState(fromId);
  const [price, setPrice] = useState("");
  const [included, setIncluded] = useState("");
  const [coversIncluded, setCoversIncluded] = useState(false);
  const saver = useSaver(onCreate);
  const input = tillInputStyle(t);
  const save = () => {
    const fixedPrice = parseFixedPrice(price);
    if (!name.trim()) { saver.setNotice({ tone: "error", text: "Scrivi il nome del menù." }); return; }
    if (fixedPrice === null) { saver.setNotice({ tone: "error", text: "Il prezzo a persona è un numero, es. 25 o 25,50." }); return; }
    saver.run({ name: name.trim(), fromId: from === EMPTY ? null : from, fixedPrice, included, coversIncluded });
  };
  return (
    <SidePanel t={t} sheet={sheet} label="Nuovo menù"
      header={<PanelHeader t={t} title="Nuovo menù" onBack={onClose} backLabel="Piatti" />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} label="Crea il menù" />}>
      <div style={{ display: "grid", gap: 18, paddingTop: 6 }}>
        <Field t={t} label="Nome"><input aria-label="Nome del menù" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} style={input} placeholder="es. Domenica, Operai" /></Field>
        <div>
          <SectionTitle t={t} style={{ marginBottom: 8 }}>Parti da</SectionTitle>
          <ChoiceChips t={t} label="Parti da" value={from} onChange={setFrom} options={[...menus.map((m) => ({ value: m.id, label: `Copia di ${m.name}` })), { value: EMPTY, label: "Vuoto" }]} />
        </div>
        <Field t={t} label="Prezzo fisso a persona (facoltativo)" hint="Se c'è, nella comanda compare un pulsante per metterlo in conto. Vuoto = si paga piatto per piatto.">
          <input aria-label="Prezzo fisso a persona" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} style={input} placeholder="es. 25" />
        </Field>
        {price.trim() && <SwitchRow t={t} {...COVERS_INCLUDED} checked={coversIncluded} onChange={setCoversIncluded} />}
        <Field t={t} label="Cosa comprende (facoltativo)"><input aria-label="Cosa comprende" value={included} maxLength={200} onChange={(e) => setIncluded(e.target.value)} style={input} placeholder="es. antipasto, primo, secondo, acqua" /></Field>
      </div>
    </SidePanel>
  );
}
