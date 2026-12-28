// I campi di un arredo (nome, tipo, misure vere in centimetri): gli stessi
// dalla piantina (FloorScreen.jsx) e da Impostazioni › Sala e tavoli
// (RoomEditor.jsx).
import React, { useEffect, useState } from "react";
import { FURNITURE_KINDS, withFurnitureKind } from "./core/floorPlan";
import { Field, Segmented, tillInputStyle } from "./TillUi";

export const pair = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 10 };
const KIND_OPTIONS = Object.entries(FURNITURE_KINDS).map(([value, k]) => ({ value, label: k.label }));

// Un numero scritto a mano: vale quando si esce dal campo, se ha senso.
export function NumberField({ t, label, value, min = 1, onChange }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => { const n = Math.round(Number(text)); if (n >= min && n !== value) onChange(n); else setText(String(value)); };
  return (
    <Field t={t} label={label}>
      <input type="number" inputMode="numeric" min={min} aria-label={label} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); }} style={tillInputStyle(t)} />
    </Field>
  );
}

export default function FurnitureForm({ t, item, onChange }) {
  return (
    <>
      <Field t={t} label="Nome"><input aria-label="Nome dell'arredo" placeholder="es. Credenza" value={item.name} maxLength={30} onChange={(e) => onChange({ ...item, name: e.target.value })} style={tillInputStyle(t)} /></Field>
      <div style={pair}>
        <NumberField t={t} label="Larghezza (cm)" min={10} value={item.w} onChange={(w) => onChange({ ...item, w })} />
        <NumberField t={t} label="Profondità (cm)" min={10} value={item.h} onChange={(h) => onChange({ ...item, h })} />
      </div>
      <Segmented t={t} label="Tipo di arredo" options={KIND_OPTIONS} value={item.kind} onChange={(kind) => onChange(withFurnitureKind(item, kind))} />
    </>
  );
}
