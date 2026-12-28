// Stampa del menù: versione da stampare o salvare in PDF (menuPrint.js).
import React, { useState } from "react";
import { Printer, Check } from "lucide-react";
import { LANGUAGES } from "../shared";
import { DEFAULT_PRINT_OPTIONS, buildPrintPayload, openPrintPreview } from "../menuPrint";
import { TOUCH, FONT, TillButton, SidePanel, SectionTitle, SwitchRow, Segmented, Notice } from "../TillUi";
import { PanelHeader } from "./SettingsUi";

export default function PrintPanel({ t, menu, onBack, sheet }) {
  const [o, setO] = useState(DEFAULT_PRINT_OPTIONS);
  const [notice, setNotice] = useState(null);
  const set = (key) => (value) => setO((cur) => ({ ...cur, [key]: value }));
  const langs = LANGUAGES.filter((l) => l.code === "it" || menu.translations?.[l.code]);
  const visibleCats = menu.categories.filter((c) => c.visible !== false);
  const toggleCat = (id) => setO((cur) => ({
    ...cur,
    excludedCategoryIds: cur.excludedCategoryIds.includes(id) ? cur.excludedCategoryIds.filter((x) => x !== id) : [...cur.excludedCategoryIds, id],
  }));

  const open = () => {
    setNotice(null);
    const payload = buildPrintPayload(menu, o);
    if (!payload) { setNotice({ tone: "error", text: "Nessun piatto da stampare con queste scelte (controlla le categorie)." }); return; }
    try {
      openPrintPreview(payload);
      setNotice({ tone: "ok", text: "Anteprima aperta in una nuova scheda: usa «Salva come PDF» nella stampa per ottenere un file." });
    } catch (err) {
      setNotice({ tone: "error", text: err.message });
    }
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Stampa del menù"
      header={<PanelHeader t={t} title="Stampa del menù" subtitle="Da stampare o salvare in PDF" onBack={onBack} />}
      footer={(
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Printer} onClick={open}>Apri anteprima di stampa</TillButton>
        </>
      )}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <div style={{ display: "grid", gap: 6 }}>
          <SectionTitle t={t}>Lingua</SectionTitle>
          <Segmented t={t} label="Lingua del menù stampato" value={o.lang} onChange={set("lang")} options={langs.map((l) => ({ value: l.code, label: l.label }))} />
        </div>
        <SectionTitle t={t}>Contenuto</SectionTitle>
        <SwitchRow t={t} label="Prezzi" checked={o.prices} onChange={set("prices")} />
        <SwitchRow t={t} label="Foto dei piatti" checked={o.images} onChange={set("images")} />
        <SwitchRow t={t} label="Etichette (es. ROSSO)" checked={o.tags} onChange={set("tags")} />
        <SwitchRow t={t} label="Sottotitoli delle categorie" checked={o.subtitles} onChange={set("subtitles")} />
        <SwitchRow t={t} label="Nota e contatti in fondo" checked={o.footer} onChange={set("footer")} />
        <SwitchRow t={t} label="Data di stampa" checked={o.date} onChange={set("date")} />
        <SectionTitle t={t}>Impaginazione</SectionTitle>
        <SwitchRow t={t} label="Non spezzare una categoria tra due pagine" checked={o.avoidCategorySplit} onChange={set("avoidCategorySplit")}
          description="Acceso: una categoria che non ci sta passa tutta alla pagina dopo." />
        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Colonne</span>
          <Segmented t={t} label="Colonne" value={o.columns} onChange={set("columns")} options={[{ value: 1, label: "1 colonna" }, { value: 2, label: "2 colonne" }]} />
        </div>
        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Formato</span>
          <Segmented t={t} label="Formato" value={o.paperSize} onChange={set("paperSize")} options={[{ value: "A4", label: "A4" }, { value: "Letter", label: "Letter" }]} />
        </div>
        <SectionTitle t={t}>Categorie da stampare</SectionTitle>
        <div role="group" aria-label="Categorie da stampare" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {visibleCats.map((c) => {
            const included = !o.excludedCategoryIds.includes(c.id);
            return (
              <button key={c.id} type="button" aria-pressed={included} onClick={() => toggleCat(c.id)} className="mdp-btn" style={{
                minHeight: TOUCH, padding: "0 14px", borderRadius: 12, fontSize: 15, fontWeight: 600, cursor: "pointer", fontFamily: FONT,
                border: `1.5px solid ${included ? t.primary : t.line}`, background: included ? t.primary : t.card, color: included ? t.bg : t.ink,
                display: "inline-flex", alignItems: "center", gap: 6,
              }}>{included && <Check size={16} />}{c.name || "Senza nome"}</button>
            );
          })}
        </div>
      </div>
    </SidePanel>
  );
}
