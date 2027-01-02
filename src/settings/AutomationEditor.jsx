// Editor visuale di una singola automazione (Quando → Se → Fai), condiviso
// tra telefono (pagina intera) e cassa (barra laterale), con simulazione live
// sui dati reali di oggi e possibilità di esecuzione manuale di prova.
import React, { useState } from "react";
import { Check, Play, Plus, Trash2, Zap } from "lucide-react";
import { REPORTS } from "../core/dailyReports";
import { WEEKDAYS } from "../core/printTimes";
import { MAIN_MENU, MAIN_MENU_NAME } from "../core/menus";
import {
  ACTION_TYPES, CONDITION_TYPES, COOLDOWNS, INTERVAL_STEPS, MAX_ACTIONS, MAX_CONDITIONS,
  SERVICE_SCOPES, TEMPLATE_VARS, TRIGGER_KINDS, normalizeAutomation, parseAutomation,
} from "../core/automations";
import { executeAutomation, previewAutomationRun } from "../automationsData";
import { confirmAction } from "../confirmDialog";
import {
  FONT, STATUS, TOUCH, ChoiceChips, Field, Notice, SectionTitle, Segmented,
  SidePanel, StatusPill, SwitchRow, TillButton, ToggleGroup, tillInputStyle,
} from "../TillUi";
import { PanelHeader, useSaver } from "./SettingsUi";

const PRINTABLE_REPORTS = REPORTS.filter((r) => r.key !== "tasks");

export function SimulationCard({ t, sim, running, onRunNow }) {
  if (!sim) return null;
  return (
    <div role="region" aria-label="Risultato simulazione" data-testid="automation-simulation" style={{
      display: "grid", gap: 10, padding: 12, borderRadius: 14,
      border: `1.5px solid ${sim.matched ? STATUS.ok : t.line}`, background: t.bg, fontFamily: FONT,
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <StatusPill color={sim.matched ? STATUS.ok : STATUS.idle}>
          {sim.matched ? "Si attiverebbe adesso" : "Non si attiverebbe adesso"}
        </StatusPill>
        <span style={{ fontSize: 13, color: t.inkSoft }}>Turno: {sim.metrics.shiftLabel}</span>
      </div>
      {sim.haccpError && <div role="alert" style={{ fontSize: 14, color: STATUS.danger, fontWeight: 600 }}>{sim.haccpError}</div>}
      {sim.results.length > 0 && (
        <div style={{ display: "grid", gap: 4 }}>
          {sim.results.map((r, idx) => (
            <div key={idx} style={{ fontSize: 14, color: r.passed ? STATUS.ok : t.inkSoft, fontWeight: r.passed ? 700 : 500 }}>
              {r.passed ? "✓" : "○"} {r.label} {r.condition.type === "haccp_missing" ? "" : r.threshold} — ora: {r.detail}
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "grid", gap: 4, borderTop: `1px solid ${t.line}`, paddingTop: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: t.inkSoft }}>Azioni previste:</div>
        {sim.renderedActions.map((act, idx) => (
          <div key={idx} style={{ fontSize: 14, color: t.ink, lineHeight: 1.35 }}>
            • {act.type === "staff_note" ? `Nota sala: «${act.renderedText}»`
              : act.type === "print_notice" ? `Avviso stampato (${act.renderedTitle}): «${act.renderedText}»`
                : act.type === "print_report" ? `Stampa foglio: ${PRINTABLE_REPORTS.find((r) => r.key === act.report)?.label || act.report}`
                  : act.type === "print_haccp" ? "Stampa stato HACCP (mucca)"
                    : `Imposta menù attivo: ${act.menuId === MAIN_MENU ? MAIN_MENU_NAME : act.menuId}`}
          </div>
        ))}
      </div>
      {onRunNow && (
        <TillButton t={t} size={TOUCH} icon={Zap} disabled={running} onClick={onRunNow}>
          {running ? "Esecuzione…" : "Esegui adesso"}
        </TillButton>
      )}
    </div>
  );
}

export default function AutomationEditor({ t, initial, saved = null, printers = [], menus = [], onSave, onDelete, onBack, sheet }) {
  const [form, setForm] = useState(() => normalizeAutomation(initial));
  const [sim, setSim] = useState(null);
  const [simBusy, setSimBusy] = useState(false);
  const [runBusy, setRunBusy] = useState(false);
  const saver = useSaver(onSave);
  const input = tillInputStyle(t);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setTrigger = (patch) => setForm((f) => ({ ...f, trigger: { ...f.trigger, ...patch } }));

  const updateCond = (idx, patch) => setForm((f) => ({
    ...f,
    conditions: f.conditions.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
  }));
  const addCond = () => setForm((f) => {
    if (f.conditions.length >= MAX_CONDITIONS) return f;
    const unused = CONDITION_TYPES.find((c) => !f.conditions.some((x) => x.type === c.key)) || CONDITION_TYPES[0];
    return { ...f, conditions: [...f.conditions, { type: unused.key, threshold: unused.defaultThreshold, scope: "current" }] };
  });
  const removeCond = (idx) => setForm((f) => ({ ...f, conditions: f.conditions.filter((_, i) => i !== idx) }));

  const updateAct = (idx, patch) => setForm((f) => ({
    ...f,
    actions: f.actions.map((a, i) => (i === idx ? { ...a, ...patch } : a)),
  }));
  const changeActType = (idx, type) => {
    const defaults = {
      staff_note: { type, text: "Promemoria ({turno}): {coperti} coperti prenotati.", onlyToday: true },
      print_notice: { type, title: "AVVISO", text: "Controllare il turno ({turno}): {coperti} coperti.", printerId: "" },
      print_report: { type, report: "bookings", printerId: "" },
      print_haccp: { type },
      switch_menu: { type, menuId: menus[0]?.id || MAIN_MENU, onlyToday: true },
    };
    updateAct(idx, defaults[type] || { type });
  };
  const addAct = () => setForm((f) => {
    if (f.actions.length >= MAX_ACTIONS) return f;
    return { ...f, actions: [...f.actions, { type: "staff_note", text: "Promemoria ({turno}): {coperti} coperti.", onlyToday: true }] };
  });
  const removeAct = (idx) => setForm((f) => ({ ...f, actions: f.actions.filter((_, i) => i !== idx) }));

  const appendVar = (idx, token) => {
    const cur = form.actions[idx]?.text || "";
    updateAct(idx, { text: cur ? `${cur} ${token}` : token });
  };

  const simulate = async () => {
    saver.setNotice(null);
    const parsed = parseAutomation(form, saved);
    if (parsed.error) { saver.setNotice({ tone: "error", text: parsed.error }); return; }
    setSimBusy(true);
    try {
      setSim(await previewAutomationRun(parsed.value));
    } catch (err) {
      console.error("[automazioni] Simulazione fallita:", err);
      saver.setNotice({ tone: "error", text: "Simulazione non riuscita: controlla la connessione." });
    } finally {
      setSimBusy(false);
    }
  };

  const runNow = async () => {
    const parsed = parseAutomation(form, saved);
    if (parsed.error) { saver.setNotice({ tone: "error", text: parsed.error }); return; }
    setRunBusy(true);
    try {
      const res = await executeAutomation(parsed.value, { force: true });
      saver.setNotice(res.error
        ? { tone: "error", text: `Eseguita con un errore: ${res.error}` }
        : { tone: "ok", text: `Eseguita adesso (${res.ranCount} ${res.ranCount === 1 ? "azione" : "azioni"}).` });
    } catch (err) {
      console.error("[automazioni] Esecuzione manuale fallita:", err);
      saver.setNotice({ tone: "error", text: "Esecuzione non riuscita." });
    } finally {
      setRunBusy(false);
    }
  };

  const save = async () => {
    const parsed = parseAutomation(form, saved);
    if (parsed.error) { saver.setNotice({ tone: "error", text: parsed.error }); return; }
    if (await saver.run(parsed.value, "Automazione salvata.")) onBack();
  };

  const del = async () => {
    const ok = await confirmAction({
      title: `Eliminare «${form.name}»?`,
      message: "La cassa non eseguirà più questa automazione.",
      confirmLabel: "Elimina",
      danger: true,
    });
    if (ok) await onDelete(form.id);
  };

  const printerOptions = [{ id: "", name: "Stampante della cassa" }, ...printers];
  const menuOptions = [{ id: MAIN_MENU, name: MAIN_MENU_NAME }, ...menus.map((m) => ({ id: m.id, name: m.name || m.id }))];

  return (
    <SidePanel
      t={t}
      sheet={sheet}
      label={saved ? "Modifica automazione" : "Nuova automazione"}
      header={<PanelHeader t={t} title={saved ? "Modifica automazione" : "Nuova automazione"} subtitle="Eseguita dalla cassa in automatico" onBack={onBack} backLabel="Automazioni" />}
      footer={(
        <>
          <Notice notice={saver.notice} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <TillButton t={t} size={56} icon={Play} disabled={simBusy} onClick={simulate}>
              {simBusy ? "Controllo…" : "Prova adesso"}
            </TillButton>
            <TillButton t={t} variant="primary" size={56} icon={Check} disabled={saver.busy} onClick={save}>
              {saver.busy ? "Salvataggio…" : "Salva"}
            </TillButton>
          </div>
          {saved && onDelete && (
            <TillButton t={t} variant="danger" size={TOUCH} icon={Trash2} onClick={del}>Elimina automazione</TillButton>
          )}
        </>
      )}
    >
      <div style={{ display: "grid", gap: 20, paddingTop: 6 }}>
        <SimulationCard t={t} sim={sim} running={runBusy} onRunNow={runNow} />

        <Field t={t} label="Nome dell'automazione">
          <input aria-label="Nome dell'automazione" value={form.name} onChange={(e) => set({ name: e.target.value })} style={input} placeholder="es. Allerta giornata piena" />
        </Field>
        <SwitchRow t={t} label="Automazione attiva" checked={form.enabled} onChange={(enabled) => set({ enabled })}
          description="Spenta: resta salvata ma la cassa non la esegue." />

        {/* 1. QUANDO */}
        <div style={{ display: "grid", gap: 12, padding: 12, borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg }}>
          <SectionTitle t={t}>1. Quando controllarla</SectionTitle>
          <Segmented t={t} label="Tipo di programmazione" value={form.trigger.kind} onChange={(kind) => setTrigger({ kind, cooldown: kind === "interval" ? "shift" : "day" })}
            options={TRIGGER_KINDS.map((k) => ({ value: k.key, label: k.label }))} />
          {form.trigger.kind === "daily_time" ? (
            <Field t={t} label="Ora">
              <input type="time" aria-label="Ora di controllo" value={form.trigger.time} onChange={(e) => setTrigger({ time: e.target.value })} style={input} />
            </Field>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <Field t={t} label="Dalle"><input type="time" aria-label="Dalle" value={form.trigger.from} onChange={(e) => setTrigger({ from: e.target.value })} style={input} /></Field>
                <Field t={t} label="Alle"><input type="time" aria-label="Alle" value={form.trigger.to} onChange={(e) => setTrigger({ to: e.target.value })} style={input} /></Field>
              </div>
              <Segmented t={t} label="Intervallo di controllo" value={form.trigger.everyMinutes} onChange={(everyMinutes) => setTrigger({ everyMinutes })} options={INTERVAL_STEPS} />
            </div>
          )}
          <div style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: t.inkSoft, fontFamily: FONT }}>Giorni</span>
            <ToggleGroup t={t} label="Giorni dell'automazione" options={WEEKDAYS} values={form.trigger.days} onChange={(days) => setTrigger({ days })} />
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: t.inkSoft, fontFamily: FONT }}>Al massimo</span>
            <ChoiceChips t={t} label="Frequenza massima" value={form.trigger.cooldown} onChange={(cooldown) => setTrigger({ cooldown })}
              options={COOLDOWNS.map((c) => ({ value: c.key, label: c.label }))} />
          </div>
        </div>

        {/* 2. SE (CONDIZIONI) */}
        <div style={{ display: "grid", gap: 12, padding: 12, borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg }}>
          <SectionTitle t={t}>2. Se succede questo (condizioni)</SectionTitle>
          {form.conditions.length >= 2 && (
            <Segmented t={t} label="Come combinare le condizioni" value={form.match} onChange={(match) => set({ match })}
              options={[{ value: "all", label: "Tutte vere (E)" }, { value: "any", label: "Almeno una (O)" }]} />
          )}
          {form.conditions.length === 0 && (
            <div style={{ fontSize: 14, color: t.inkSoft, fontFamily: FONT }}>Nessuna condizione: parte sempre all'orario scelto.</div>
          )}
          {form.conditions.map((c, idx) => {
            const spec = CONDITION_TYPES.find((x) => x.key === c.type) || CONDITION_TYPES[0];
            return (
              <div key={idx} style={{ display: "grid", gap: 10, padding: 10, borderRadius: 12, background: t.card, border: `1px solid ${t.line}` }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <select aria-label={`Condizione ${idx + 1}`} value={c.type}
                    onChange={(e) => {
                      const next = CONDITION_TYPES.find((x) => x.key === e.target.value);
                      updateCond(idx, { type: e.target.value, threshold: next?.defaultThreshold ?? 1 });
                    }}
                    style={{ ...input, flex: 1 }}>
                    {CONDITION_TYPES.map((ct) => <option key={ct.key} value={ct.key}>{ct.label}</option>)}
                  </select>
                  <TillButton t={t} variant="ghost" size={TOUCH} aria-label={`Rimuovi condizione ${idx + 1}`} icon={Trash2} onClick={() => removeCond(idx)} style={{ padding: "0 12px" }} />
                </div>
                {spec.key !== "haccp_missing" && (
                  <div style={{ display: "grid", gridTemplateColumns: spec.hasScope ? "1fr 1fr" : "1fr", gap: 10 }}>
                    <Field t={t} label={`Soglia (${spec.unit})`}>
                      <input type="number" min={spec.min} max={spec.max} aria-label={`Soglia condizione ${idx + 1}`}
                        value={c.threshold} onChange={(e) => updateCond(idx, { threshold: Number(e.target.value) })} style={input} />
                    </Field>
                    {spec.hasScope && (
                      <Field t={t} label="Turno">
                        <select aria-label={`Turno condizione ${idx + 1}`} value={c.scope} onChange={(e) => updateCond(idx, { scope: e.target.value })} style={input}>
                          {SERVICE_SCOPES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                        </select>
                      </Field>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {form.conditions.length < MAX_CONDITIONS && (
            <TillButton t={t} size={TOUCH} icon={Plus} onClick={addCond}>Aggiungi condizione</TillButton>
          )}
        </div>

        {/* 3. FAI (AZIONI) */}
        <div style={{ display: "grid", gap: 12, padding: 12, borderRadius: 14, border: `1.5px solid ${t.line}`, background: t.bg }}>
          <SectionTitle t={t}>3. Fai queste azioni</SectionTitle>
          {form.actions.map((act, idx) => (
            <div key={idx} style={{ display: "grid", gap: 10, padding: 10, borderRadius: 12, background: t.card, border: `1px solid ${t.line}` }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <select aria-label={`Azione ${idx + 1}`} value={act.type} onChange={(e) => changeActType(idx, e.target.value)} style={{ ...input, flex: 1 }}>
                  {ACTION_TYPES.map((at) => <option key={at.key} value={at.key}>{at.label}</option>)}
                </select>
                {form.actions.length > 1 && (
                  <TillButton t={t} variant="ghost" size={TOUCH} aria-label={`Rimuovi azione ${idx + 1}`} icon={Trash2} onClick={() => removeAct(idx)} style={{ padding: "0 12px" }} />
                )}
              </div>

              {act.type === "print_notice" && (
                <Field t={t} label="Titolo in grande">
                  <input aria-label={`Titolo avviso ${idx + 1}`} value={act.title || ""} onChange={(e) => updateAct(idx, { title: e.target.value })} style={input} placeholder="AVVISO" />
                </Field>
              )}

              {(act.type === "staff_note" || act.type === "print_notice") && (
                <>
                  <Field t={t} label="Testo">
                    <textarea aria-label={`Testo azione ${idx + 1}`} rows={3} value={act.text || ""} onChange={(e) => updateAct(idx, { text: e.target.value })}
                      style={{ ...input, minHeight: 84, padding: "10px 14px", lineHeight: 1.4, resize: "vertical" }} />
                  </Field>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {TEMPLATE_VARS.map((v) => (
                      <button key={v.token} type="button" onClick={() => appendVar(idx, v.token)} className="mdp-btn" style={{
                        minHeight: 38, padding: "0 10px", borderRadius: 10, border: `1px solid ${t.line}`, background: t.bg, color: t.ink, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: FONT,
                      }}>+ {v.label}</button>
                    ))}
                  </div>
                </>
              )}

              {act.type === "staff_note" && (
                <SwitchRow t={t} label="Solo per oggi" checked={act.onlyToday !== false} onChange={(onlyToday) => updateAct(idx, { onlyToday })} />
              )}

              {act.type === "print_report" && (
                <Field t={t} label="Foglio da stampare">
                  <select aria-label={`Foglio azione ${idx + 1}`} value={act.report || "bookings"} onChange={(e) => updateAct(idx, { report: e.target.value })} style={input}>
                    {PRINTABLE_REPORTS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                  </select>
                </Field>
              )}

              {(act.type === "print_notice" || act.type === "print_report") && printers.length > 0 && (
                <Field t={t} label="Stampante">
                  <select aria-label={`Stampante azione ${idx + 1}`} value={act.printerId || ""} onChange={(e) => updateAct(idx, { printerId: e.target.value })} style={input}>
                    {printerOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </Field>
              )}

              {act.type === "switch_menu" && (
                <>
                  <Field t={t} label="Menù da mostrare ai clienti">
                    <select aria-label={`Menù azione ${idx + 1}`} value={act.menuId || MAIN_MENU} onChange={(e) => updateAct(idx, { menuId: e.target.value })} style={input}>
                      {menuOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </Field>
                  <SwitchRow t={t} label="Solo fino a stasera" checked={act.onlyToday !== false} onChange={(onlyToday) => updateAct(idx, { onlyToday })} />
                </>
              )}
            </div>
          ))}
          {form.actions.length < MAX_ACTIONS && (
            <TillButton t={t} size={TOUCH} icon={Plus} onClick={addAct}>Aggiungi azione</TillButton>
          )}
        </div>
      </div>
    </SidePanel>
  );
}
