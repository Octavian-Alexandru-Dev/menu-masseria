// Ordini e prenotazioni: sconti rapidi, orari prenotabili (core/orderingOptions.js).
import React, { useState } from "react";
import { menuEdits } from "../menuEdit";
import { quickDiscounts, parseDiscounts, reservationSlotSettings, slotTimes, voiceCommandsOn } from "../core/orderingOptions";
import { autoTablesOn, coursesOf, MAX_COURSES, tableNumbersOn } from "../core/tablePlanner";
import { SidePanel, SectionTitle, Field, Segmented, Stepper, SwitchRow, tillInputStyle } from "../TillUi";
import { useSaver, changedFields, PanelHeader, SaveFooter } from "./SettingsUi";

const SLOT_STEPS = [15, 30, 60].map((m) => ({ value: m, label: `${m} minuti` }));

export default function OrderingPanel({ t, menu, onPatch, onBack, sheet }) {
  const values = () => {
    const s = reservationSlotSettings(menu);
    return {
      discounts: quickDiscounts(menu).join(", "), step: s.stepMinutes, voice: voiceCommandsOn(menu), autoTables: autoTablesOn(menu), courses: coursesOf(menu), numbers: tableNumbersOn(menu),
      lunchFrom: s.lunch?.from || "", lunchTo: s.lunch?.to || "", dinnerFrom: s.dinner?.from || "", dinnerTo: s.dinner?.to || "",
    };
  };
  const [opened, setOpened] = useState(values);
  const [form, setForm] = useState(opened);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const saver = useSaver(onPatch);
  const input = tillInputStyle(t);

  const save = async () => {
    const discounts = parseDiscounts(form.discounts);
    if (!discounts) { saver.setNotice({ tone: "error", text: "Sconti: numeri interi da 1 a 99, separati da virgola." }); return; }
    if (Boolean(form.lunchFrom) !== Boolean(form.lunchTo) || Boolean(form.dinnerFrom) !== Boolean(form.dinnerTo)) {
      saver.setNotice({ tone: "error", text: "Orari: indica sia l'inizio sia la fine, oppure lascia vuoti entrambi." });
      return;
    }
    const changed = changedFields(form, opened);
    const { discounts: discountsChanged, voice: voiceChanged, autoTables: autoChanged, courses: coursesChanged, numbers: numbersChanged, ...slotsChanged } = changed;
    if (Object.keys(changed).length === 0) { saver.setNotice({ tone: "info", text: "Nessuna modifica da salvare." }); return; }
    const edit = menuEdits.updateFields({
      ...(discountsChanged !== undefined ? { quickDiscounts: discounts } : null),
      ...(voiceChanged !== undefined ? { voiceCommands: voiceChanged } : null),
      ...(autoChanged !== undefined || coursesChanged !== undefined || numbersChanged !== undefined ? { tablePlanning: { auto: form.autoTables, courses: form.courses, numbers: form.numbers } } : null),
      ...(Object.keys(slotsChanged).length > 0 ? {
        reservationSlots: { lunch: { from: form.lunchFrom, to: form.lunchTo }, dinner: { from: form.dinnerFrom, to: form.dinnerTo }, stepMinutes: form.step },
      } : null),
    });
    if (await saver.run(edit, "Salvato.")) setOpened(form);
  };

  const service = (title, from, to) => {
    const times = slotTimes({ from: form[from], to: form[to] }, form.step);
    return (
      <div role="group" aria-label={title} style={{ display: "grid", gap: 8 }}>
        <SectionTitle t={t}>{title}</SectionTitle>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field t={t} label="Primo orario"><input type="time" aria-label={`${title}: primo orario`} value={form[from]} onChange={(e) => set(from)(e.target.value)} style={input} /></Field>
          <Field t={t} label="Ultimo orario"><input type="time" aria-label={`${title}: ultimo orario`} value={form[to]} onChange={(e) => set(to)(e.target.value)} style={input} /></Field>
        </div>
        <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.5 }}>{times.length > 0 ? times.join(" · ") : "Nessun orario: questo servizio non compare."}</div>
      </div>
    );
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Ordini e prenotazioni"
      header={<PanelHeader t={t} title="Ordini e prenotazioni" onBack={onBack} />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} />}>
      <div style={{ display: "grid", gap: 22, paddingTop: 6 }}>
        <Field t={t} label="Sconti rapidi (%)" hint="I pulsanti nella modifica di un piatto della comanda, separati da virgola. Vuoto = nessuno; «Offerto» e il prezzo libero ci sono sempre.">
          <input aria-label="Sconti rapidi" value={form.discounts} onChange={(e) => set("discounts")(e.target.value)} style={input} placeholder="es. 10, 20, 50" />
        </Field>
        {service("Pranzo", "lunchFrom", "lunchTo")}
        {service("Cena", "dinnerFrom", "dinnerTo")}
        <div>
          <SectionTitle t={t} style={{ marginBottom: 8 }}>Un orario ogni</SectionTitle>
          <Segmented t={t} label="Un orario ogni" options={SLOT_STEPS} value={form.step} onChange={set("step")} />
        </div>
        <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>Sono gli orari proposti quando si prende una prenotazione: se ne può sempre scrivere un altro.</div>
        <div style={{ display: "grid", gap: 12 }}>
          <SwitchRow t={t} label="Scegli il tavolo da solo" checked={form.autoTables} onChange={set("autoTables")}
            description="A ogni prenotazione l'app (e l'assistente) propone il tavolo che fa lavorare meno, e dice perché. Quello scelto da una persona non si tocca. Serve la sala disegnata, con la «Cucina» dove escono i piatti." />
          {form.autoTables && <Stepper t={t} label="Portate servite di solito" min={1} value={form.courses} onChange={(n) => set("courses")(Math.min(MAX_COURSES, n))} />}
          {form.autoTables && (
            <SwitchRow t={t} label="Numeri dei tavoli in fila" checked={form.numbers} onChange={set("numbers")}
              description="Unendo due tavoli un numero sparisce: quelli dopo scalano, così non ne manca nessuno. Vale solo per quel giorno, e mai mentre ci sono tavoli aperti." />
          )}
        </div>
        <SwitchRow t={t} label="Comandi a voce" checked={form.voice} onChange={set("voice")}
          description="Sul telefono, un pulsante per ordinare parlando («due margherite al tavolo 5»). Ascolta solo mentre lo si usa; la voce la trascrive il browser (Google o Apple). Alla cassa non c'è." />
      </div>
    </SidePanel>
  );
}
