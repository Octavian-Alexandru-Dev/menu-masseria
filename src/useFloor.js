// Stato della piantina (FloorScreen.jsx): la sala standard, il giorno e il
// turno che si guardano, i tavoli mossi quel giorno, i gruppi di quel turno, e
// le azioni. Le regole sono in src/core/ (seating.js, floorPlan.js), le
// scritture in seatingData.js e floorPlanData.js.
import { useEffect, useMemo, useRef, useState } from "react";
import { subscribeReservationsForDate } from "./reservationsData";
import { subscribeFloorPlan, subscribeFloorDay, saveDayTables, saveFurniture, resetFloorDay } from "./floorPlanData";
import { changeTables, seatingErrorText } from "./seatingData";
import { fits, furnitureById, furnitureProblem, planForDay, sameFurniture, tableByNumber, withFurniture, withTables } from "./core/floorPlan";
import { floorInfo, freeGroups, partiesAt, partiesOf, partyAt } from "./core/seating";
import { tableList } from "./core/tables";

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

const samePlace = (a, b) => Boolean(a) === Boolean(b) && (!a || ["x", "y", "w", "h", "sides", "vertical"].every((k) => a[k] === b[k]));

export function useFloor({ plan: standard, sala }) {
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

  const plan = useMemo(() => planForDay(standard, dayDoc), [standard, dayDoc]);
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
   * → { error } o { tell: avviso per la cucina, "" se non serve }
   */
  const apply = async ({ tables = [], seats: wanted = [] }) => {
    const seats = wanted.map((s) => ({ ...s, tables: tableList(s.tables) }));
    const moves = tables.map((t) => ({ n: t.number, before: placeOf(t.number), after: t }));
    const back = () => saveDayTables(day, Object.fromEntries(moves.map(({ n, before }) => [n, before])));
    undoStack.current.push({ moves, seats });
    setUndoCount(undoStack.current.length);
    // I tavoli si vedono subito al posto nuovo, prima della risposta del server.
    const moved = moves.length > 0 ? saveDayTables(day, Object.fromEntries(tables.map((t) => [t.number, t]))) : Promise.resolve();
    moved.catch(() => {}); // se fallisce lo dice l'await qui sotto
    try {
      if (seats.length > 0) await changeTables(seats);
    } catch (err) {
      clearUndo();
      if (moves.length > 0) back().catch((e) => console.error("[sala] Tavoli non rimessi a posto:", e));
      return { error: seatingErrorText(err) };
    }
    try { await moved; } catch (err) { clearUndo(); return { error: failed(err) }; }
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
  const undo = async () => {
    const step = undoStack.current.pop();
    setUndoCount(undoStack.current.length);
    if (!step) return null;
    if (step.id) return undoFurniture(step);
    const back = step.moves.map(({ n, before }) => ({ ...tableByNumber(standard, n), ...before, number: n }));
    const others = withTables(plan, back);
    const taken = step.seats.some(({ party, tables }) => party.tables.some((n) => !tables.includes(n) && partiesAt(parties, n).some((p) => p.key !== party.key && !step.seats.some((x) => x.party.key === p.key))));
    if (taken || step.moves.some(({ n, after }) => !samePlace(placeOf(n), after)) || back.some((t) => !fits(others, t, [t.number]))) {
      clearUndo();
      return "Nel frattempo la sala è cambiata: non annullo.";
    }
    try {
      if (step.seats.length > 0) await changeTables(step.seats.map(({ party, tables }) => ({ party: { ...party, tables }, tables: party.tables })));
    } catch (err) { clearUndo(); return seatingErrorText(err); }
    if (step.moves.length === 0) return null;
    try { await saveDayTables(day, Object.fromEntries(step.moves.map(({ n, before }) => [n, before]))); return null; } catch (err) { return failed(err); }
  };
  const reset = async () => { clearUndo(); try { await resetFloorDay(day); return null; } catch (err) { return failed(err); } };

  // Prenotazioni e tavoli del giorno sono arrivati: prima non si può dire quali tavoli sono liberi.
  const ready = booked.day === day && moves.day === day;

  return { ready, plan, parties, info, apart, loose, blockOf, freeBlock, unitOf, day, service, today, live, look, moved: Object.keys(dayDoc?.tables || {}).length > 0, apply, putFurniture, undo, canUndo: undoCount > 0, reset };
}
