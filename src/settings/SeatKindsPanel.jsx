// Tipi di ospite: bambino, seggiolone, vegetariano… con colore e disegno, per le
// sedie della piantina (core/seatKinds.js).
import React, { useState } from "react";
import { Trash2, Plus } from "lucide-react";
import { menuEdits } from "../menuEdit";
import { MAX_SEAT_KINDS, SEAT_COLORS, SEAT_ICONS, STOCK_ICONS, parseSeatKinds, seatKinds } from "../core/seatKinds";
import { KindBadge, SeatIcon } from "../floor/seatIcons";
import { FONT, TOUCH, TillButton, SidePanel, Stepper, Field, tillInputStyle } from "../TillUi";
import { useSaver, PanelHeader, SaveFooter } from "./SettingsUi";

function Choices({ t, label, options, value, onChange, children }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {Object.entries(options).map(([key, option]) => (
        <button key={key} type="button" className="mdp-btn" aria-pressed={key === value} aria-label={option.label || option} title={option.label || option} onClick={() => onChange(key)} style={{
          width: TOUCH, height: TOUCH, borderRadius: 12, border: key === value ? `3px solid ${t.ink}` : `1.5px solid ${t.line}`, background: t.card, color: t.ink, padding: 0,
          display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontFamily: FONT,
        }}>{children(key, option)}</button>
      ))}
    </div>
  );
}

export default function SeatKindsPanel({ t, menu, onPatch, onBack, sheet }) {
  const [rows, setRows] = useState(() => seatKinds(menu));
  const saver = useSaver(onPatch);
  const set = (i, fields) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...fields } : r)));
  const save = () => {
    const { value, error } = parseSeatKinds(rows);
    if (error) saver.setNotice({ tone: "error", text: error });
    else saver.run(menuEdits.updateFields({ seatKinds: value }), "Salvato.");
  };
  return (
    <SidePanel t={t} sheet={sheet} label="Tipi di ospite"
      header={<PanelHeader t={t} title="Tipi di ospite" onBack={onBack} />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} />}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
          Colore e disegno delle sedie sulla piantina. Si assegnano tenendo premuto un tavolo › Persone e sedie, e si leggono anche nel prospetto e nella sala stampata.
        </div>
        {rows.map((r, i) => (
          <div key={r.id} role="group" aria-label={r.name || "Nuovo tipo"} style={{ display: "grid", gap: 12, padding: 14, borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg }}>
            <div style={{ display: "flex", alignItems: "end", gap: 12 }}>
              <KindBadge kind={r} size={TOUCH} />
              <div style={{ flex: 1, minWidth: 0 }}><Field t={t} label="Nome"><input aria-label="Nome del tipo" value={r.name} maxLength={18} placeholder="es. Senza lattosio" onChange={(e) => set(i, { name: e.target.value })} style={tillInputStyle(t)} /></Field></div>
            </div>
            <Choices t={t} label="Colore" options={SEAT_COLORS} value={r.color} onChange={(color) => set(i, { color })}>{(_, c) => <span style={{ width: 28, height: 28, borderRadius: 14, background: c.hex }} />}</Choices>
            <Choices t={t} label="Disegno" options={SEAT_ICONS} value={r.icon} onChange={(icon) => set(i, { icon })}>{(key) => <SeatIcon icon={key} size={26} />}</Choices>
            {STOCK_ICONS.includes(r.icon) && <Stepper t={t} label="Quanti ne avete (0 = non contarli)" size={TOUCH} value={r.stock || 0} onChange={(stock) => set(i, { stock })} />}
            <TillButton t={t} variant="danger" size={TOUCH} icon={Trash2} onClick={() => setRows((list) => list.filter((_, j) => j !== i))}>Togli</TillButton>
          </div>
        ))}
        {rows.length < MAX_SEAT_KINDS && <TillButton t={t} icon={Plus} onClick={() => setRows((list) => [...list, { id: `tipo-${Date.now()}`, name: "", color: "grey", icon: "star" }])}>Aggiungi un tipo</TillButton>}
      </div>
    </SidePanel>
  );
}
