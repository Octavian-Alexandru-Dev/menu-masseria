// Traduzioni: automatiche per i testi che mancano, ognuna correggibile a mano
// (core/menuTranslations.js).
import React, { useState } from "react";
import { Check, Trash2, Sparkles } from "lucide-react";
import { LANGUAGES, countMissingTranslations, generateMissingTranslations } from "../shared";
import { menuEdits } from "../menuEdit";
import { confirmAction } from "../confirmDialog";
import { TillButton, SidePanel, SectionTitle, Field, Segmented, Notice, tillInputStyle } from "../TillUi";
import { useSaver, changedFields, PanelHeader } from "./SettingsUi";
import { translatableTexts, getPath, setPath } from "../core/menuTranslations.js";

function TranslationTexts({ t, menu, lang, onPatch }) {
  const rows = translatableTexts(menu, menu.translations?.[lang]);
  const read = () => Object.fromEntries(rows.map((r) => [r.path, getPath(menu.translations?.[lang], r.path) ?? ""]));
  const [opened, setOpened] = useState(read);
  const [values, setValues] = useState(opened);
  const saver = useSaver(onPatch);
  const input = tillInputStyle(t);
  const changed = changedFields(values, opened);
  const count = Object.keys(changed).length;

  const save = async () => {
    const texts = {};
    Object.entries(changed).forEach(([path, value]) => setPath(texts, path, value));
    if (await saver.run(menuEdits.updateTranslationTexts(lang, texts), "Traduzioni salvate.")) setOpened(values);
  };

  let lastGroup = null;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      {rows.map((r) => {
        const header = r.group !== lastGroup ? <SectionTitle t={t} color={t.secondary} style={{ marginTop: 8 }}>{r.group}</SectionTitle> : null;
        lastGroup = r.group;
        return (
          <React.Fragment key={r.path}>
            {header}
            <Field t={t} label={r.label} hint={r.source ? `Italiano: ${r.source}` : "In italiano non c'è: svuotalo per non mostrarlo."}>
              {r.multiline
                ? <textarea aria-label={`${r.label} (${lang.toUpperCase()})`} rows={2} value={values[r.path]} onChange={(e) => setValues((v) => ({ ...v, [r.path]: e.target.value }))}
                    style={{ ...input, minHeight: 80, padding: "12px 14px", resize: "vertical", lineHeight: 1.4 }} />
                : <input aria-label={`${r.label} (${lang.toUpperCase()})`} style={input} value={values[r.path]} onChange={(e) => setValues((v) => ({ ...v, [r.path]: e.target.value }))} />}
            </Field>
          </React.Fragment>
        );
      })}
      <div style={{ position: "sticky", bottom: 0, background: t.card, padding: "10px 0", display: "grid", gap: 8 }}>
        <Notice notice={saver.notice} />
        <TillButton t={t} variant="primary" size={56} icon={Check} disabled={saver.busy || count === 0} onClick={save}>
          {saver.busy ? "Salvataggio…" : count > 0 ? `Salva ${count} ${count === 1 ? "testo" : "testi"}` : "Salva i testi"}
        </TillButton>
      </div>
    </div>
  );
}

export default function TranslationsPanel({ t, menu, onPatch, onBack, sheet }) {
  const langs = LANGUAGES.filter((l) => l.code !== "it");
  const [lang, setLang] = useState(langs[0].code);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  // Bumped after an automatic translation or a removal: the texts below
  // reload from the saved translation.
  const [version, setVersion] = useState(0);
  const translation = menu.translations?.[lang];
  const missing = countMissingTranslations(menu, translation);
  const label = (code) => langs.find((l) => l.code === code)?.label || code.toUpperCase();

  const generate = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const updated = await generateMissingTranslations(menu, lang, translation);
      await onPatch(menuEdits.setTranslation(lang, updated));
      setVersion((v) => v + 1);
      setNotice({ tone: "ok", text: `Traduzione ${label(lang)} aggiornata.` });
    } catch (err) {
      setNotice({ tone: "error", text: err?.message || "Traduzione non riuscita: riprova." });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    const confirmed = await confirmAction({
      title: `Eliminare la traduzione ${label(lang)}?`,
      message: "I clienti che scelgono questa lingua vedranno il menù in italiano finché non la generi di nuovo.",
      confirmLabel: "Elimina traduzione",
      danger: true,
    });
    if (!confirmed) return;
    setBusy(true);
    setNotice(null);
    try {
      await onPatch(menuEdits.removeTranslation(lang));
      setVersion((v) => v + 1);
      setNotice({ tone: "ok", text: `Traduzione ${label(lang)} eliminata.` });
    } catch (err) {
      setNotice({ tone: "error", text: err?.message || "Eliminazione non riuscita: riprova." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Traduzioni"
      header={<PanelHeader t={t} title="Traduzioni" subtitle="Il menù dei clienti nelle altre lingue" onBack={onBack} />}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <Segmented t={t} label="Lingua" value={lang} onChange={(v) => { setLang(v); setNotice(null); }}
          options={langs.map((l) => {
            const m = countMissingTranslations(menu, menu.translations?.[l.code]);
            return { value: l.code, label: m > 0 ? `${l.label} · ${m}` : l.label };
          })} />
        <div style={{ padding: 14, borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg, display: "grid", gap: 10 }}>
          <div style={{ fontSize: 17, fontWeight: 600 }}>
            {!translation ? `Nessuna traduzione ${label(lang)}` : missing > 0 ? `${missing} ${missing === 1 ? "testo" : "testi"} da tradurre` : "Traduzione completa"}
          </div>
          <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>
            La traduzione automatica riempie solo i testi mancanti (es. un piatto nuovo): quelli già corretti a mano restano come sono. Si salva subito.
          </div>
          {(missing > 0 || !translation) && (
            <TillButton t={t} variant="primary" icon={Sparkles} disabled={busy} onClick={generate}>
              {busy ? "Traduzione…" : `Traduci in automatico (${label(lang)})`}
            </TillButton>
          )}
          {translation && <TillButton t={t} variant="danger" icon={Trash2} disabled={busy} onClick={remove}>Elimina traduzione {label(lang)}</TillButton>}
          <Notice notice={notice} />
        </div>
        {translation && (
          <>
            <SectionTitle t={t}>Correggi i testi a mano</SectionTitle>
            <TranslationTexts key={`${lang}-${version}`} t={t} menu={menu} lang={lang} onPatch={onPatch} />
          </>
        )}
      </div>
    </SidePanel>
  );
}
