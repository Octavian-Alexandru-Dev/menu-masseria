// Stato della piantina (FloorScreen.jsx): la sala standard, il giorno e il
// turno che si guardano, i tavoli mossi quel giorno, i gruppi di quel turno, e
// le azioni. Le regole sono in src/core/ (seating.js, floorPlan.js), le
// scritture in seatingData.js e floorPlanData.js.
import { useEffect, useMemo, useRef, useState } from "react";
import { subscribeReservationsForDate } from "./reservationsData";
import { subscribeFloorPlan, subscribeFloorDay, saveDayTables, saveFurniture, resetFloorDay } from "./floorPlanData";
import { changeTables, seatingErrorText } from "./seatingData";
import { fits, furnitureById, furnitureProblem, planForDay, sameFurniture, tableByNumber, withFurniture, withTables } from "./core/floorPlan";
import { floorInfo, partiesOf, partyAt } from "./core/seating";
import { tablesText } from "./core/tables";

const VIEW_KEY = "mdp.floorView"; // "map" | "list", su questo dispositivo

/** plan: undefined finché si legge, null se la sala non è configurata. */
export function useFloorPlan() {
  const [plan, setPlan] = useState(undefined);
  const [view, setViewState] = useState(() => { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "map"; } catch { return "map"; } });
  useEffect(() => subscribeFloorPlan(setPlan, (err) => { console.error("[sala] Piantina non letta:", err); setPlan(null); }), []);
  /** remember: false = solo per adesso, senza cambiare la scelta del dispositivo. */
  const setView = (next, { remember = true } = {}) => {
    setViewState(next);
    if (!remember) return;
    try { localStorage.setItem(VIEW_KEY, next); } catch { /* vale fino alla chiusura della pagina */ }
  };
  return { plan, view, setView };
}

const samePlace = (a, b) => Boolean(a) === Boolean(b) && (!a || ["x", "y", "w", "h", "sides"].every((k) => a[k] === b[k]));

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
  const info = floorInfo(plan, parties, live ? kitchenProblemsByOrder : {});
  const groups = parties.filter((p) => p.tables.length > 1 && p.tables.every((n) => partyAt(parties, n)?.key === p.key)).map((p) => p.tables);
  /** I tavoli che si muovono insieme a questo. */
  const blockOf = (n) => (partyAt(parties, n)?.tables || [n]).filter((x) => tableByNumber(plan, x));

  /* ---- posizione dei tavoli ---- */
  const placeOf = (n) => dayDoc?.tables?.[n] || null;
  const undoStack = useRef([]);
  const [undoCount, setUndoCount] = useState(0);
  const clearUndo = () => { undoStack.current = []; setUndoCount(0); };
  useEffect(clearUndo, [day]);
  const failed = (err) => { console.error("[sala] Sala non salvata:", err); return "Non salvato: controlla la connessione e riprova."; };

  // Le azioni restituiscono un messaggio d'errore, o null.
  const place = async (tables) => {
    undoStack.current.push(tables.map((t) => ({ n: t.number, before: placeOf(t.number), after: t })));
    setUndoCount(undoStack.current.length);
    try { await saveDayTables(day, Object.fromEntries(tables.map((t) => [t.number, t]))); return null; } catch (err) { clearUndo(); return failed(err); }
  };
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
    const back = step.map(({ n, before }) => ({ ...tableByNumber(standard, n), ...before, number: n }));
    const others = withTables(plan, back);
    if (step.some(({ n, after }) => !samePlace(placeOf(n), after)) || back.some((t) => !fits(others, t, [t.number]))) {
      clearUndo();
      return "Nel frattempo i tavoli sono stati spostati da un altro dispositivo: non annullo.";
    }
    try { await saveDayTables(day, Object.fromEntries(step.map(({ n, before }) => [n, before]))); return null; } catch (err) { return failed(err); }
  };
  const reset = async () => { clearUndo(); try { await resetFloorDay(day); return null; } catch (err) { return failed(err); } };

  /* ---- chi siede dove ---- */
  const seat = async (party, tables) => {
    try {
      await changeTables(party, tables);
      clearUndo(); // annullare uno spostamento non deve disfare un'unione
      // La cucina ha in mano una comanda con il vecchio numero.
      const told = party.kind === "order" && (party.doc.items || []).length > 0 && tables[0] !== party.tables[0];
      return { ok: true, tell: told ? `Avvisa la cucina: sulle comande già stampate c'è il tavolo ${tablesText(party.tables)}.` : "" };
    } catch (err) {
      return { ok: false, error: seatingErrorText(err) };
    }
  };

  // Prenotazioni e tavoli del giorno sono arrivati: prima non si può dire quali tavoli sono liberi.
  const ready = booked.day === day && moves.day === day;

  return { ready, plan, parties, info, groups, blockOf, day, service, today, live, look, moved: Object.keys(dayDoc?.tables || {}).length > 0, movedTable: (n) => Boolean(placeOf(n)), place, putFurniture, undo, canUndo: undoCount > 0, reset, seat };
}
