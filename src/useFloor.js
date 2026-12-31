// Stato della piantina (FloorScreen.jsx): la sala standard, il giorno e il
// turno che si guardano, i tavoli mossi quel giorno, i gruppi di quel turno, e
// le azioni. Le regole sono in src/core/ (seating.js, floorPlan.js), le
// scritture in seatingData.js e floorPlanData.js.
import { useEffect, useMemo, useRef, useState } from "react";
import { subscribeReservationsForDate } from "./reservationsData";
import { subscribeFloorPlan, subscribeFloorDay, saveDayTables, saveFurniture, resetFloorDay } from "./floorPlanData";
import { changeTables, reverseArrangement, saveArrangement, saveGuestMarks, seatingErrorText } from "./seatingData";
import { cancelOpenOrder, restoreOrder } from "./cancelOrderData";
import { fits, furnitureById, furnitureProblem, dayEntry, planForDay, removedTables, sameEntry, standardForDay, sameFurniture, tableByNumber, unitsOf, withFurniture } from "./core/floorPlan";
import { sameBench, seatedUnits, seatingNeeds } from "./core/benches";
import { floorInfo, freeGroups, partiesAt, partiesOf, partiesOfDay, partyAt, renumberTable, tablesToMove, usualNumbers } from "./core/seating";
import { seatKinds } from "./core/seatKinds";
import { arrangeRoom } from "./core/roomArrangement";
import { autoTablesOn } from "./core/tablePlanner";
import { tableList, tablesOf } from "./core/tables";

const VIEW_KEY = "mdp.floorView"; // "map" | "list", su questo dispositivo

const savedView = () => { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "map"; } catch { return "map"; } };
const UNDO_MS = 120_000; // «Annulla» riguarda quello che si è appena fatto

/** plan: undefined finché si legge, null se la sala non è configurata. */
export function useFloorPlan() {
  const [plan, setPlan] = useState(undefined);
  const [view, setViewState] = useState(savedView);
  useEffect(() => subscribeFloorPlan(setPlan, (err) => { console.error("[sala] Piantina non letta:", err); setPlan(null); }), []);
  /** remember: false = solo per adesso, senza cambiare la scelta del dispositivo. */
  const setView = (next, { remember = true } = {}) => {
    setViewState(next);
    if (!remember) return;
    try { localStorage.setItem(VIEW_KEY, next); } catch { /* vale fino alla chiusura della pagina */ }
  };
  /** Torna alla vista scelta sul dispositivo. */
  const restoreView = () => setViewState(savedView());
  return { plan, view, setView, restoreView };
}

export function useFloor({ plan: room, sala, menu }) {
  const { now, orders, kitchenProblemsByOrder } = sala;
  // Quello che si guarda: il turno in corso, finché non se ne sceglie un altro.
  const [picked, setPicked] = useState(null);
  const { day, service } = picked && picked.day >= now.day ? picked : now;
  const look = (next) => setPicked(next.day === now.day && next.service === now.service ? null : next);
  const today = day === now.day;
  const live = today && service === now.service;

  const [booked, setBooked] = useState({ day: null, list: [] });
  useEffect(() => subscribeReservationsForDate(day, (list) => setBooked({ day, list }), (err) => console.error("[sala] Prenotazioni non lette:", err)), [day]);
  const [moves, setMoves] = useState({ day: null, doc: null });
  useEffect(() => subscribeFloorDay(day, (doc) => setMoves({ day, doc }), (err) => console.error("[sala] Tavoli del giorno non letti:", err)), [day]);
  const reservations = booked.day === day ? booked.list : [];
  const dayDoc = moves.day === day ? moves.doc : null;

  const plan = useMemo(() => planForDay(room, dayDoc), [room, dayDoc]);
  const standard = useMemo(() => standardForDay(room, dayDoc), [room, dayDoc]); // con i numeri di quel giorno
  const removed = removedTables(room, dayDoc);
  const everyone = partiesOfDay({ orders: today ? orders : [], reservations });
  const parties = partiesOf({ orders, reservations, service, live });
  const loose = freeGroups(plan, standard, parties);
  const info = floorInfo(plan, parties, live ? kitchenProblemsByOrder : {}, loose);
  /** I tavoli che con questo sono un tavolo solo, dal più piccolo (il numero che si vede). */
  const unitOf = (n) => info.get(n)?.unit || [n];
  /** Gruppi con tavoli ancora lontani tra loro: si disegna una linea che li lega. */
  const apart = parties.filter((p) => p.tables.length > 1 && p.tables.every((n) => partyAt(parties, n)?.key === p.key && unitOf(n).length < p.tables.length)).map((p) => p.tables);
  const freeBlock = (n) => loose.find((g) => g.includes(n)) || [n];
  /** I tavoli uniti a questo: dello stesso gruppo, o liberi e attaccati. */
  const blockOf = (n) => (partyAt(parties, n)?.tables || freeBlock(n)).filter((x) => tableByNumber(plan, x));

  /* ---- posizione dei tavoli ---- */
  const placeOf = (n) => dayDoc?.tables?.[n] || null;
  const undoStack = useRef([]);
  const [undoCount, setUndoCount] = useState(0);
  const clearUndo = () => { undoStack.current = []; setUndoCount(0); };
  useEffect(clearUndo, [day]);
  useEffect(() => {
    if (undoCount === 0) return undefined;
    const timer = setTimeout(clearUndo, UNDO_MS);
    return () => clearTimeout(timer);
  }, [undoCount]);
  const failed = (err) => { console.error("[sala] Sala non salvata:", err); return "Non salvato: controlla la connessione e riprova."; };

  /**
   * Un gesto solo: tavoli spostati (`tables`) e gruppi che di conseguenza
   * cambiano tavolo (`seats`: [{ party, tables }]). Si annulla tutto insieme.
   * marks: { party, next }, chi sono le persone di un gruppo · benches: panche mosse.
   * → { error } o { tell: avviso per la cucina, "" se non serve }
   */
  const apply = async ({ tables = [], seats: wanted = [], marks = null, benches = [] }) => {
    const seats = wanted.map((s) => ({ ...s, tables: tableList(s.tables) }));
    const moves = tables.map((t) => ({ n: t.number, before: placeOf(t.number), after: dayEntry(t) }));
    const benchMoves = benches.map((b) => ({ id: b.id, before: dayDoc?.benches?.[b.id] || null, after: b }));
    const back = () => saveDayTables(day, Object.fromEntries(moves.map(({ n, before }) => [n, before])), Object.fromEntries(benchMoves.map(({ id, before }) => [id, before])));
    undoStack.current.push({ moves, seats, marks, benchMoves });
    setUndoCount(undoStack.current.length);
    // I tavoli si vedono subito al posto nuovo, prima della risposta del server.
    const changed = moves.length + benchMoves.length > 0;
    const moved = changed ? saveDayTables(day, Object.fromEntries(tables.map((t) => [t.number, t])), Object.fromEntries(benches.map((b) => [b.id, b]))) : Promise.resolve();
    const signed = marks ? saveGuestMarks(marks.party, marks.next) : Promise.resolve();
    for (const saving of [moved, signed]) saving.catch(() => {}); // se fallisce lo dice l'await qui sotto
    try {
      if (seats.length > 0) await changeTables(seats);
    } catch (err) {
      clearUndo();
      if (changed) back().catch((e) => console.error("[sala] Tavoli non rimessi a posto:", e));
      return { error: seatingErrorText(err) };
    }
    try { await Promise.all([moved, signed]); } catch (err) { clearUndo(); return { error: failed(err) }; }
    // La cucina ha in mano una comanda con il vecchio numero.
    const told = seats.filter(({ party, tables: next }) => party.kind === "order" && (party.doc.items || []).length > 0 && next[0] !== party.tables[0]);
    return { error: null, tell: told.map(({ party, tables: [number] }) => `Avvisa la cucina: sulle comande già stampate c'è il tavolo ${party.tables[0]}, ora è il ${number}.`).join(" ") };
  };
  // Le azioni qui sotto restituiscono un messaggio d'errore, o null.
  /** Arredi: fanno parte della sala di ogni giorno. item null = tolto. */
  const putFurniture = async (id, item) => {
    undoStack.current.push({ id, before: furnitureById(standard, id), after: item });
    setUndoCount(undoStack.current.length);
    try { await saveFurniture(withFurniture(standard, id, item).furniture); return null; } catch (err) { clearUndo(); return failed(err); }
  };
  const undoFurniture = async ({ id, before, after }) => {
    if (!sameFurniture(furnitureById(standard, id), after) || (before && furnitureProblem(before, plan, standard))) {
      clearUndo();
      return "Nel frattempo la sala è cambiata: non annullo.";
    }
    try { await saveFurniture(withFurniture(standard, id, before).furniture); return null; } catch (err) { return failed(err); }
  };
  /** Cancella il tavolo di una comanda aperta. → { error } o { booking: la prenotazione che torna in attesa, o null } */
  const cancelOrder = async (party) => {
    try {
      const cancelled = await cancelOpenOrder(party.doc);
      undoStack.current.push({ cancelled });
      setUndoCount(undoStack.current.length);
      return { error: null, booking: cancelled.booking };
    } catch (err) { return { error: seatingErrorText(err) }; }
  };
  const undoCancel = async (cancelled) => {
    if (tablesOf(cancelled.data).some((n) => partiesAt(parties, n).some((p) => p.kind === "order"))) return "Nel frattempo a quel tavolo si è seduto qualcun altro: non annullo.";
    try { await restoreOrder(cancelled); return null; } catch (err) { return seatingErrorText(err); }
  };
  /** «Disponi i tavoli» (core/roomArrangement.js): la proposta per questo turno, con cosa disegnare. */
  const suggest = () => {
    const proposal = arrangeRoom({ menu, room, dayDoc, reservations, orders, now, day, service });
    return { ...proposal, info: proposal.plan && floorInfo(proposal.plan, proposal.parties, {}, freeGroups(proposal.plan, proposal.standard, proposal.parties)) };
  };
  const arrange = async (proposal) => {
    try { await saveArrangement(day, proposal); } catch (err) { return seatingErrorText(err); }
    undoStack.current.push({ arranged: proposal });
    setUndoCount(undoStack.current.length);
    return null;
  };
  const undo = async () => {
    const step = undoStack.current.pop();
    setUndoCount(undoStack.current.length);
    if (!step) return null;
    if (step.arranged) { try { await saveArrangement(day, reverseArrangement(step.arranged)); return null; } catch (err) { clearUndo(); return seatingErrorText(err); } }
    if (step.cancelled) return undoCancel(step.cancelled);
    if (step.id) return undoFurniture(step);
    // Un numero che prima non c'era sparisce e basta.
    const back = step.moves.map(({ n, before }) => ({ ...tableByNumber(room, before?.from ?? n), ...before, number: n })).filter((t) => t.w && !t.removed);
    const others = { ...plan, tables: [...plan.tables.filter((t) => !step.moves.some(({ n }) => n === t.number)), ...back] };
    const taken = step.seats.some(({ party, tables }) => party.tables.some((n) => !tables.includes(n) && partiesAt(parties, n).some((p) => p.key !== party.key && !step.seats.some((x) => x.party.key === p.key))));
    if (taken || step.benchMoves.some(({ id, after }) => !sameBench(dayDoc?.benches?.[id] || null, after)) || step.moves.some(({ n, after }) => !sameEntry(placeOf(n), after)) || back.some((t) => !fits(others, t, [t.number]))) {
      clearUndo();
      return "Nel frattempo la sala è cambiata: non annullo.";
    }
    try {
      if (step.seats.length > 0) await changeTables(step.seats.map(({ party, tables }) => ({ party: { ...party, tables }, tables: party.tables })));
    } catch (err) { clearUndo(); return seatingErrorText(err); }
    if (step.marks) saveGuestMarks(step.marks.party, step.marks.party.marks).catch((err) => console.error("[sala] Persone non rimesse com'erano:", err));
    if (step.moves.length + step.benchMoves.length === 0) return null;
    try { await saveDayTables(day, Object.fromEntries(step.moves.map(({ n, before }) => [n, before])), Object.fromEntries(step.benchMoves.map(({ id, before }) => [id, before]))); return null; } catch (err) { return failed(err); }
  };
  const renumber = (n, to) => renumberTable({ plan, removed, parties: everyone, unit: unitOf(n), n, to });
  /** I tavoli da spostare perché questi diventino una tavolata. */
  const gather = (tables) => tablesToMove(plan, standard, everyone, tables);
  const reset = async () => {
    clearUndo();
    const seats = usualNumbers(standard, everyone);
    try { if (seats.length > 0) await changeTables(seats); } catch (err) { return seatingErrorText(err); }
    try { await resetFloorDay(day); return null; } catch (err) { return failed(err); }
  };

  /** Quante sedie servono, quante panche sono ai tavoli. */
  const needs = () => seatingNeeds(plan, seatedUnits(plan, unitsOf(plan, unitOf), info), seatKinds(menu));

  // Prenotazioni e tavoli del giorno sono arrivati: prima non si può dire quali tavoli sono liberi.
  const ready = booked.day === day && moves.day === day;

  return { ready, kinds: seatKinds(menu), plan, standard, parties, reservations, info, apart, loose, blockOf, freeBlock, unitOf, day, service, today, live, look, moved: Object.keys({ ...dayDoc?.tables, ...dayDoc?.benches }).length > 0, needs, removed, renumber, gather, apply, canArrange: autoTablesOn(menu), suggest, arrange, cancelOrder, putFurniture, undo, canUndo: undoCount > 0, reset };
}
