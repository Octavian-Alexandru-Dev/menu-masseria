// Coperto e ricerca: coperto a persona, ricerca dei piatti.
import React, { useState } from "react";
import { Keyboard } from "lucide-react";
import { formatCentsAsPrice, parsePriceToCents } from "../shared";
import { TOUCH, TillButton, SidePanel, SectionTitle, SwitchRow, PriceKeypad } from "../TillUi";
import { useSaver, PanelHeader, SaveFooter } from "./SettingsUi";

function PriceSetting({ t, label, value, onChange }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <span style={{ fontSize: 17, fontWeight: 600 }}>{label}</span>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 20, fontWeight: 700 }}>€ {value || "0,00"}</span>
          {!open && <TillButton t={t} size={TOUCH} icon={Keyboard} onClick={() => setOpen(true)} aria-label={`Cambia ${label.toLowerCase()}`}>Cambia</TillButton>}
        </span>
      </div>
      {open && (
        <div style={{ marginTop: 10 }}>
          <PriceKeypad t={t} label={label} initialCents={parsePriceToCents(value)} onCancel={() => setOpen(false)}
            onUse={(cents) => { onChange(formatCentsAsPrice(cents)); setOpen(false); }} />
        </div>
      )}
    </div>
  );
}

export default function CopertoPanel({ t, menu, onPatch, onBack, sheet }) {
  const [opened, setOpened] = useState(() => ({
    adults: menu.coperto?.adults || "0,00", children: menu.coperto?.children || "0,00", searchEnabled: menu.searchEnabled !== false,
  }));
  const [adults, setAdults] = useState(opened.adults);
  const [children, setChildren] = useState(opened.children);
  const [searchEnabled, setSearchEnabled] = useState(opened.searchEnabled);
  const saver = useSaver(onPatch);

  // Only what changed since the panel opened, applied to the server's menu.
  const save = async () => {
    const coperto = {
      ...(adults !== opened.adults ? { adults } : null),
      ...(children !== opened.children ? { children } : null),
    };
    const edit = (current) => ({
      ...current,
      ...(Object.keys(coperto).length > 0 ? { coperto: { ...(current.coperto || {}), ...coperto } } : null),
      ...(searchEnabled !== opened.searchEnabled ? { searchEnabled } : null),
    });
    if (await saver.run(edit, "Salvato.")) setOpened({ adults, children, searchEnabled });
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Coperto e ricerca"
      header={<PanelHeader t={t} title="Coperto e ricerca" onBack={onBack} />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} />}>
      <div style={{ display: "grid", gap: 18, paddingTop: 6 }}>
        <div style={{ display: "grid", gap: 12 }}>
          <SectionTitle t={t}>Coperto a persona</SectionTitle>
          <PriceSetting t={t} label="Coperto adulti" value={adults} onChange={setAdults} />
          <PriceSetting t={t} label="Coperto bambini" value={children} onChange={setChildren} />
          <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>Vale per i tavoli aperti da ora in poi: quelli già aperti mantengono il coperto di quando sono stati aperti.</div>
        </div>
        <SwitchRow t={t} label="Ricerca dei piatti" checked={searchEnabled} onChange={setSearchEnabled}
          description="La barra di ricerca nel menù dei clienti e nella presa della comanda dal telefono (alla cassa si sceglie dalle categorie)." />
      </div>
    </SidePanel>
  );
}
