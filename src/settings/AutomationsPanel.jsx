// Impostazioni › Automazioni: regole eseguite dalla Cassa del locale (zero cloud)
// con Galleria («Store») di ricette pronte da adottare e personalizzare, stato
// delle ultime esecuzioni e prova dal vivo sui dati del momento.
import React, { useEffect, useState } from "react";
import { Pencil, Play, Plus, Sparkles, Store, Zap } from "lucide-react";
import { subscribePrinters } from "../printersData";
import { subscribeMenus } from "../menusData";
import { describeAutomation, newAutomation, MAX_AUTOMATIONS } from "../core/automations";
import { AUTOMATION_CATALOG, AUTOMATION_CATEGORIES, automationFromTemplate } from "../core/automationCatalog";
import {
  executeAutomation, previewAutomationRun, removeAutomation, saveAutomation,
  subscribeAutomationRuns, subscribeAutomations, toggleAutomation,
} from "../automationsData";
import {
  FONT, STATUS, TOUCH, ChoiceChips, Notice, Segmented, SidePanel, StatusPill, TillButton,
} from "../TillUi";
import { PanelHeader, saveRemotely } from "./SettingsUi";
import AutomationEditor, { SimulationCard } from "./AutomationEditor";

const makeId = () => `auto-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function runTimeLabel(run) {
  const d = run?.at?.toDate?.();
  if (!d) return "";
  return d.toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function AutomationsPanel({ t, onBack, sheet }) {
  const [tab, setTab] = useState("mine"); // mine | gallery
  const [category, setCategory] = useState("all");
  const [list, setList] = useState(null);
  const [runs, setRuns] = useState({});
  const [printers, setPrinters] = useState([]);
  const [menus, setMenus] = useState([]);
  const [editing, setEditing] = useState(null); // { initial, saved }
  const [simById, setSimById] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    const u1 = subscribeAutomations(setList, (err) => {
      console.error("[automazioni] Lettura fallita:", err);
      setNotice({ tone: "error", text: "Impossibile leggere le automazioni." });
      setList([]);
    });
    const u2 = subscribeAutomationRuns(setRuns, (err) => console.error("[automazioni] Log non letto:", err));
    const u3 = subscribePrinters(setPrinters, () => {});
    const u4 = subscribeMenus(setMenus, () => {});
    return () => { u1(); u2(); u3(); u4(); };
  }, []);

  const onSave = async (value) => {
    await saveRemotely(() => saveAutomation(value));
    setTab("mine");
  };
  const onDelete = async (id) => {
    try {
      await saveRemotely(() => removeAutomation(id));
      setEditing(null);
      setNotice({ tone: "ok", text: "Automazione eliminata." });
    } catch (err) {
      setNotice({ tone: "error", text: err.message });
    }
  };

  const onToggle = async (item) => {
    setNotice(null);
    try {
      await saveRemotely(() => toggleAutomation(item.id, !item.enabled));
    } catch (err) {
      setNotice({ tone: "error", text: err.message });
    }
  };

  const onPreview = async (item) => {
    setBusyId(item.id);
    setNotice(null);
    try {
      const sim = await previewAutomationRun(item);
      setSimById((cur) => ({ ...cur, [item.id]: sim }));
    } catch (err) {
      console.error("[automazioni] Prova fallita:", err);
      setNotice({ tone: "error", text: "Prova non riuscita: controlla la connessione." });
    } finally {
      setBusyId(null);
    }
  };

  const onRunNow = async (item) => {
    setBusyId(item.id);
    setNotice(null);
    try {
      const res = await executeAutomation(item, { force: true });
      setNotice(res.error
        ? { tone: "error", text: `Eseguita con un errore: ${res.error}` }
        : { tone: "ok", text: `«${item.name}» eseguita (${res.ranCount} ${res.ranCount === 1 ? "azione" : "azioni"}).` });
    } catch (err) {
      console.error("[automazioni] Esecuzione fallita:", err);
      setNotice({ tone: "error", text: "Esecuzione non riuscita." });
    } finally {
      setBusyId(null);
    }
  };

  const adoptTemplate = (tpl) => {
    setNotice(null);
    setEditing({ initial: automationFromTemplate(tpl.templateId, makeId()), saved: null });
  };

  const createNew = () => {
    setNotice(null);
    setEditing({ initial: newAutomation(makeId()), saved: null });
  };

  if (editing) {
    return (
      <AutomationEditor
        t={t}
        initial={editing.initial}
        saved={editing.saved}
        printers={printers}
        menus={menus}
        onSave={onSave}
        onDelete={editing.saved ? onDelete : null}
        onBack={() => setEditing(null)}
        sheet={sheet}
      />
    );
  }

  const items = list || [];
  const filteredCatalog = category === "all" ? AUTOMATION_CATALOG : AUTOMATION_CATALOG.filter((c) => c.category === category);

  return (
    <SidePanel
      t={t}
      sheet={sheet}
      label="Automazioni"
      header={<PanelHeader t={t} title="Automazioni" subtitle="Regole eseguite dalla cassa, senza cloud" onBack={onBack} />}
      footer={(
        <>
          <Notice notice={notice} />
          <TillButton t={t} variant="primary" size={56} icon={Plus} disabled={items.length >= MAX_AUTOMATIONS} onClick={createNew}>
            Nuova automazione
          </TillButton>
        </>
      )}
    >
      <div style={{ display: "grid", gap: 16, paddingTop: 6 }}>
        <Segmented
          t={t}
          label="Vista automazioni"
          value={tab}
          onChange={setTab}
          options={[
            { value: "mine", label: `Le mie (${items.length})` },
            { value: "gallery", label: `Galleria (${AUTOMATION_CATALOG.length})` },
          ]}
        />

        {tab === "mine" && (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45, fontFamily: FONT }}>
              La cassa del locale controlla le regole attive ogni 30 secondi e agisce da sola quando le condizioni si verificano.
            </div>
            {list === null && <div style={{ fontSize: 15, color: t.inkSoft, fontFamily: FONT }}>Caricamento automazioni…</div>}
            {list !== null && items.length === 0 && (
              <div style={{ display: "grid", gap: 12, padding: 16, borderRadius: 14, border: `1.5px dashed ${t.line}`, textAlign: "center", fontFamily: FONT }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: t.ink }}>Nessuna automazione attiva</div>
                <div style={{ fontSize: 14, color: t.inkSoft }}>Scegli una ricetta pronta nella Galleria oppure creane una su misura.</div>
                <TillButton t={t} icon={Store} onClick={() => setTab("gallery")}>Apri la Galleria</TillButton>
              </div>
            )}
            {items.map((item) => {
              const run = runs[item.id];
              const sim = simById[item.id];
              return (
                <div key={item.id} data-testid={`automation-card-${item.id}`} style={{
                  display: "grid", gap: 10, padding: 14, borderRadius: 14,
                  border: `1.5px solid ${item.enabled ? t.primary : t.line}`, background: t.card, fontFamily: FONT,
                }}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 17, fontWeight: 700, color: t.ink }}>{item.name}</div>
                      <div style={{ fontSize: 14, color: t.inkSoft, marginTop: 3, lineHeight: 1.4 }}>{describeAutomation(item)}</div>
                    </div>
                    <StatusPill color={item.enabled ? STATUS.ok : STATUS.idle}>{item.enabled ? "Attiva" : "Spenta"}</StatusPill>
                  </div>

                  {run && (
                    <div style={{ fontSize: 13, color: run.status === "error" ? STATUS.danger : t.inkSoft, fontWeight: run.status === "error" ? 700 : 500 }}>
                      Ultimo controllo ({runTimeLabel(run) || run.slot}): {run.summary}{run.error ? ` — ${run.error}` : ""}
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <TillButton t={t} size={TOUCH} icon={Zap} onClick={() => onToggle(item)}>
                      {item.enabled ? "Spegni" : "Accendi"}
                    </TillButton>
                    <TillButton t={t} size={TOUCH} icon={Play} disabled={busyId === item.id} onClick={() => onPreview(item)}>
                      {busyId === item.id ? "Controllo…" : "Prova ora"}
                    </TillButton>
                    <TillButton t={t} size={TOUCH} icon={Pencil} onClick={() => setEditing({ initial: item, saved: item })}>
                      Modifica
                    </TillButton>
                  </div>

                  {sim && <SimulationCard t={t} sim={sim} running={busyId === item.id} onRunNow={() => onRunNow(item)} />}
                </div>
              );
            })}
          </div>
        )}

        {tab === "gallery" && (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.45, fontFamily: FONT }}>
              Ricette già pronte per sala, cucina e HACCP: toccane una per aggiungerla e adattare soglie, orari e testi.
            </div>
            <ChoiceChips
              t={t}
              label="Categoria Galleria"
              value={category}
              onChange={setCategory}
              options={AUTOMATION_CATEGORIES.map((c) => ({ value: c.key, label: c.label }))}
            />
            {filteredCatalog.map((tpl) => (
              <div key={tpl.templateId} style={{
                display: "grid", gap: 8, padding: 14, borderRadius: 14,
                border: `1.5px solid ${t.line}`, background: t.card, fontFamily: FONT,
              }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontSize: 17, fontWeight: 700, color: t.ink }}>{tpl.name}</div>
                  <StatusPill color={STATUS.info}>{AUTOMATION_CATEGORIES.find((c) => c.key === tpl.category)?.label || tpl.category}</StatusPill>
                </div>
                <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>{tpl.description}</div>
                <div style={{ fontSize: 13, color: t.inkSoft, padding: "6px 10px", borderRadius: 8, background: t.bg }}>
                  {describeAutomation(tpl)}
                </div>
                <TillButton t={t} size={TOUCH} icon={Sparkles} onClick={() => adoptTemplate(tpl)}>
                  Usa e personalizza
                </TillButton>
              </div>
            ))}
          </div>
        )}
      </div>
    </SidePanel>
  );
}
