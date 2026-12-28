// Settings of the menu editor (TillMenu.jsx > "Impostazioni"), the same on
// the till (side panel) and on phones (full-screen pages): everything about
// the menu that isn't a dish or a category.
//
//  - Locale e grafica: name, place, opening line, footer note, theme;
//  - Coperto e ricerca: cover charge per person, dish search on/off;
//  - Ordini e prenotazioni: quick discounts, booking times
//    (core/orderingOptions.js);
//  - Sala e tavoli: the standard room, drawn on the map (RoomEditor.jsx);
//  - Preparazioni: how many of each thing per person (core/prospetto.js);
//  - Link e social: review buttons and social/shop links in the footer;
//  - Traduzioni: automatic translation of the missing texts, every text
//    correctable by hand, a language removed;
//  - Novità sul sito: events, offers and notices shown in "In evidenza" on
//    the landing page (src/core/siteNews.js, siteNewsData.js);
//  - Personale: who can sign in to the staff area, and with which role
//    (new accounts are created right here, see staffData.js), plus who is
//    the owner;
//  - Blocco cassa: the till's PIN lock (TillLock.jsx);
//  - Stampa stato HACCP: days and time of the till's HACCP status ticket
//    (haccpPrint.js), plus "Stampa ora";
//  - Stampa del menù: printable version (PDF from the browser's print);
//  - Backup: download the whole menu as JSON, restore it.
//
// As everywhere in the editor: form edits apply only on "Salva" and write
// only what changed since the page opened (menuEdit.js, one transaction on
// the menu as it is on the server — MenuApp.jsx > handlePatch).
import React, { useState, useEffect } from "react";
import {
  Store, Coins, Link2, Languages, Users, Printer, DatabaseBackup, Eye, ChevronRight, Check, Keyboard,
  Download, Upload, Trash2, Sparkles, Plus, UserRound, EyeOff, KeyRound, Crown, ClipboardCheck, Megaphone, CalendarClock, ChefHat, Map as MapIcon,
} from "lucide-react";
import { THEMES, LANGUAGES, BackButton, Logo, GlobalStyle, formatCentsAsPrice, parsePriceToCents, countMissingTranslations, generateMissingTranslations } from "./shared";
import { menuEdits, combineEdits } from "./menuEdit";
import { quickDiscounts, parseDiscounts, reservationSlotSettings, slotTimes } from "./core/orderingOptions";
import { parsePreparations, preparations, preparationText } from "./core/prospetto";
import RoomEditor from "./RoomEditor";
import { parseMenuJsonFile, downloadMenuJson } from "./menuBackup";
import { DEFAULT_PRINT_OPTIONS, buildPrintPayload, openPrintPreview } from "./menuPrint";
import {
  MIN_PASSWORD_LENGTH, OWNER_ROLE, staffRoleLabel, assignableRoles, canManageStaff, subscribeStaff, subscribeOwner, saveStaffMember,
  createStaffMember, removeStaffMember, claimOwnership, transferOwnership, staffAccountErrorMessage, staffLoginLabel,
} from "./staffData";
import { isValidUsername, normalizeUsername, USERNAME_MIN_LENGTH, USERNAME_MAX_LENGTH } from "./staffUsername";
import { auth } from "./firebase-auth";
import { confirmAction } from "./confirmDialog";
import { subscribeTillLock, saveTillLock, isValidPin, LOCK_TIMEOUTS, PIN_MIN_LENGTH, PIN_MAX_LENGTH } from "./tillLockData";
import { PinDots, pressPinKey } from "./TillLock";
import {
  TOUCH, FONT, STATUS, TillButton, SidePanel, SectionTitle, Field, SwitchRow, Segmented, PriceKeypad, Keypad, Notice, tillInputStyle,
  Stepper, ToggleGroup, PrintStatusLine,
} from "./TillUi";
import { WEEKDAYS, subscribeHaccpPrint, saveHaccpPrint, nextPrintAt, describePrintAt } from "./haccpPrint";
import { enqueueHaccpStatusPrint } from "./printJobs";
import { usePrintJob } from "./usePrintJob";
import { subscribeSiteNews, saveSiteNews, deleteSiteNews, todayInRome } from "./siteNewsData";
import {
  NEWS_KINDS, NEWS_TITLE_MAX, NEWS_TEXT_MAX, NEWS_PRICE_MAX, NEWS_ON_SITE_MAX, NEWS_STATUS_LABEL, newsKindLabel, newsStatus, newsForStaff, normalizeNews,
} from "./core/siteNews";

// Saving state shared by the panels: busy flag + one-line outcome.
export function useSaver(onPatch) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const run = async (edit, okText) => {
    setBusy(true);
    setNotice(null);
    try {
      await onPatch(edit);
      if (okText) setNotice({ tone: "ok", text: okText });
      return true;
    } catch (err) {
      setNotice({ tone: "error", text: err?.message || "Salvataggio non riuscito." });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, notice, setNotice, run };
}

// Only the entries of `current` that differ from `opened`.
function changedFields(current, opened) {
  return Object.fromEntries(Object.entries(current).filter(([key, value]) => value !== opened[key]));
}

function PanelHeader({ t, title, subtitle, onBack, backLabel = "Impostazioni" }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <BackButton t={t} onClick={onBack} label={backLabel} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.2 }}>{title}</div>
        {subtitle && <div style={{ fontSize: 14, color: t.inkSoft }}>{subtitle}</div>}
      </div>
    </div>
  );
}

function SaveFooter({ t, saver, onSave, disabled, label = "Salva" }) {
  return (
    <>
      <Notice notice={saver.notice} />
      <TillButton t={t} variant="primary" size={60} icon={Check} disabled={saver.busy || disabled} onClick={onSave}>
        {saver.busy ? "Salvataggio…" : label}
      </TillButton>
    </>
  );
}

/* ----------------------------------- hub ----------------------------------- */

const PAGES = [
  { key: "identity", label: "Locale e grafica", description: "Nome, località, frasi del menù, colori", icon: Store },
  { key: "coperto", label: "Coperto e ricerca", description: "Coperto a persona, ricerca dei piatti", icon: Coins },
  { key: "ordering", label: "Ordini e prenotazioni", description: "Sconti rapidi, orari prenotabili", icon: CalendarClock },
  { key: "room", label: "Sala e tavoli", description: "La piantina: tavoli, posti, panche, arredi", icon: MapIcon },
  { key: "preparations", label: "Preparazioni", description: "Quante cose preparare a persona, nel prospetto per la cucina", icon: ChefHat },
  { key: "links", label: "Link e social", description: "Recensioni, Instagram, Facebook, shop", icon: Link2 },
  { key: "translations", label: "Traduzioni", description: "Inglese, spagnolo, tedesco, francese", icon: Languages },
  { key: "news", label: "Novità sul sito", description: "Serate, offerte e avvisi in evidenza sulla pagina principale", icon: Megaphone },
  { key: "staff", label: "Personale", description: "Chi accede all'area riservata e con quale ruolo", icon: Users },
  { key: "tillLock", label: "Blocco cassa", description: "PIN per sbloccare la cassa, dopo quanto si blocca", icon: KeyRound },
  { key: "haccpPrint", label: "Stampa stato HACCP", description: "Scontrino dei registri HACCP alla cassa: giorni e ora", icon: ClipboardCheck },
  { key: "print", label: "Stampa del menù", description: "Versione da stampare o salvare in PDF", icon: Printer },
  { key: "backup", label: "Backup", description: "Scarica o ripristina tutto il menù", icon: DatabaseBackup },
];

function HubRow({ t, icon: Icon, label, description, badge, onClick }) {
  return (
    <button type="button" onClick={onClick} className="mdp-btn" style={{
      display: "flex", alignItems: "center", gap: 14, width: "100%", minHeight: 68, padding: "10px 14px",
      borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, textAlign: "left", cursor: "pointer", fontFamily: FONT,
    }}>
      <span style={{ width: 40, height: 40, borderRadius: 12, background: `${t.primary}14`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon size={21} color={t.primary} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{label}</span>
        {description && <span style={{ display: "block", fontSize: 14, color: t.inkSoft, marginTop: 2 }}>{description}</span>}
      </span>
      {badge && <span style={{ fontSize: 13, fontWeight: 700, color: STATUS.waiting, whiteSpace: "nowrap" }}>{badge}</span>}
      <ChevronRight size={20} color={t.inkSoft} />
    </button>
  );
}

function SettingsHub({ t, menu, sheet, onOpen, onClose, onPreview }) {
  const missing = LANGUAGES.filter((l) => l.code !== "it").reduce((s, l) => s + countMissingTranslations(menu, menu.translations?.[l.code]), 0);
  return (
    <SidePanel t={t} sheet={sheet} label="Impostazioni del menù"
      header={<PanelHeader t={t} title="Impostazioni del menù" onBack={onClose} backLabel={sheet ? "Piatti" : "Categoria"} />}>
      <div style={{ display: "grid", gap: 10, paddingTop: 6 }}>
        {PAGES.map((p) => (
          <HubRow key={p.key} t={t} icon={p.icon} label={p.label} description={p.description}
            badge={p.key === "translations" && missing > 0 ? `${missing} da tradurre` : null}
            onClick={() => onOpen(p.key)} />
        ))}
        {onPreview && (
          <HubRow t={t} icon={Eye} label="Vedi il menù dei clienti" description="Apre il menù pubblico com'è adesso" onClick={onPreview} />
        )}
      </div>
    </SidePanel>
  );
}

/* --------------------------------- identity --------------------------------- */

function IdentityPanel({ t, menu, onPatch, onBack, sheet }) {
  const [opened, setOpened] = useState(() => ({
    restaurantName: menu.restaurantName || "", location: menu.location || "", tagline: menu.tagline || "",
    footerNote: menu.footerNote || "", theme: menu.theme || "minimal",
  }));
  const [values, setValues] = useState(opened);
  const saver = useSaver(onPatch);
  const input = tillInputStyle(t);
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));
  const changed = changedFields(values, opened);

  const save = async () => {
    if (Object.keys(changed).length === 0) { saver.setNotice({ tone: "info", text: "Nessuna modifica da salvare." }); return; }
    if (await saver.run(menuEdits.updateFields(changed), "Salvato.")) setOpened(values);
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Locale e grafica"
      header={<PanelHeader t={t} title="Locale e grafica" onBack={onBack} />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} />}>
      <div style={{ display: "grid", gap: 18, paddingTop: 6 }}>
        <Field t={t} label="Nome del ristorante"><input aria-label="Nome del ristorante" style={input} value={values.restaurantName} onChange={set("restaurantName")} /></Field>
        <Field t={t} label="Località"><input aria-label="Località" style={input} value={values.location} onChange={set("location")} /></Field>
        <Field t={t} label="Frase di apertura" hint="Sotto il nome, in cima al menù."><input aria-label="Frase di apertura" style={input} value={values.tagline} onChange={set("tagline")} /></Field>
        <Field t={t} label="Nota a piè di pagina"><input aria-label="Nota a piè di pagina" style={input} value={values.footerNote} onChange={set("footerNote")} /></Field>
        <div>
          <SectionTitle t={t} style={{ marginBottom: 8 }}>Grafica del menù</SectionTitle>
          <div role="group" aria-label="Grafica del menù" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 8 }}>
            {Object.entries(THEMES).map(([key, th]) => {
              const active = values.theme === key;
              return (
                <button key={key} type="button" aria-pressed={active} onClick={() => setValues((v) => ({ ...v, theme: key }))} className="mdp-btn" style={{
                  minHeight: 64, padding: "8px 12px", borderRadius: 12, cursor: "pointer", fontFamily: FONT, textAlign: "left",
                  border: `${active ? 3 : 1.5}px solid ${active ? t.ink : t.line}`, background: th.bg, color: th.ink,
                  display: "flex", alignItems: "center", gap: 10,
                }}>
                  {/* Due pallini (primario + accento): i temi su bianco hanno lo
                      stesso sfondo, li distingue il colore. */}
                  <span aria-hidden="true" style={{ display: "flex", flexShrink: 0 }}>
                    <span style={{ width: 22, height: 22, borderRadius: 11, background: th.primary, border: `2px solid ${th.line}` }} />
                    <span style={{ width: 22, height: 22, borderRadius: 11, background: th.accent, border: `2px solid ${th.line}`, marginLeft: -8 }} />
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{th.name}{active && <span style={{ display: "block", fontSize: 12, fontWeight: 700 }}>scelta</span>}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </SidePanel>
  );
}

/* ---------------------------- coperto e ricerca ---------------------------- */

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

function CopertoPanel({ t, menu, onPatch, onBack, sheet }) {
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

/* --------------------------- ordini e prenotazioni --------------------------- */

const SLOT_STEPS = [15, 30, 60].map((m) => ({ value: m, label: `${m} minuti` }));

function OrderingPanel({ t, menu, onPatch, onBack, sheet }) {
  const values = () => {
    const s = reservationSlotSettings(menu);
    return {
      discounts: quickDiscounts(menu).join(", "), step: s.stepMinutes,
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
    const { discounts: discountsChanged, ...slotsChanged } = changed;
    if (Object.keys(changed).length === 0) { saver.setNotice({ tone: "info", text: "Nessuna modifica da salvare." }); return; }
    const edit = menuEdits.updateFields({
      ...(discountsChanged !== undefined ? { quickDiscounts: discounts } : null),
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
      </div>
    </SidePanel>
  );
}

/* ------------------------------- preparazioni ------------------------------- */

function PreparationsPanel({ t, menu, onPatch, onBack, sheet }) {
  const [rows, setRows] = useState(() => preparations(menu));
  const saver = useSaver(onPatch);
  const set = (i, fields) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...fields } : r)));
  const save = () => {
    const { value, error } = parsePreparations(rows);
    if (error) saver.setNotice({ tone: "error", text: error });
    else saver.run(menuEdits.updateFields({ preparations: value }), "Salvato.");
  };
  return (
    <SidePanel t={t} sheet={sheet} label="Preparazioni"
      header={<PanelHeader t={t} title="Preparazioni" onBack={onBack} />}
      footer={<SaveFooter t={t} saver={saver} onSave={save} />}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
          Quello che la cucina prepara per ogni cliente. Il prospetto (Tavoli › Piantina › Prospetto) fa i conti sulle persone del turno, gruppo per gruppo.
        </div>
        {rows.map((r, i) => (
          <div key={r.id} role="group" aria-label={r.name || "Nuova preparazione"} style={{ display: "grid", gap: 12, padding: 14, borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg }}>
            <Field t={t} label="Nome"><input aria-label="Nome della preparazione" value={r.name} maxLength={18} placeholder="es. Tagliere" onChange={(e) => set(i, { name: e.target.value })} style={tillInputStyle(t)} /></Field>
            <Stepper t={t} label="Per adulto" size={TOUCH} value={r.adults} onChange={(adults) => set(i, { adults })} />
            <Stepper t={t} label="Per bambino" size={TOUCH} value={r.children} onChange={(children) => set(i, { children })} />
            <Stepper t={t} label="Ogni quante persone" min={1} size={TOUCH} value={r.every} onChange={(every) => set(i, { every })} />
            <div style={{ fontSize: 15, fontWeight: 600 }}>{preparationText(r)}</div>
            <TillButton t={t} variant="danger" size={TOUCH} icon={Trash2} onClick={() => setRows((list) => list.filter((_, j) => j !== i))}>Togli</TillButton>
          </div>
        ))}
        <TillButton t={t} icon={Plus} onClick={() => setRows((list) => [...list, { id: `prep-${Date.now()}`, name: "", adults: 1, children: 1, every: 1 }])}>Aggiungi preparazione</TillButton>
      </div>
    </SidePanel>
  );
}

/* ------------------------------- link e social ------------------------------- */

const LINKS = [
  { group: "reviewLinks", key: "google", label: "Recensione Google", placeholder: "https://g.page/r/…/review" },
  { group: "reviewLinks", key: "tripadvisor", label: "Recensione TripAdvisor", placeholder: "https://www.tripadvisor.it/UserReview…" },
  { group: "socialLinks", key: "instagram", label: "Instagram", placeholder: "https://www.instagram.com/…" },
  { group: "socialLinks", key: "facebook", label: "Facebook", placeholder: "https://www.facebook.com/…" },
  { group: "socialLinks", key: "shop", label: "Shop online", placeholder: "https://…" },
];
const linkId = (l) => `${l.group}.${l.key}`;

function LinksPanel({ t, menu, onPatch, onBack, sheet }) {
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

/* -------------------------------- traduzioni -------------------------------- */

// Every text of the menu that has a translation, as [path, Italian text]:
// path is "tagline", "categories.<cat>.name", "categories.<cat>.items.<item>.description"…
function translatableTexts(menu) {
  const rows = [];
  const add = (group, path, label, source, multiline = false) => {
    if ((source || "").trim()) rows.push({ group, path, label, source, multiline });
  };
  add("Locale", "restaurantName", "Nome del ristorante", menu.restaurantName);
  add("Locale", "tagline", "Frase di apertura", menu.tagline);
  add("Locale", "footerNote", "Nota a piè di pagina", menu.footerNote);
  menu.categories.forEach((c) => {
    const g = c.name || "Senza nome";
    add(g, `categories.${c.id}.name`, "Nome della categoria", c.name);
    add(g, `categories.${c.id}.subtitle`, "Sottotitolo", c.subtitle);
    c.items.forEach((it) => {
      const base = `categories.${c.id}.items.${it.id}`;
      add(g, `${base}.name`, `${it.name} — nome`, it.name);
      add(g, `${base}.description`, `${it.name} — descrizione`, it.description, true);
      add(g, `${base}.tag`, `${it.name} — etichetta`, it.tag);
      add(g, `${base}.searchTags`, `${it.name} — tag di ricerca`, it.searchTags);
    });
  });
  return rows;
}
const getPath = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  keys.slice(0, -1).forEach((k) => { o[k] = o[k] || {}; o = o[k]; });
  o[keys[keys.length - 1]] = value;
}

function TranslationTexts({ t, menu, lang, onPatch }) {
  const rows = translatableTexts(menu);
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
            <Field t={t} label={r.label} hint={`Italiano: ${r.source}`}>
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

function TranslationsPanel({ t, menu, onPatch, onBack, sheet }) {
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

/* --------------------------------- personale --------------------------------- */

// "Nuovo account": the person's login (username + password) is created here,
// no Firebase console needed. "Account esistente": a role for an account
// that already exists (e.g. created earlier in the console), by its UID.
const ACCOUNT_MODES = [
  { value: "new", label: "Nuovo account" },
  { value: "existing", label: "Account esistente" },
];

function StaffPanel({ t, onBack, sheet }) {
  const [staff, setStaff] = useState(null);
  const [ownerUid, setOwnerUid] = useState(undefined); // undefined = not known yet
  const [mode, setMode] = useState("new");
  const [uidValue, setUidValue] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState("waiter");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const input = tillInputStyle(t);
  const myUid = auth.currentUser?.uid;
  const myRole = staff?.find((m) => m.uid === myUid)?.role;
  const roles = assignableRoles(myRole);

  useEffect(() => subscribeStaff(setStaff, (err) => {
    console.error("[menu] Lettura personale fallita:", err);
    setNotice({ tone: "error", text: "Impossibile leggere l'elenco del personale." });
  }), []);
  useEffect(() => subscribeOwner(setOwnerUid, (err) => {
    console.error("[menu] Lettura proprietario fallita:", err);
    setOwnerUid(null);
  }), []);

  // An admin can only add waiters: no choice to make.
  const chosenRole = roles.some((r) => r.value === role) ? role : roles[0]?.value;
  const isNew = mode === "new";
  const ready = chosenRole && name.trim() && (isNew ? isValidUsername(username) && password.length >= MIN_PASSWORD_LENGTH : uidValue.trim());

  const add = async () => {
    if (!ready) return;
    setBusy(true);
    setNotice(null);
    try {
      if (isNew) await createStaffMember({ username, password, name, role: chosenRole });
      else await saveStaffMember(uidValue, { name, role: chosenRole });
      setNotice({
        tone: "ok",
        text: isNew
          ? `${name.trim()} aggiunto come ${staffRoleLabel(chosenRole).toLowerCase()}: entra con il nome utente ${normalizeUsername(username)} e la password scelta.`
          : `${name.trim()} aggiunto come ${staffRoleLabel(chosenRole).toLowerCase()}.`,
      });
      setUidValue("");
      setName("");
      setUsername("");
      setPassword("");
      setShowPassword(false);
      setRole("waiter");
    } catch (err) {
      console.error("[menu] Salvataggio personale fallito:", err);
      setNotice({ tone: "error", text: staffAccountErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (member) => {
    const confirmed = await confirmAction({
      title: `Togliere l'accesso a ${member.name || member.uid}?`,
      message: "Non potrà più entrare nell'area riservata. Il suo account resta: si può riaggiungere da «Account esistente».",
      confirmLabel: "Togli accesso",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await removeStaffMember(member.uid);
    } catch (err) {
      console.error("[menu] Eliminazione personale fallita:", err);
      setNotice({ tone: "error", text: err?.code === "permission-denied" ? staffAccountErrorMessage(err) : "Eliminazione non riuscita. Riprova." });
    }
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Personale"
      header={<PanelHeader t={t} title="Personale" subtitle="Accesso all'area riservata" onBack={onBack} />}
      footer={roles.length > 0 && (
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Plus} disabled={busy || !ready} onClick={add}>
            {busy ? "Salvataggio…" : isNew ? "Crea account" : "Aggiungi persona"}
          </TillButton>
        </>
      )}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <OwnerSection t={t} staff={staff} ownerUid={ownerUid} myUid={myUid} myRole={myRole} onNotice={setNotice} />

        <div role="list" aria-label="Persone con accesso" style={{ display: "grid", gap: 8 }}>
          {staff === null && <div style={{ color: t.inkSoft, fontSize: 16 }}>Caricamento…</div>}
          {staff?.length === 0 && <div style={{ color: t.inkSoft, fontSize: 16 }}>Nessuna persona configurata.</div>}
          {staff?.map((m) => (
            <div role="listitem" key={m.uid} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg }}>
              {m.role === OWNER_ROLE
                ? <Crown size={22} color={t.primary} style={{ flexShrink: 0 }} aria-hidden="true" />
                : <UserRound size={22} color={t.inkSoft} style={{ flexShrink: 0 }} aria-hidden="true" />}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 17, fontWeight: 600 }}>{m.name || "Senza nome"} <span style={{ fontWeight: 500, color: t.inkSoft, fontSize: 15 }}>· {staffRoleLabel(m.role)}</span></span>
                <span style={{ display: "block", fontSize: m.username || m.email ? 14 : 12, color: t.inkSoft, fontFamily: m.username || m.email ? FONT : "monospace", overflow: "hidden", textOverflow: "ellipsis" }}>{staffLoginLabel(m)}</span>
              </span>
              {/* Your own access can't be removed from here (it would lock you
                  out); someone of your rank or above can't be removed at all. */}
              {m.uid === myUid
                ? <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft, padding: "0 12px" }}>Tu</span>
                : canManageStaff(myRole, m.role) && <TillButton t={t} size={TOUCH} variant="danger" icon={Trash2} onClick={() => remove(m)} aria-label={`Togli accesso a ${m.name || m.uid}`} style={{ padding: "0 12px" }}>Togli</TillButton>}
            </div>
          ))}
        </div>

        {staff !== null && roles.length === 0 && (
          <>
            <Notice notice={notice} />
            <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>Il tuo ruolo non permette di aggiungere o togliere persone.</div>
          </>
        )}

        {roles.length > 0 && (
          <>
            <SectionTitle t={t} style={{ marginTop: 6 }}>Aggiungi una persona</SectionTitle>
            <Segmented t={t} label="Tipo di account" value={mode} onChange={(v) => { setMode(v); setNotice(null); }} options={ACCOUNT_MODES} />
            <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>
              {isNew
                ? "Crea il suo accesso: scegli nome utente e password e comunicali alla persona. Potrà entrare subito, da telefono o dalla cassa."
                : "Per un account che esiste già (es. creato in Firebase Console o a cui era stato tolto l'accesso): incolla il suo UID."}
              {" "}Cameriere: Tavoli, Prenotazioni e Storico. Amministratore: tutto, e aggiunge o toglie camerieri. Proprietario: tutto, e aggiunge o toglie anche amministratori.
            </div>
            <Field t={t} label="Nome"><input aria-label="Nome della persona" style={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="es. Marco" /></Field>
            {isNew ? (
              <>
                <Field t={t} label="Nome utente" hint={`${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} caratteri: lettere minuscole, numeri, punto, trattino. Servirà per entrare al posto dell'email.`}>
                  <input aria-label="Nome utente della persona" style={input} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} placeholder="es. marco" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} />
                </Field>
                {/* Not while the first letters are being typed: only once it's
                    long enough, or has a character that can't be used. */}
                {!isValidUsername(username) && (username.trim().length >= USERNAME_MIN_LENGTH || /[^a-z0-9._-]/.test(username.trim())) && (
                  <div role="alert" style={{ fontSize: 15, color: STATUS.danger, fontWeight: 600 }}>Nome utente non valido: usa solo lettere minuscole, numeri, punto o trattino, senza spazi né «@».</div>
                )}
                <Field t={t} label="Password" hint={`Almeno ${MIN_PASSWORD_LENGTH} caratteri.`}>
                  <span style={{ display: "flex", gap: 8 }}>
                    <input aria-label="Password della persona" type={showPassword ? "text" : "password"} style={{ ...input, flex: 1, minWidth: 0 }} value={password} onChange={(e) => setPassword(e.target.value)} autoCapitalize="off" autoCorrect="off" autoComplete="new-password" />
                    <TillButton t={t} size={TOUCH} variant="secondary" icon={showPassword ? EyeOff : Eye} aria-pressed={showPassword} onClick={(e) => { e.preventDefault(); setShowPassword((s) => !s); }} style={{ padding: "0 12px", flexShrink: 0 }}>
                      {showPassword ? "Nascondi" : "Mostra"}
                    </TillButton>
                  </span>
                </Field>
              </>
            ) : (
              <Field t={t} label="UID (da Firebase Console)"><input aria-label="UID" style={input} value={uidValue} onChange={(e) => setUidValue(e.target.value)} placeholder="es. aBc123…" autoCapitalize="off" autoCorrect="off" /></Field>
            )}
            <div style={{ display: "grid", gap: 6 }}>
              <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Ruolo</span>
              {roles.length > 1
                ? <Segmented t={t} label="Ruolo" value={chosenRole} onChange={setRole} options={roles} />
                : <span style={{ fontSize: 16 }}>{roles[0].label} <span style={{ color: t.inkSoft, fontSize: 14 }}>(solo il proprietario aggiunge amministratori)</span></span>}
            </div>
          </>
        )}
      </div>
    </SidePanel>
  );
}

// Who the owner is. No owner yet (a project from before the role existed):
// an admin can claim it, once. The owner can hand it over to an admin.
function OwnerSection({ t, staff, ownerUid, myUid, myRole, onNotice }) {
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (staff === null || ownerUid === undefined) return null;
  const owner = ownerUid ? staff.find((m) => m.uid === ownerUid) : null;
  const iAmOwner = myRole === OWNER_ROLE && ownerUid === myUid;
  const admins = staff.filter((m) => m.role === "admin" && m.uid !== myUid);

  const run = async (action, okText) => {
    setBusy(true);
    onNotice(null);
    try {
      await action();
      onNotice({ tone: "ok", text: okText });
      setChoosing(false);
    } catch (err) {
      console.error("[menu] Cambio proprietario fallito:", err);
      onNotice({ tone: "error", text: err?.code === "permission-denied" ? "Operazione non consentita: forse il proprietario è appena cambiato. Riapri la pagina." : "Operazione non riuscita. Verifica la connessione e riprova." });
    } finally {
      setBusy(false);
    }
  };
  const claim = async () => {
    const confirmed = await confirmAction({
      title: "Diventare il proprietario?",
      message: "Il proprietario è uno solo: potrà aggiungere e togliere amministratori e camerieri. Gli altri amministratori potranno solo aggiungere o togliere camerieri. Si può passare la proprietà a un altro amministratore in seguito.",
      confirmLabel: "Diventa proprietario",
    });
    if (confirmed) await run(() => claimOwnership(myUid), "Ora sei il proprietario.");
  };
  const transfer = async (member) => {
    const confirmed = await confirmAction({
      title: `Passare la proprietà a ${member.name || staffLoginLabel(member)}?`,
      message: "Diventerà il proprietario e tu tornerai amministratore: non potrai più aggiungere o togliere amministratori. Solo il nuovo proprietario potrà ridarti la proprietà.",
      confirmLabel: "Passa la proprietà",
      danger: true,
    });
    if (confirmed) await run(() => transferOwnership(myUid, member.uid), `${member.name || staffLoginLabel(member)} è ora il proprietario.`);
  };

  return (
    <section aria-label="Proprietario" style={{ display: "grid", gap: 10, padding: 14, borderRadius: 14, border: `1.5px solid ${owner ? t.line : STATUS.waiting}`, background: t.card }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Crown size={22} color={owner ? t.primary : STATUS.waiting} aria-hidden="true" style={{ flexShrink: 0 }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: t.inkSoft }}>Proprietario</div>
          <div style={{ fontSize: 17, fontWeight: 700 }}>
            {owner ? `${owner.name || staffLoginLabel(owner)}${iAmOwner ? " (tu)" : ""}` : "Nessun proprietario"}
          </div>
        </div>
      </div>
      {!ownerUid && (
        <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>
          {myRole === "admin"
            ? "Il proprietario aggiunge e toglie amministratori. Finché non c'è, nessuno può farlo: il primo amministratore che lo diventa resta l'unico."
            : "Finché non c'è un proprietario, nessuno può aggiungere amministratori."}
        </div>
      )}
      {!ownerUid && myRole === "admin" && (
        <TillButton t={t} variant="primary" icon={Crown} disabled={busy} onClick={claim}>Diventa proprietario</TillButton>
      )}
      {iAmOwner && !choosing && (
        <TillButton t={t} icon={Crown} disabled={busy} onClick={() => setChoosing(true)}>Passa la proprietà…</TillButton>
      )}
      {iAmOwner && choosing && (
        <div role="group" aria-label="Nuovo proprietario" style={{ display: "grid", gap: 8 }}>
          <div style={{ fontSize: 14, color: t.inkSoft }}>
            {admins.length ? "A chi? Solo un amministratore può diventare proprietario." : "Nessun amministratore a cui passarla: aggiungine prima uno."}
          </div>
          {admins.map((m) => (
            <TillButton key={m.uid} t={t} disabled={busy} onClick={() => transfer(m)}>{m.name || staffLoginLabel(m)}</TillButton>
          ))}
          <TillButton t={t} variant="secondary" disabled={busy} onClick={() => setChoosing(false)}>Annulla</TillButton>
        </div>
      )}
    </section>
  );
}

/* ------------------------------- blocco cassa ------------------------------- */

// The till's PIN lock (tillLockData.js, TillLock.jsx), set from the till or a
// phone. The PIN is typed on the keypad (the till has no keyboard) and
// shown only as dots; leaving it empty keeps the current one.
function TillLockPanel({ t, onBack, sheet }) {
  const [config, setConfig] = useState(null);
  const [values, setValues] = useState(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => subscribeTillLock((c) => {
    setConfig(c);
    setValues((v) => v || { enabled: c.enabled, timeoutMinutes: c.timeoutMinutes, lockOnStart: c.lockOnStart });
  }, (err) => {
    console.error("[menu] Lettura blocco cassa fallita:", err);
    setNotice({ tone: "error", text: "Impossibile leggere le impostazioni del blocco." });
  }), []);

  const set = (key) => (value) => { setNotice(null); setValues((v) => ({ ...v, [key]: value })); };
  const hasPin = Boolean(config?.pinHash);
  const pinTyped = pin.length > 0;
  const pinOk = !pinTyped || isValidPin(pin);
  const needsPin = values?.enabled && !hasPin && !pinTyped;
  const changed = values && config && (pinTyped || values.enabled !== config.enabled || values.timeoutMinutes !== config.timeoutMinutes || values.lockOnStart !== config.lockOnStart);

  const save = async () => {
    if (needsPin) { setNotice({ tone: "error", text: "Scegli un PIN per attivare il blocco." }); return; }
    if (!pinOk) { setNotice({ tone: "error", text: `Il PIN deve avere da ${PIN_MIN_LENGTH} a ${PIN_MAX_LENGTH} cifre.` }); return; }
    setBusy(true);
    setNotice(null);
    try {
      await saveTillLock({ ...values, pin: pinTyped ? pin : undefined });
      setPin("");
      setNotice({ tone: "ok", text: values.enabled ? "Blocco della cassa salvato." : "Blocco della cassa disattivato." });
    } catch (err) {
      console.error("[menu] Salvataggio blocco cassa fallito:", err);
      setNotice({ tone: "error", text: err?.code === "permission-denied" ? "Solo un amministratore può cambiare il blocco della cassa." : "Salvataggio non riuscito. Verifica la connessione e riprova." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Blocco cassa"
      header={<PanelHeader t={t} title="Blocco cassa" subtitle="PIN per sbloccare la cassa" onBack={onBack} />}
      footer={(
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy || !changed} onClick={save}>
            {busy ? "Salvataggio…" : "Salva"}
          </TillButton>
        </>
      )}>
      {!values ? (
        <div style={{ color: t.inkSoft, fontSize: 16, paddingTop: 6 }}>Caricamento…</div>
      ) : (
        <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
          <SwitchRow t={t} label="Blocca la cassa con un PIN" checked={values.enabled} onChange={set("enabled")}
            description="La cassa mostra una schermata di blocco che si apre solo col PIN. Le stampe continuano anche da bloccata. Sul telefono non cambia nulla." />
          <SectionTitle t={t}>PIN</SectionTitle>
          <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>
            {hasPin ? "Un PIN è già impostato: scrivine uno nuovo solo per cambiarlo." : "Nessun PIN impostato."}
            {` Solo numeri, da ${PIN_MIN_LENGTH} a ${PIN_MAX_LENGTH} cifre.`}
          </div>
          <PinDots t={t} length={pin.length} label={hasPin ? "Nuovo PIN" : "PIN"} />
          {!pinOk && <div role="alert" style={{ color: STATUS.danger, fontSize: 15, fontWeight: 600, textAlign: "center" }}>Almeno {PIN_MIN_LENGTH} cifre.</div>}
          <Keypad t={t} onKey={(k) => { setNotice(null); setPin((p) => pressPinKey(p, k)); }} keyHeight={56} />
          <SectionTitle t={t}>Blocco automatico</SectionTitle>
          <div style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Si blocca dopo, senza tocchi</span>
            <Segmented t={t} label="Si blocca dopo" value={values.timeoutMinutes} onChange={set("timeoutMinutes")} options={LOCK_TIMEOUTS} />
          </div>
          <SwitchRow t={t} label="Bloccata all'avvio" checked={values.lockOnStart} onChange={set("lockOnStart")}
            description="All'apertura del programma della cassa chiede subito il PIN." />
        </div>
      )}
    </SidePanel>
  );
}

/* ----------------------------- novità sul sito ----------------------------- */

const dayLabel = (day) => (day ? day.split("-").reverse().join("/") : "");
const NEWS_STATUS_COLOR = { live: STATUS.ok, scheduled: STATUS.waiting, draft: "#5c554b", expired: "#5c554b" };

function newsWhen(item) {
  const parts = [];
  if (item.kind === "event" && item.eventDate) parts.push(`Serata del ${dayLabel(item.eventDate)}`);
  if (item.showFrom && item.showUntil) parts.push(`sul sito dal ${dayLabel(item.showFrom)} al ${dayLabel(item.showUntil)}`);
  else if (item.showFrom) parts.push(`sul sito dal ${dayLabel(item.showFrom)}`);
  else if (item.showUntil) parts.push(`sul sito fino al ${dayLabel(item.showUntil)}`);
  return parts.join(", ");
}

const emptyNews = (today) => ({ kind: "event", title: "", text: "", eventDate: "", price: "", showFrom: today, showUntil: "", published: true });

// Serate, offerte e avvisi nella sezione "In evidenza" della landing
// (masseria-della-piana.it): l'elenco con lo stato di ognuna, poi una
// novità alla volta (nuova o da cambiare). Stessa pagina alla cassa e sul
// telefono; le scrivono il proprietario e gli amministratori.
function NewsPanel({ t, onBack, sheet }) {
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

/* ---------------------------- stampa stato HACCP ---------------------------- */

const MINUTES = [0, 15, 30, 45].map((m) => ({ value: m, label: `:${String(m).padStart(2, "0")}` }));
const sameDays = (a, b) => [...a].sort().join() === [...b].sort().join();

// The till's HACCP status ticket (haccpPrint.js, haccpStatus.js): on/off,
// days and time of the automatic print, and "Stampa ora". Same page on the
// till and on phones; the time is set with touch controls (no keyboard).
function HaccpPrintPanel({ t, onBack, sheet }) {
  const [config, setConfig] = useState(null);
  const [values, setValues] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const printer = usePrintJob(enqueueHaccpStatusPrint);

  useEffect(() => subscribeHaccpPrint((c) => {
    setConfig(c);
    setValues((v) => v || c);
  }, (err) => {
    console.error("[menu] Lettura stampa HACCP fallita:", err);
    setNotice({ tone: "error", text: "Impossibile leggere le impostazioni della stampa HACCP." });
  }), []);

  const set = (key) => (value) => { setNotice(null); setValues((v) => ({ ...v, [key]: value })); };
  const [hour, minute] = values ? values.time.split(":").map(Number) : [11, 30];
  const setTime = (h, m) => set("time")(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
  const changed = values && config && (values.enabled !== config.enabled || values.time !== config.time || !sameDays(values.days, config.days));
  const next = config ? nextPrintAt(config, new Date()) : null;

  const save = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await saveHaccpPrint(values);
      setNotice({ tone: "ok", text: "Salvato." });
    } catch (err) {
      console.error("[menu] Salvataggio stampa HACCP fallito:", err);
      setNotice({ tone: "error", text: err?.code === "permission-denied" ? "Solo un amministratore può cambiare la stampa HACCP." : "Salvataggio non riuscito. Verifica la connessione e riprova." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Stampa stato HACCP"
      header={<PanelHeader t={t} title="Stampa stato HACCP" subtitle="Scontrino dei registri alla cassa" onBack={onBack} />}
      footer={(
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy || !changed} onClick={save}>
            {busy ? "Salvataggio…" : "Salva"}
          </TillButton>
        </>
      )}>
      {!values ? (
        <div style={{ color: t.inkSoft, fontSize: 16, paddingTop: 6 }}>Caricamento…</div>
      ) : (
        <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
          <SwitchRow t={t} label="Stampa automatica" checked={values.enabled} onChange={set("enabled")}
            description="Nei giorni e all'ora scelti la cassa stampa lo stato dei registri HACCP: cosa è stato compilato, cosa manca, gli ultimi 30 giorni. Se a quell'ora è spenta, lo stampa appena si accende, una volta sola." />
          <SectionTitle t={t}>Giorni</SectionTitle>
          <ToggleGroup t={t} label="Giorni" options={WEEKDAYS} values={values.days} onChange={set("days")} />
          <SectionTitle t={t}>Ora</SectionTitle>
          <Stepper t={t} label="Ora" value={hour} min={0} onChange={(h) => setTime(Math.min(23, h), minute)} />
          <div style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Minuti</span>
            <Segmented t={t} label="Minuti" value={minute} onChange={(m) => setTime(hour, m)} options={MINUTES} />
          </div>
          <div data-testid="haccp-next-print" style={{ fontSize: 16, lineHeight: 1.4 }}>
            {next ? <>Prossima stampa: <strong>{describePrintAt(next)}</strong></> : "Nessuna stampa automatica."}
            {changed && <span style={{ color: t.inkSoft }}> (le modifiche valgono dopo «Salva»)</span>}
          </div>
          <SectionTitle t={t}>Adesso</SectionTitle>
          <TillButton t={t} icon={Printer} disabled={printer.busy} onClick={() => printer.print()}>
            {printer.failed ? "Riprova stampa" : "Stampa ora"}
          </TillButton>
          <PrintStatusLine status={printer.status} label="Stato stampa HACCP" />
          <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>
            La cassa legge i registri dell'HACCP: nell'HACCP il suo account deve avere il ruolo «cassa» (sola lettura).
            L'anteprima dello scontrino è nell'app HACCP, in «Scontrino stato HACCP».
          </div>
        </div>
      )}
    </SidePanel>
  );
}

/* ------------------------------ stampa del menù ------------------------------ */

function PrintPanel({ t, menu, onBack, sheet }) {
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

/* ---------------------------------- backup ---------------------------------- */

function RestoreButton({ t, label, busy, onFile }) {
  return (
    <label className="mdp-btn" style={{
      minHeight: 56, borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink,
      display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 17, fontWeight: 600,
      cursor: busy ? "default" : "pointer", opacity: busy ? 0.5 : 1, fontFamily: FONT,
    }}>
      <Upload size={20} /> {busy ? "Ripristino…" : label}
      <input type="file" accept="application/json" disabled={busy} style={{ display: "none" }}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; onFile(f); }} />
    </label>
  );
}

// Reads a backup file and, after a confirmation, replaces the menu with it.
function useRestore(onRestore, { confirmFirst = true } = {}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const restore = async (file) => {
    setNotice(null);
    let data;
    try {
      data = await parseMenuJsonFile(file);
    } catch (err) {
      setNotice({ tone: "error", text: err.message });
      return;
    }
    if (confirmFirst) {
      const confirmed = await confirmAction({
        title: "Sostituire tutto il menù con il backup?",
        message: `Il menù attuale viene sostituito da «${data.restaurantName || "backup"}» (${data.categories.length} categorie), subito e su tutti i dispositivi. Scarica prima un backup di quello attuale se ti può servire.`,
        confirmLabel: "Ripristina",
        danger: true,
      });
      if (!confirmed) return;
    }
    setBusy(true);
    try {
      await onRestore(data);
      setNotice({ tone: "ok", text: "Menù ripristinato dal backup." });
    } catch (err) {
      setNotice({ tone: "error", text: err?.message || "Ripristino non riuscito." });
    } finally {
      setBusy(false);
    }
  };
  return { busy, notice, restore };
}

function BackupPanel({ t, menu, onRestore, onBack, sheet }) {
  const r = useRestore(onRestore);
  return (
    <SidePanel t={t} sheet={sheet} label="Backup"
      header={<PanelHeader t={t} title="Backup" subtitle="Tutto il menù in un file" onBack={onBack} />}>
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
          Il file contiene piatti, categorie, traduzioni, link e impostazioni (non i costi interni né il personale).
        </div>
        <TillButton t={t} variant="primary" icon={Download} onClick={() => downloadMenuJson(menu)}>Scarica backup (JSON)</TillButton>
        <SectionTitle t={t} style={{ marginTop: 8 }}>Ripristina</SectionTitle>
        <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>
          Sostituisce tutto il menù con quello del file, subito e su tutti i dispositivi. Chiede conferma prima.
        </div>
        <RestoreButton t={t} label="Ripristina da un backup" busy={r.busy} onFile={r.restore} />
        <Notice notice={r.notice} />
      </div>
    </SidePanel>
  );
}

// No menu on the server yet (first setup, or a restored database): the only
// way forward is creating it from a backup file.
export function MenuBootstrap({ t = THEMES.minimal, onRestore }) {
  const r = useRestore(onRestore, { confirmFirst: false });
  return (
    <div className="mdp-root" style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, background: t.bg, fontFamily: FONT, color: t.ink }}>
      <GlobalStyle t={t} />
      <div style={{ width: "100%", maxWidth: 420, padding: 24, borderRadius: 20, border: `1.5px solid ${t.line}`, background: t.card, display: "grid", gap: 14, textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center" }}><Logo width={110} /></div>
        <div style={{ fontSize: 24, fontWeight: 700 }}>Nessun menù trovato</div>
        <div style={{ fontSize: 16, color: t.inkSoft, lineHeight: 1.5 }}>
          Il menù non esiste ancora sul server. Crealo da un backup JSON (scaricato da Impostazioni → Backup).
        </div>
        <RestoreButton t={t} label="Crea il menù da un backup" busy={r.busy} onFile={r.restore} />
        <Notice notice={r.notice} />
      </div>
    </div>
  );
}

/* ---------------------------------- export ---------------------------------- */

// page: null (the list) or one of PAGES' keys. admin: { onPatch, onRestore, onExit? }.
export default function MenuSettings({ t, menu, admin, page, onPage, onClose, sheet }) {
  const back = () => onPage(null);
  const common = { t, menu, onPatch: admin.onPatch, onBack: back, sheet };
  switch (page) {
    case "identity": return <IdentityPanel {...common} />;
    case "coperto": return <CopertoPanel {...common} />;
    case "ordering": return <OrderingPanel {...common} />;
    case "room": return <RoomEditor t={t} onBack={back} />;
    case "preparations": return <PreparationsPanel {...common} />;
    case "links": return <LinksPanel {...common} />;
    case "translations": return <TranslationsPanel {...common} />;
    case "news": return <NewsPanel t={t} onBack={back} sheet={sheet} />;
    case "staff": return <StaffPanel t={t} onBack={back} sheet={sheet} />;
    case "tillLock": return <TillLockPanel t={t} onBack={back} sheet={sheet} />;
    case "haccpPrint": return <HaccpPrintPanel t={t} onBack={back} sheet={sheet} />;
    case "print": return <PrintPanel t={t} menu={menu} onBack={back} sheet={sheet} />;
    case "backup": return <BackupPanel t={t} menu={menu} onRestore={admin.onRestore} onBack={back} sheet={sheet} />;
    default: return <SettingsHub t={t} menu={menu} sheet={sheet} onOpen={onPage} onClose={onClose} onPreview={admin.onExit} />;
  }
}
