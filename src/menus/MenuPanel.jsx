// Un menù: se lo vedono i clienti, quando torna da solo, nome e prezzo fisso,
// link e QR, eliminarlo. Il principale ha solo le prime cose e il QR del sito.
import React, { useState } from "react";
import { Eye, Trash2, Undo2 } from "lucide-react";
import site from "../../site.config.js";
import { confirmAction } from "../confirmDialog";
import { SidePanel, SectionTitle, Field, Notice, Segmented, StatusPill, STATUS, SwitchRow, TillButton, ToggleGroup, tillInputStyle } from "../TillUi";
import { useSaver, changedFields, PanelHeader, SaveFooter } from "../settings/SettingsUi";
import { SERVICES } from "../core/service";
import { WEEKDAYS } from "../core/printTimes";
import { MAIN_MENU, menuLink, menuStatus, parseFixedPrice, sameDays, setMenuDays, showMenu, shownMenu, showUsual } from "../core/menus";
import MenuLink from "./MenuLink";
import { COVERS_INCLUDED } from "./texts";

const UNTIL = [{ value: "today", label: "Fino a stasera" }, { value: "", label: "Finché non lo cambio" }];
const EVERY_SERVICE = SERVICES.map((s) => s.key);

/** main: il menù principale · variant: null = è il principale · onPatchMain, onPatchVariant(edit) · onDelete() */
export default function MenuPanel({ t, main, menus, variant, now, onPatchMain, onPatchVariant, onDelete, onClose, sheet }) {
  const id = variant?.id || MAIN_MENU;
  const rule = main.menuPlan?.days?.[id] || { days: [], services: EVERY_SERVICE };
  const [until, setUntil] = useState("today");
  const [opened, setOpened] = useState(() => ({ name: variant?.name || "", fixedPrice: variant?.fixedPrice || "", included: variant?.included || "", coversIncluded: Boolean(variant?.coversIncluded) }));
  const [form, setForm] = useState(opened);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const plan = useSaver(onPatchMain); // quando si vede: subito
  const own = useSaver(onPatchVariant || (() => {})); // nome e prezzo: con «Salva»
  const removal = useSaver(onDelete);
  const input = tillInputStyle(t);
  const status = menuStatus(main, id, now);
  const byHand = shownMenu(main, now).why === "hand";
  const busy = plan.busy || own.busy || removal.busy;

  const setDays = (next) => {
    const other = sameDays(main, id, next);
    plan.run(setMenuDays(id, next)).then((ok) => {
      if (ok && other) plan.setNotice({ tone: "info", text: `Attenzione: negli stessi giorni c'è anche «${menus.find((m) => m.id === other)?.name || other}». Lasciane uno solo.` });
    });
  };
  const save = async () => {
    const fixedPrice = parseFixedPrice(form.fixedPrice);
    if (!form.name.trim()) { own.setNotice({ tone: "error", text: "Scrivi il nome del menù." }); return; }
    if (fixedPrice === null) { own.setNotice({ tone: "error", text: "Il prezzo a persona è un numero, es. 25 o 25,50." }); return; }
    const fields = { name: form.name.trim(), fixedPrice, included: form.included.trim(), coversIncluded: Boolean(fixedPrice) && form.coversIncluded };
    if (await own.run((menu) => ({ ...menu, ...changedFields(fields, opened) }), "Salvato.")) { setOpened(fields); setForm(fields); }
  };
  const remove = async () => {
    if (await confirmAction({ title: `Eliminare il menù «${variant.name}»?`, message: "Spariscono i suoi piatti e il suo link smette di funzionare: chi lo apre vede il menù del momento. Le comande già fatte restano.", confirmLabel: "Elimina il menù", danger: true })) removal.run();
  };

  return (
    <SidePanel t={t} sheet={sheet} label="Quando si vede e QR"
      header={<PanelHeader t={t} title={variant?.name || "Menù principale"} subtitle="Quando si vede, link e QR" onBack={onClose} backLabel="Piatti" />}
      footer={variant && <SaveFooter t={t} saver={own} onSave={save} disabled={busy || Object.keys(changedFields(form, opened)).length === 0} />}>
      <div style={{ display: "grid", gap: 22, paddingTop: 6 }}>
        <div style={{ display: "grid", gap: 10, justifyItems: "start" }}>
          <StatusPill color={status.live ? STATUS.ok : STATUS.idle}>{status.text}</StatusPill>
          {!status.live && <Segmented t={t} label="Per quanto" options={UNTIL} value={until} onChange={setUntil} />}
          {!status.live && <TillButton t={t} variant="primary" size={60} icon={Eye} disabled={busy} style={{ width: "100%" }} onClick={() => plan.run(showMenu(id, until === "today" ? now.day : ""))}>Mostralo ai clienti adesso</TillButton>}
          {status.live && byHand && <TillButton t={t} icon={Undo2} disabled={busy} style={{ width: "100%" }} onClick={() => plan.run(showUsual())}>Torna a quello previsto</TillButton>}
          {plan.notice && <div role={plan.notice.tone === "error" ? "alert" : "status"} style={{ fontSize: 15, lineHeight: 1.4, color: plan.notice.tone === "error" ? STATUS.danger : t.ink }}>{plan.notice.text}</div>}
        </div>

        {variant && (
          <div style={{ display: "grid", gap: 10 }}>
            <SectionTitle t={t}>Da solo, ogni settimana</SectionTitle>
            <ToggleGroup t={t} label="Giorni in cui si vede da solo" options={WEEKDAYS.map((w) => ({ value: w.value, label: w.label }))} values={rule.days}
              onChange={(days) => setDays({ days, services: rule.services.length > 0 ? rule.services : EVERY_SERVICE })} />
            {rule.days.length > 0 && <ToggleGroup t={t} label="A pranzo o a cena" options={SERVICES.map((s) => ({ value: s.key, label: s.label }))} values={rule.services}
              onChange={(services) => { if (services.length > 0) setDays({ days: rule.days, services }); }} />}
          </div>
        )}

        <div style={{ display: "grid", gap: 10 }}>
          <SectionTitle t={t}>Link e QR</SectionTitle>
          <MenuLink t={t} link={menuLink(site.url, id)} fileName={`qr-${variant ? id : "menu"}`}
            hint={variant ? "Mostra sempre e solo questo menù: per chi deve vedere questo, anche quando in sala ce n'è un altro." : "È il QR da mettere sui tavoli: mostra sempre il menù del momento. Non va mai ristampato."} />
        </div>

        {variant && (
          <>
            <Field t={t} label="Nome"><input aria-label="Nome del menù" value={form.name} maxLength={40} onChange={set("name")} style={input} /></Field>
            <Field t={t} label="Prezzo fisso a persona (facoltativo)" hint="Se c'è, nella comanda compare un pulsante per metterlo in conto.">
              <input aria-label="Prezzo fisso a persona" inputMode="decimal" value={form.fixedPrice} onChange={set("fixedPrice")} style={input} placeholder="es. 25" />
            </Field>
            {form.fixedPrice.trim() && <SwitchRow t={t} {...COVERS_INCLUDED} checked={form.coversIncluded} onChange={(coversIncluded) => setForm((f) => ({ ...f, coversIncluded }))} />}
            <Field t={t} label="Cosa comprende (facoltativo)"><input aria-label="Cosa comprende" value={form.included} maxLength={200} onChange={set("included")} style={input} /></Field>
            <TillButton t={t} variant="danger" icon={Trash2} disabled={busy} onClick={remove}>Elimina il menù</TillButton>
            <Notice notice={removal.notice} />
          </>
        )}
      </div>
    </SidePanel>
  );
}
