// Giorni e ora di una stampa automatica, con i tasti (niente tastiera).
import React from "react";
import { WEEKDAYS, timeText } from "../core/printTimes";
import { SectionTitle, Segmented, Stepper, ToggleGroup } from "../TillUi";

const MINUTES = [0, 15, 30, 45].map((m) => ({ value: m, label: `:${String(m).padStart(2, "0")}` }));

export default function PrintTiming({ t, days, time, onDays, onTime }) {
  const [hour, minute] = time.split(":").map(Number);
  return (
    <>
      <SectionTitle t={t}>Giorni</SectionTitle>
      <ToggleGroup t={t} label="Giorni" options={WEEKDAYS} values={days} onChange={onDays} />
      <SectionTitle t={t}>Ora</SectionTitle>
      <Stepper t={t} label="Ora" value={hour} min={0} onChange={(h) => onTime(timeText(Math.min(23, h), minute))} />
      <div style={{ display: "grid", gap: 6 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Minuti</span>
        <Segmented t={t} label="Minuti" value={minute} onChange={(m) => onTime(timeText(hour, m))} options={MINUTES} />
      </div>
    </>
  );
}
