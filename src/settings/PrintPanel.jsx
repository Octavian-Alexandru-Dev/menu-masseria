// Studio Stampa del menù (Impostazioni › Stampa del menù):
// impaginazione dal vivo a fogli reali, scelta del modello grafico salvabile
// sul menù (usato anche dal PDF dei clienti), esportazione PDF vettoriale
// diretta e apertura dell'anteprima di stampa del browser.
import React, { useMemo, useState } from "react";
import { Printer, Check, Download, Sparkles } from "lucide-react";
import site from "../../site.config.js";
import { LANGUAGES, THEMES, UI_STRINGS } from "../shared";
import { menuEdits } from "../menuEdit";
import { menuIdFor } from "../core/menus";
import {
  MENU_LAYOUTS, MENU_FRAMES, MENU_ORNAMENTS, MENU_DENSITIES, PAPER_SIZES,
  menuPrintStyleOf,
} from "../core/menuPrintStyle";
import { DEFAULT_PRINT_OPTIONS, buildPrintPayload, openPrintPreview } from "../menuPrint";
import { saveFile } from "../common/saveFile.js";
import { TOUCH, FONT, TillButton, SidePanel, SectionTitle, SwitchRow, Segmented, ChoiceChips, Notice } from "../TillUi";
import { PanelHeader, useSaver } from "./SettingsUi";
import MenuPagesPreview from "./MenuPagesPreview";

const logoBytes = async () => {
  try { const res = await fetch("/logo.jpg"); return res.ok ? await res.arrayBuffer() : null; } catch { return null; }
};

export default function PrintPanel({ t, menu, onPatch, onBack, sheet }) {
  const [savedStyle, setSavedStyle] = useState(() => menuPrintStyleOf(menu, { defaultPaper: "A4" }));
  const [style, setStyle] = useState(savedStyle);
  const [o, setO] = useState(() => ({ ...DEFAULT_PRINT_OPTIONS, paperSize: savedStyle.paperSize, columns: savedStyle.layout === "bistrot" ? 2 : 1 }));
  const [notice, setNotice] = useState(null);
  const [exporting, setExporting] = useState(false);
  const saver = useSaver(onPatch);

  const set = (key) => (value) => setO((cur) => ({ ...cur, [key]: value }));
  const setStyleKey = (key) => (value) => setStyle((cur) => ({ ...cur, [key]: value }));
  const langs = LANGUAGES.filter((l) => l.code === "it" || menu.translations?.[l.code]);
  const visibleCats = menu.categories.filter((c) => c.visible !== false);
  const toggleCat = (id) => setO((cur) => ({
    ...cur,
    excludedCategoryIds: cur.excludedCategoryIds.includes(id) ? cur.excludedCategoryIds.filter((x) => x !== id) : [...cur.excludedCategoryIds, id],
  }));

  const payload = useMemo(
    () => buildPrintPayload(menu, { ...o, paperSize: style.paperSize, columns: style.layout === "bistrot" ? 2 : 1, printStyle: style }),
    [menu, o, style],
  );

  const dirtyStyle = JSON.stringify(style) !== JSON.stringify(savedStyle);

  const saveModel = async () => {
    setNotice(null);
    if (!dirtyStyle) { saver.setNotice({ tone: "info", text: "Nessuna modifica al modello da salvare." }); return; }
    if (await saver.run(menuEdits.updateFields({ printStyle: style }), "Modello del menù salvato.")) {
      setSavedStyle(style);
    }
  };

  const downloadVectorPdf = async () => {
    setNotice(null);
    if (!payload) { setNotice({ tone: "error", text: "Nessun piatto da stampare con queste scelte (controlla le categorie)." }); return; }
    setExporting(true);
    try {
      const [{ menuPdf }, logo] = await Promise.all([import("../menuPdf"), logoBytes()]);
      const ui = UI_STRINGS[payload.lang] || UI_STRINGS.it;
      const address = site.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
      const bytes = await menuPdf({
        payload,
        theme: THEMES[payload.theme] || THEMES.minimal,
        ui,
        logo,
        address,
        qrUrl: site.url,
        style,
      });
      const base = menuIdFor(["menu", payload.restaurantName, payload.variant?.name].filter(Boolean).join(" "));
      await saveFile(`${base}${payload.lang === "it" ? "" : `-${payload.lang}`}.pdf`, new Blob([bytes], { type: "application/pdf" }));
      setNotice({ tone: "ok", text: "PDF pronto e scaricato." });
    } catch (err) {
      console.error("[stampa-menu] Esportazione PDF fallita:", err);
      setNotice({ tone: "error", text: "Impossibile preparare il PDF. Riprova." });
    } finally {
      setExporting(false);
    }
  };

  const open = () => {
    setNotice(null);
    if (!payload) { setNotice({ tone: "error", text: "Nessun piatto da stampare con queste scelte (controlla le categorie)." }); return; }
    try {
      openPrintPreview({ ...payload, qrUrl: site.url });
      setNotice({ tone: "ok", text: "Anteprima aperta in una nuova scheda: usa «Salva come PDF» nella stampa per ottenere un file." });
    } catch (err) {
      setNotice({ tone: "error", text: err.message });
    }
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Stampa del menù"
      header={<PanelHeader t={t} title="Stampa del menù" subtitle="Modello grafico, fogli dal vivo e PDF" onBack={onBack} />}
      footer={(
        <>
          <Notice notice={notice || saver.notice} />
          <TillButton t={t} variant="primary" size={56} icon={Download} disabled={exporting} onClick={downloadVectorPdf}>
            {exporting ? "Preparazione PDF…" : "Scarica PDF"}
          </TillButton>
          <div style={{ display: "grid", gridTemplateColumns: onPatch ? "1fr 1fr" : "1fr", gap: 10 }}>
            {onPatch && (
              <TillButton t={t} size={TOUCH} icon={Sparkles} disabled={saver.busy} onClick={saveModel}>
                {saver.busy ? "Salvataggio…" : "Salva modello"}
              </TillButton>
            )}
            <TillButton t={t} size={TOUCH} icon={Printer} onClick={open}>Apri anteprima di stampa</TillButton>
          </div>
        </>
      )}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <MenuPagesPreview t={t} payload={payload} style={style} />

        <div style={{ display: "grid", gap: 8 }}>
          <SectionTitle t={t}>Impaginazione</SectionTitle>
          <ChoiceChips
            t={t}
            label="Impaginazione del menù"
            value={style.layout}
            onChange={setStyleKey("layout")}
            options={MENU_LAYOUTS.map((l) => ({ value: l.key, label: l.label }))}
          />
          <div style={{ fontSize: 14, color: t.inkSoft, fontFamily: FONT }}>
            {MENU_LAYOUTS.find((l) => l.key === style.layout)?.description}
          </div>
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft, fontFamily: FONT }}>Cornice della pagina</span>
          <Segmented
            t={t}
            label="Cornice della pagina"
            value={style.frame}
            onChange={setStyleKey("frame")}
            options={MENU_FRAMES.map((f) => ({ value: f.key, label: f.label }))}
          />
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft, fontFamily: FONT }}>Ornamenti e divisori</span>
          <ChoiceChips
            t={t}
            label="Ornamenti del menù"
            value={style.ornament}
            onChange={setStyleKey("ornament")}
            options={MENU_ORNAMENTS.map((orn) => ({ value: orn.key, label: orn.label }))}
          />
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft, fontFamily: FONT }}>Respiro del testo</span>
          <Segmented
            t={t}
            label="Respiro del testo"
            value={style.density}
            onChange={setStyleKey("density")}
            options={MENU_DENSITIES.map((d) => ({ value: d.key, label: d.label }))}
          />
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft, fontFamily: FONT }}>Formato</span>
          <Segmented
            t={t}
            label="Formato"
            value={style.paperSize}
            onChange={setStyleKey("paperSize")}
            options={Object.values(PAPER_SIZES).map((p) => ({ value: p.key, label: p.label }))}
          />
        </div>

        <SwitchRow t={t} label="Codice QR del menù in fondo" checked={style.showQr} onChange={setStyleKey("showQr")}
          description="Stampa un piccolo QR sull'ultima pagina per aprire il menù digitale sul telefono." />

        <SwitchRow t={t} label="Non spezzare una categoria tra due pagine" checked={o.avoidCategorySplit} onChange={set("avoidCategorySplit")}
          description="Acceso: una categoria che non ci sta passa tutta alla pagina dopo." />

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
