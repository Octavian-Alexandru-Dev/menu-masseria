// Link e social: recensioni, Instagram, Facebook, shop.
import React, { useState } from "react";
import { menuEdits, combineEdits } from "../menuEdit";
import { SidePanel, Field, SwitchRow, tillInputStyle } from "../TillUi";
import { useSaver, changedFields, PanelHeader, SaveFooter } from "./SettingsUi";

const LINKS = [
  { group: "reviewLinks", key: "google", label: "Recensione Google", placeholder: "https://g.page/r/…/review" },
  { group: "reviewLinks", key: "tripadvisor", label: "Recensione TripAdvisor", placeholder: "https://www.tripadvisor.it/UserReview…" },
  { group: "socialLinks", key: "instagram", label: "Instagram", placeholder: "https://www.instagram.com/…" },
  { group: "socialLinks", key: "facebook", label: "Facebook", placeholder: "https://www.facebook.com/…" },
  { group: "socialLinks", key: "shop", label: "Shop online", placeholder: "https://…" },
];

const linkId = (l) => `${l.group}.${l.key}`;

export default function LinksPanel({ t, menu, onPatch, onBack, sheet }) {
  const read = () => Object.fromEntries(LINKS.map((l) => {
    const v = menu[l.group]?.[l.key] || {};
    return [linkId(l), { url: v.url || "", visible: v.visible === true }];
  }));
  const [opened, setOpened] = useState(read);
  const [values, setValues] = useState(opened);
  const saver = useSaver(onPatch);
  const input = tillInputStyle(t);
  const set = (id, fields) => setValues((v) => ({ ...v, [id]: { ...v[id], ...fields } }));

  const save = async () => {
    const edits = LINKS.map((l) => {
      const id = linkId(l);
      const changed = changedFields(values[id], opened[id]);
      return Object.keys(changed).length > 0 ? menuEdits.updateLink(l.group, l.key, changed) : null;
    }).filter(Boolean);
    if (edits.length === 0) { saver.setNotice({ tone: "info", text: "Nessuna modifica da salvare." }); return; }
    if (await saver.run(combineEdits(...edits), "Salvato.")) setOpened(values);
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Link e social"
      header={<PanelHeader t={t} title="Link e social" subtitle="Pulsanti in fondo al menù dei clienti" onBack={onBack} />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} />}>
      <div style={{ display: "grid", gap: 22, paddingTop: 6 }}>
        <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>Un pulsante compare ai clienti solo se è acceso e ha un link.</div>
        {LINKS.map((l) => {
          const id = linkId(l);
          return (
            <div key={id} role="group" aria-label={l.label} style={{ display: "grid", gap: 8 }}>
              <Field t={t} label={l.label}>
                <input aria-label={`Link ${l.label}`} type="url" inputMode="url" style={input} placeholder={l.placeholder}
                  value={values[id].url} onChange={(e) => set(id, { url: e.target.value })} />
              </Field>
              <SwitchRow t={t} label={`Mostra ${l.label}`} checked={values[id].visible} onChange={(v) => set(id, { visible: v })}
                description={values[id].visible && !values[id].url.trim() ? "Manca il link: il pulsante non comparirà." : null} />
            </div>
          );
        })}
      </div>
    </SidePanel>
  );
}
