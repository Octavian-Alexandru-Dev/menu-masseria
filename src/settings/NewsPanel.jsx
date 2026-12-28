import React, { useState, useEffect } from "react";
import { ChevronRight, Check, Trash2, Plus, Megaphone } from "lucide-react";
import { confirmAction } from "../confirmDialog";
import { FONT, STATUS, TillButton, SidePanel, SectionTitle, Field, SwitchRow, Segmented, Notice, tillInputStyle } from "../TillUi";
import { subscribeSiteNews, saveSiteNews, deleteSiteNews, todayInRome } from "../siteNewsData";
import {
  NEWS_KINDS, NEWS_TITLE_MAX, NEWS_TEXT_MAX, NEWS_PRICE_MAX, NEWS_ON_SITE_MAX, NEWS_STATUS_LABEL, newsKindLabel, newsStatus, newsForStaff, normalizeNews, newsWhen, emptyNews,
} from "../core/siteNews";
import { PanelHeader } from "./SettingsUi";

const NEWS_STATUS_COLOR = { live: STATUS.ok, scheduled: STATUS.waiting, draft: "#5c554b", expired: "#5c554b" };

// Serate, offerte e avvisi nella sezione "In evidenza" della landing
// (masseria-della-piana.it): l'elenco con lo stato di ognuna, poi una
// novità alla volta (nuova o da cambiare). Stessa pagina alla cassa e sul
// telefono; le scrivono il proprietario e gli amministratori.
export default function NewsPanel({ t, onBack, sheet }) {
  const [items, setItems] = useState(null);
  const [editing, setEditing] = useState(null); // null = elenco, { item, values }
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const today = todayInRome();
  const input = tillInputStyle(t);

  useEffect(() => subscribeSiteNews(setItems, (err) => {
    console.error("[menu] Lettura novità fallita:", err);
    setNotice({ tone: "error", text: "Impossibile leggere le novità del sito." });
  }), []);

  const open = (item) => {
    setNotice(null);
    setEditing({
      item,
      values: item
        ? { kind: item.kind, title: item.title || "", text: item.text || "", eventDate: item.eventDate || "", price: item.price || "", showFrom: item.showFrom || "", showUntil: item.showUntil || "", published: item.published !== false }
        : emptyNews(today),
    });
  };
  const close = () => { setNotice(null); setEditing(null); };
  const set = (key) => (value) => { setNotice(null); setEditing((e) => ({ ...e, values: { ...e.values, [key]: value?.target ? value.target.value : value } })); };
  const writeError = (err, fallback) => (err?.code === "permission-denied"
    ? "Solo il proprietario o un amministratore può cambiare le novità del sito."
    : err?.errors ? err.message : fallback);

  const save = async () => {
    const { errors } = normalizeNews(editing.values);
    if (errors.length) { setNotice({ tone: "error", text: errors[0] }); return; }
    setBusy(true);
    setNotice(null);
    try {
      await saveSiteNews(editing.values, editing.item);
      setEditing(null);
      setNotice({ tone: "ok", text: editing.values.published ? "Salvata: il sito la mostra nelle date scelte." : "Salvata, non pubblicata." });
    } catch (err) {
      console.error("[menu] Salvataggio novità fallito:", err);
      setNotice({ tone: "error", text: writeError(err, "Salvataggio non riuscito. Verifica la connessione e riprova.") });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const confirmed = await confirmAction({
      title: `Eliminare «${editing.item.title}»?`,
      message: "Sparisce dal sito e da questo elenco. Per toglierla solo dal sito, disattiva «Pubblicata sul sito».",
      confirmLabel: "Elimina",
      danger: true,
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await deleteSiteNews(editing.item.id);
      setEditing(null);
      setNotice({ tone: "ok", text: "Novità eliminata." });
    } catch (err) {
      console.error("[menu] Eliminazione novità fallita:", err);
      setNotice({ tone: "error", text: writeError(err, "Eliminazione non riuscita. Riprova.") });
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    const v = editing.values;
    const title = editing.item ? "Modifica novità" : "Nuova novità";
    return (
      <SidePanel t={t} sheet={sheet} label={title}
        header={<PanelHeader t={t} title={title} subtitle="In evidenza sul sito" onBack={close} backLabel="Novità" />}
        footer={(
          <>
            <Notice notice={notice} />
            <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy} onClick={save}>
              {busy ? "Salvataggio…" : "Salva"}
            </TillButton>
          </>
        )}>
        <div style={{ display: "grid", gap: 18, paddingTop: 6 }}>
          <div style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Tipo</span>
            <Segmented t={t} label="Tipo" value={v.kind} onChange={set("kind")} options={NEWS_KINDS} />
          </div>
          <Field t={t} label="Titolo" hint={v.kind === "event" ? "Es. «Cenone di Capodanno», «Pranzo di Pasquetta»." : "Es. «Menù degustazione per due», «Chiusi per ferie»."}>
            <input aria-label="Titolo" style={input} maxLength={NEWS_TITLE_MAX} value={v.title} onChange={set("title")} />
          </Field>
          <Field t={t} label="Testo" hint="Cosa comprende, orari, come prenotare. Si legge sul sito così com'è.">
            <textarea aria-label="Testo" rows={4} maxLength={NEWS_TEXT_MAX} value={v.text} onChange={set("text")}
              style={{ ...input, minHeight: 110, padding: "12px 14px", resize: "vertical", lineHeight: 1.4 }} />
          </Field>
          {v.kind === "event" && (
            <Field t={t} label="Data della serata">
              <input type="date" aria-label="Data della serata" style={input} value={v.eventDate} onChange={set("eventDate")} />
            </Field>
          )}
          <Field t={t} label="Prezzo (facoltativo)" hint="Come va scritto, es. «€ 60 a persona, bevande incluse».">
            <input aria-label="Prezzo" style={input} maxLength={NEWS_PRICE_MAX} value={v.price} onChange={set("price")} />
          </Field>
          <SectionTitle t={t}>Quando si vede</SectionTitle>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
            <Field t={t} label="Dal">
              <input type="date" aria-label="Visibile dal" style={input} value={v.showFrom} onChange={set("showFrom")} />
            </Field>
            <Field t={t} label="Al" hint={v.kind === "event" ? "Vuoto: fino alla serata." : "Vuoto: finché non la togli."}>
              <input type="date" aria-label="Visibile fino al" style={input} min={v.showFrom || undefined} value={v.showUntil} onChange={set("showUntil")} />
            </Field>
          </div>
          <SwitchRow t={t} label="Pubblicata sul sito" checked={v.published} onChange={set("published")}
            description="Spenta, resta qui ma il sito non la mostra." />
          {editing.item && (
            <TillButton t={t} variant="danger" icon={Trash2} disabled={busy} onClick={remove}>Elimina</TillButton>
          )}
        </div>
      </SidePanel>
    );
  }

  const list = items ? newsForStaff(items, today) : null;
  return (
    <SidePanel t={t} sheet={sheet} label="Novità sul sito"
      header={<PanelHeader t={t} title="Novità sul sito" subtitle="Serate, offerte e avvisi in evidenza" onBack={onBack} />}
      footer={(
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Plus} onClick={() => open(null)}>Nuova novità</TillButton>
        </>
      )}>
      <div style={{ display: "grid", gap: 10, paddingTop: 6 }}>
        <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>
          Compaiono in cima alla pagina principale del sito nelle date scelte (al massimo {NEWS_ON_SITE_MAX} insieme, prima le serate più vicine).
        </div>
        {!list ? (
          <div style={{ color: t.inkSoft, fontSize: 16 }}>Caricamento…</div>
        ) : list.length === 0 ? (
          <div style={{ color: t.inkSoft, fontSize: 16 }}>Nessuna novità. Aggiungi una serata (Natale, Capodanno, Pasquetta…), un'offerta o un avviso.</div>
        ) : list.map((item) => {
          const status = newsStatus(item, today);
          const when = newsWhen(item);
          return (
            <button key={item.id} type="button" onClick={() => open(item)} className="mdp-btn" aria-label={`${item.title}, ${NEWS_STATUS_LABEL[status]}`} style={{
              display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 68, padding: "10px 14px",
              borderRadius: 14, border: `1.5px solid ${status === "live" ? t.primary : t.line}`, background: t.card, color: t.ink,
              textAlign: "left", cursor: "pointer", fontFamily: FONT, opacity: status === "expired" ? 0.7 : 1,
            }}>
              <Megaphone size={20} color={t.primary} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: t.inkSoft, textTransform: "uppercase", letterSpacing: 0.5 }}>{newsKindLabel(item.kind)}</span>
                <span style={{ display: "block", fontSize: 17, fontWeight: 600, overflowWrap: "anywhere" }}>{item.title}</span>
                {when && <span style={{ display: "block", fontSize: 14, color: t.inkSoft, marginTop: 2 }}>{when}</span>}
              </span>
              <span style={{ fontSize: 13, fontWeight: 700, color: NEWS_STATUS_COLOR[status], textAlign: "right", maxWidth: 96 }}>{NEWS_STATUS_LABEL[status]}</span>
              <ChevronRight size={20} color={t.inkSoft} style={{ flexShrink: 0 }} />
            </button>
          );
        })}
      </div>
    </SidePanel>
  );
}
