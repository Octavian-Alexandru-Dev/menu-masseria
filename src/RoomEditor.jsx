// Impostazioni › Sala e tavoli: la sala standard, disegnata dall'amministratore
// sulla stessa mappa che usa il personale (FloorMap.jsx). Misure in centimetri.
// Come ovunque nelle impostazioni si lavora su una copia: niente cambia finché
// non si preme "Salva". Regole in core/floorPlan.js, dati in floorPlanData.js.
import React, { useEffect, useRef, useState } from "react";
import { Check, Download, Plus, RotateCw, Trash2, Upload } from "lucide-react";
import FloorMap from "./FloorMap";
import FurnitureForm, { NumberField, pair } from "./FurnitureForm";
import { BackButton } from "./shared";
import { saveFile } from "./common/saveFile.js";
import { confirmAction } from "./confirmDialog";
import { saveFloorPlan, subscribeFloorPlan } from "./floorPlanData";
import {
  NEW_TABLE, SIDE_KINDS, emptyPlan, freeSpot, furnitureById, furnitureName, furnitureProblem, isHorizontal, isRectangular, movedFurniture, moveTables, newFurniture,
  nextTableNumber, normalizePlan, planProblems, resizeRoom, rotateFurniture, rotateTables, serializePlan, seatsAround, tableByNumber, unhooked, withFurniture, withTables,
} from "./core/floorPlan";
import { BENCH, benchById, benchesAside, freeBench, hookBench, moveBench, rotateBench, withBench } from "./core/benches";
import { FONT, TOUCH, Field, Notice, SectionTitle, Segmented, SidePanel, Stepper, TillButton, tillInputStyle } from "./TillUi";

const SIDE_OPTIONS = Object.entries(SIDE_KINDS).map(([value, label]) => ({ value, label: label[0].toUpperCase() + label.slice(1) }));

function TableForm({ t, plan, table, onChange, onRotate, onDelete }) {
  const hor = isHorizontal(table);
  const set = (fields) => onChange({ ...table, ...fields });
  const side = (i) => (value) => set({ sides: i === 0 ? value + table.sides[1] : table.sides[0] + value });
  return (
    <>
      <div style={pair}>
        <NumberField t={t} label="Numero del tavolo" value={table.number} onChange={(n) => (tableByNumber(plan, n) ? onChange(null, `Il tavolo ${n} c'è già.`) : set({ number: n }))} />
        <NumberField t={t} label="Larghezza (cm)" min={30} value={table.w} onChange={(w) => set({ w })} />
        <NumberField t={t} label="Profondità (cm)" min={30} value={table.h} onChange={(h) => set({ h })} />
      </div>
      <Stepper t={t} label="Posti" min={1} size={TOUCH} value={table.seats} onChange={(seats) => set({ seats, max: Math.max(seats, table.max) })} />
      <Stepper t={t} label="Posti al massimo" min={table.seats} size={TOUCH} value={table.max} onChange={(max) => set({ max })} />
      {[0, 1].map((i) => (
        <div key={i} style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Lato {hor ? ["sopra", "sotto"][i] : ["sinistro", "destro"][i]}</span>
          <Segmented t={t} label={`Lato ${hor ? ["sopra", "sotto"][i] : ["sinistro", "destro"][i]}`} options={SIDE_OPTIONS} value={table.sides[i]} onChange={side(i)} />
        </div>
      ))}
      <div style={pair}>
        <TillButton t={t} icon={RotateCw} onClick={onRotate}>Gira</TillButton>
        <TillButton t={t} variant="danger" icon={Trash2} onClick={onDelete}>Togli il tavolo</TillButton>
      </div>
    </>
  );
}

function RoomForm({ t, plan, onChange }) {
  const setZone = (i, fields) => onChange({ ...plan, zones: plan.zones.map((z, j) => (j === i ? { ...z, ...fields } : z)) });
  return (
    <>
      <SectionTitle t={t}>Misure della sala</SectionTitle>
      {isRectangular(plan) ? (
        <div style={pair}>
          <NumberField t={t} label="Larghezza della sala (cm)" min={100} value={plan.width} onChange={(w) => onChange(resizeRoom(plan, w, plan.height))} />
          <NumberField t={t} label="Lunghezza della sala (cm)" min={100} value={plan.height} onChange={(h) => onChange(resizeRoom(plan, plan.width, h))} />
        </div>
      ) : <div style={{ fontSize: 15, color: t.inkSoft }}>Questa sala non è un rettangolo: i muri si cambiano dal file.</div>}
      <SectionTitle t={t}>Sedie e panche</SectionTitle>
      <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>Panche in sala: {plan.benches.length}. Con «Panca» se ne aggiunge una; se prima tocchi un tavolo, si mette lì.</div>
      <NumberField t={t} label="Sedie che avete in tutto (0 = non contarle)" min={0} value={plan.chairs} onChange={(chairs) => onChange({ ...plan, chairs })} />
      <SectionTitle t={t}>File di tavoli</SectionTitle>
      <div style={{ fontSize: 14, color: t.inkSoft, lineHeight: 1.4 }}>Da sinistra a destra: danno il titolo ai gruppi nel prospetto per la cucina.</div>
      {plan.zones.map((z, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr) 48px", gap: 8, alignItems: "end" }}>
          <Field t={t} label="Nome"><input aria-label={`Nome della fila ${i + 1}`} value={z.name} onChange={(e) => setZone(i, { name: e.target.value })} style={tillInputStyle(t)} /></Field>
          <NumberField t={t} label="Fino a (cm)" value={z.to} onChange={(to) => setZone(i, { to })} />
          <TillButton t={t} variant="ghost" size={52} icon={Trash2} aria-label={`Togli la fila ${z.name}`} style={{ padding: 0 }} onClick={() => onChange({ ...plan, zones: plan.zones.filter((_, j) => j !== i) })} />
        </div>
      ))}
      <TillButton t={t} icon={Plus} onClick={() => onChange({ ...plan, zones: [...plan.zones, { name: `Fila ${plan.zones.length + 1}`, to: plan.width }] })}>Aggiungi una fila</TillButton>
      <span style={{ fontSize: 15, fontWeight: 600, color: t.inkSoft }}>Il prospetto si legge partendo</span>
      <Segmented t={t} label="Il prospetto si legge partendo" options={[{ value: "bottom", label: "Dal fondo" }, { value: "top", label: "Dall'alto" }]} value={plan.readFrom} onChange={(readFrom) => onChange({ ...plan, readFrom })} />
    </>
  );
}

function downloadPlan(plan) {
  saveFile("sala.json", new Blob([JSON.stringify(serializePlan(plan), null, 2)], { type: "application/json" }));
}

export default function RoomEditor({ t, onBack }) {
  const [plan, setPlan] = useState(undefined);
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState(null); // { table } | { furniture } | { bench }
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  // Si legge una volta: mentre si disegna, un'altra modifica non deve cambiare la mappa sotto le dita.
  useEffect(() => {
    let done = false;
    return subscribeFloorPlan((p) => { if (!done) { done = true; setPlan(p || emptyPlan()); } }, (err) => { console.error("[sala] Sala non letta:", err); setNotice({ tone: "error", text: "Sala non letta: controlla la connessione." }); });
  }, []);

  const change = (next) => { setPlan(next); setDirty(true); setNotice(null); };
  const error = (text) => setNotice({ tone: "error", text });
  const table = selected?.table && plan ? tableByNumber(plan, selected.table) : null;
  const bench = selected?.bench && plan ? benchById(plan, selected.bench) : null;
  const item = selected?.furniture && plan ? furnitureById(plan, selected.furniture) : null;

  const close = async () => {
    if (!dirty || await confirmAction({ title: "Uscire senza salvare?", message: "Le modifiche alla sala vanno perse.", confirmLabel: "Esci", cancelLabel: "Resta", danger: true })) onBack();
  };
  const save = async () => {
    const wrong = planProblems(plan);
    if (wrong.length > 0) { error(wrong.join(" ")); return; }
    setBusy(true);
    try {
      await saveFloorPlan(plan);
      setDirty(false);
      setNotice({ tone: "ok", text: "Sala salvata." });
    } catch (err) {
      console.error("[sala] Sala non salvata:", err);
      error("Non salvata: controlla la connessione e riprova.");
    } finally { setBusy(false); }
  };
  const addTable = () => {
    const spot = freeSpot(plan, NEW_TABLE.w, NEW_TABLE.h);
    if (!spot) { error("Non c'è spazio per un altro tavolo: ingrandisci la sala o spostane uno."); return; }
    const number = nextTableNumber(plan);
    change(normalizePlan({ ...plan, tables: [...plan.tables, { ...NEW_TABLE, ...spot, number }] }));
    setSelected({ table: number });
  };
  const addFurniture = () => {
    const id = `arredo-${Date.now()}`;
    change(withFurniture(plan, id, newFurniture(plan, id)));
    setSelected({ furniture: id });
  };
  // Una panca nuova: al tavolo scelto se c'è posto, se no in un punto libero.
  const addBench = () => {
    const made = benchesAside(plan)[0] || { id: `panca-${Date.now()}`, ...BENCH };
    const next = (table && hookBench(plan, [table], made, seatsAround(plan, [table]))) || freeBench(plan, made);
    if (!next) { error("Non c'è spazio per un'altra panca."); return; }
    change(withBench(plan, next));
    if (!table) setSelected({ bench: next.id });
  };
  const importFile = async (file) => {
    if (!file) return;
    try {
      const next = normalizePlan(JSON.parse(await file.text()));
      if (!next) throw new Error("shape");
      change(next);
      setSelected(null);
      setNotice({ tone: "ok", text: `Letti ${next.tables.length} tavoli. Controlla e premi «Salva».` });
    } catch { error("Il file non contiene una sala valida."); }
  };

  const onMove = (target, dx, dy, snap) => {
    if (target.furniture) {
      const moved = movedFurniture(furnitureById(plan, target.furniture), dx, dy);
      const problem = furnitureProblem(moved, plan);
      return { plan: withFurniture(plan, moved.id, moved), ok: !problem, problem };
    }
    if (target.bench) {
      const { bench: next, ok } = moveBench(plan, target.bench, dx, dy);
      return { plan: ok ? withBench(plan, next) : plan, ok, problem: "Qui la panca non ci sta." };
    }
    const r = moveTables(plan, [target.table], dx, dy, snap);
    return { plan: withTables(plan, r.tables), ok: r.ok };
  };
  const onDrop = (target, result) => { setSelected(target); if (result.ok) change(result.plan); else error(result.problem || "Qui non ci sta: il tavolo è rimasto dov'era."); };
  const rotate = (target) => {
    if (target.furniture) { change(withFurniture(plan, target.furniture, rotateFurniture(furnitureById(plan, target.furniture)))); return; }
    if (target.bench) {
      const { bench: next, ok } = rotateBench(plan, target.bench);
      if (ok) change(withBench(plan, next)); else error("Una panca al tavolo gira con lui; staccata, serve spazio intorno.");
      return;
    }
    const { tables, ok } = rotateTables(plan, [target.table]);
    if (ok) change(withTables(plan, tables)); else error("Girato non ci sta: prima fai spazio intorno.");
  };
  const infoOf = (n) => { const x = tableByNumber(plan, n); return { status: "free", detail: `${x?.seats} posti`, label: `Tavolo ${n}, ${x?.seats} posti`, selected: selected?.table === n }; };

  return (
    <SidePanel t={t} sheet label="Sala e tavoli"
      header={(
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <BackButton t={t} onClick={close} label="Impostazioni" />
          <div style={{ fontSize: 21, fontWeight: 700 }}>Sala e tavoli</div>
        </div>
      )}
      footer={<><Notice notice={notice} /><TillButton t={t} variant="primary" size={60} icon={Check} disabled={busy || !dirty} onClick={save}>{busy ? "Salvataggio…" : "Salva la sala"}</TillButton></>}>
      {!plan ? <div style={{ padding: 30, color: t.inkSoft }}>Caricamento…</div> : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", gap: 16, fontFamily: FONT, color: t.ink, alignItems: "start" }}>
          <div style={{ display: "flex", height: "min(56dvh, 760px)", borderRadius: 14, overflow: "hidden", border: `1.5px solid ${t.line}` }}>
            <FloorMap plan={plan} infoOf={infoOf} draggable pickFurniture selectedFurniture={item?.id} benches="always" selectedBench={bench?.id} onMove={onMove} onDrop={onDrop} onTap={(target) => { setSelected(target); setNotice(null); }} onDouble={(target) => { setSelected(target); rotate(target); }} label="Sala standard" />
          </div>
          <div style={{ display: "grid", gap: 14 }}>
            <div style={pair}>
              <TillButton t={t} icon={Plus} onClick={addTable}>Tavolo</TillButton>
              <TillButton t={t} icon={Plus} onClick={addFurniture}>Arredo</TillButton>
              <TillButton t={t} icon={Plus} onClick={addBench}>Panca</TillButton>
            </div>
            {table && <SectionTitle t={t}>Tavolo {table.number}</SectionTitle>}
            {table && (
              <TableForm key={table.number} t={t} plan={plan} table={table}
                onChange={(next, message) => { if (!next) { error(message); return; } change({ ...plan, tables: plan.tables.map((x) => (x.number === table.number ? next : x)), benches: plan.benches.map((b) => (b.table === table.number ? { ...b, table: next.number } : b)) }); setSelected({ table: next.number }); }}
                onRotate={() => rotate({ table: table.number })}
                onDelete={() => { change({ ...plan, tables: plan.tables.filter((x) => x.number !== table.number), benches: unhooked(plan.benches, [table]) }); setSelected(null); }} />
            )}
            {item && <SectionTitle t={t}>{furnitureName(item)}</SectionTitle>}
            {item && (
              <React.Fragment key={item.id}>
                <FurnitureForm t={t} item={item} onChange={(next) => change(withFurniture(plan, item.id, next))} />
                <div style={pair}>
                  <TillButton t={t} icon={RotateCw} onClick={() => rotate({ furniture: item.id })}>Gira</TillButton>
                  <TillButton t={t} variant="danger" icon={Trash2} onClick={() => { change(withFurniture(plan, item.id, null)); setSelected(null); }}>Togli l'arredo</TillButton>
                </div>
              </React.Fragment>
            )}
            {bench && <SectionTitle t={t}>Panca{bench.table ? ` al tavolo ${bench.table}` : ""}</SectionTitle>}
            {bench && (
              <div style={pair}>
                <TillButton t={t} icon={RotateCw} disabled={Boolean(bench.table)} onClick={() => rotate({ bench: bench.id })}>Gira</TillButton>
                <TillButton t={t} variant="danger" icon={Trash2} onClick={() => { change({ ...plan, benches: plan.benches.filter((b) => b.id !== bench.id) }); setSelected(null); }}>Togli la panca</TillButton>
              </div>
            )}
            {!table && !item && !bench && (
              <>
                <div style={{ fontSize: 15, color: t.inkSoft, lineHeight: 1.45 }}>Tocca un tavolo o un arredo per cambiarlo, trascinalo per spostarlo, toccalo due volte per girarlo. È la disposizione di ogni giorno: gli spostamenti di una giornata si fanno dalla piantina, in Tavoli.</div>
                <RoomForm t={t} plan={plan} onChange={change} />
                <SectionTitle t={t}>File</SectionTitle>
                <div style={pair}>
                  <TillButton t={t} icon={Download} onClick={() => downloadPlan(plan)}>Scarica</TillButton>
                  <TillButton t={t} icon={Upload} onClick={() => fileRef.current.click()}>Carica</TillButton>
                </div>
                <input ref={fileRef} type="file" accept="application/json,.json" aria-label="File della sala" style={{ display: "none" }} onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ""; }} />
              </>
            )}
          </div>
        </div>
      )}
    </SidePanel>
  );
}
