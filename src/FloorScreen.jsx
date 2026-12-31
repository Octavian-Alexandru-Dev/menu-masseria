// Tavoli › Piantina: la sala dall'alto, in scala (FloorMap.jsx), usata come un
// tavolo vero e non come un modulo. La stessa schermata sui due dispositivi: sul
// telefono la mappa prende tutto lo spazio tra le due barre e un pannello compare
// solo quando serve; alla cassa il pannello è la colonna di destra.
//
// I gesti, sempre attivi (niente «modalità sposta», niente conferme: si annulla):
//   toccare un tavolo occupato   la comanda (prenotato: la sua tendina)
//   toccare un tavolo libero     quante persone? un tocco, ed è aperto
//   trascinare un tavolo         si sposta; attaccato a un altro diventano un
//                                tavolo solo, con il numero più piccolo («Separa»
//                                li divide)
//   due tocchi su un tavolo      gira
//   due tocchi sul pavimento     ingrandisce lì, o torna a tutta la sala
//   tenere premuto               un cerchio si riempie, poi la tendina con tutto
//                                quello che si può fare al tavolo (core/tableMenu.js);
//                                trascinando, i clienti si portano a un altro tavolo
//   trascinare chi aspetta       dalla lista al suo tavolo
//   trascinare una panca         si aggancia al lato di un tavolo, o si stacca (core/benches.js)
//   trascinare una persona       dove siede davvero attorno al tavolo (da vicino:
//                                «Persone e sedie» ingrandisce il tavolo: si spostano,
//                                aggiungono e tolgono anche le sedie vuote, e toccando
//                                una persona si dice chi è: seggiolone, vegetariano…)
//
// `mode`:
//   view       solo la mappa (fresh: la comanda appena aperta)
//   table      la tendina di un tavolo
//   card       un tavolo libero: quante persone?
//   people     un tavolo ingrandito, per sistemare persone e sedie (key: chi c'era; seat: quella toccata)
//   new        «Nuovo tavolo»: quante persone, poi si sceglie dove
//   assign     cambiare tavolo a un gruppo (key), toccandolo
//   place      far sedere chi è appena arrivato
//   arrange    la disposizione proposta per il turno, da usare o lasciare
//   menu       il riepilogo (sul telefono; alla cassa è sempre in vista)
//   bench      una panca toccata
//   item       un arredo toccato · furniture  le sue misure (solo amministratori)
//   prospetto  il foglio per la cucina
// Qui solo presentazione: decisioni in core/seating.js, dati in useFloor.js.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Undo2, Users, Utensils } from "lucide-react";
import FloorMap from "./FloorMap";
import ProspettoPanel from "./ProspettoPanel";
import { BenchPanel, ChoosePanel, DayBar, FurnitureEditPanel, FurniturePanel, GuestPad, ModeBar, FreeTablePanel, Overview, PanelTitle, PeoplePanel, Tray, dayLabel, dayText, todoOf } from "./floor/FloorPanels";
import TableMenu from "./floor/TableMenu";
import ArrangePanel from "./floor/ArrangePanel";
import { StaffNotesStrip } from "./StaffNotes";
import { confirmAction } from "./confirmDialog";
import { serviceLabel } from "./core/service";
import { cancelQuestion } from "./core/tableMenu";
import { useBack } from "./common/backStack";
import { pendingDishes } from "./orderDrafts";
import {
  TABLE_USES, broughtTogether, furnitureById, furnitureName, furnitureProblem, isOneBlock, addSeat, markSeat, movedFurniture, moveSeat, moveTables, newFurniture, putBack, removeSeat, rotateFurniture,
  rotateTables, seatsAround, tableByNumber, withFurniture, withTables,
} from "./core/floorPlan";
import { benchById, benchesAside, benchesOf, hookBench, moveBench, putAside, rotateBench, withBench } from "./core/benches";
import { guestSummary, summaryText } from "./core/seatKinds";
import { arrivingParty, bookedText, bookingsAt, checkAssignment, dropEffect, fitsWell, freeGroups, joinable, partyAt, partyFits, partyName, partyProblems, seatsText, withMarksAt, splitUnit, suggestGroup, tapWhileChoosing } from "./core/seating";
import { FONT, SIDE_PANEL_WIDTH, Notice, useCompactLayout } from "./TillUi";
import { isAdminRole } from "./staffData";
import { useFloor } from "./useFloor";

const VIEW = { type: "view" };
const MODE_TEXT = { assign: "Tocca il tavolo", place: "Tocca il tavolo", people: "Persone e sedie", arrange: "Disposizione consigliata", item: "Arredi", furniture: "Arredi" };
const NOTICE_MS = 6000;
const OPENING_MS = 1500; // quanto si aspetta la pagina della comanda prima di offrire «Apri la comanda»
const ZOOM_BUTTONS = 184; // px: alla cassa + e − stanno a sinistra

/**
 * sala: useSalaData · plan: la sala standard · onNew(campi) apre il modulo
 * completo · onList: passa all'elenco · onBottomSpace(px|null): altezza di ciò
 * che sta sotto la mappa, per non coprirlo con il pulsante dell'assistente ·
 * onCover(sì/no): c'è una tendina aperta, quel pulsante si toglie.
 * arriving: { party, fields, reservation, start } chi si sta facendo sedere
 * (core/seating.js > arrivingParty) · onSeat(chi, tavoli) apre la comanda →
 * il suo id, o null · onCancelArriving · moving: id della comanda a cui
 * cambiare tavolo · onMoved: finito, o lasciato perdere.
 */
export default function FloorScreen({
  t, menu, session, sala, plan: room, notes, onList, onNew, onOpenOrder, onOpenReservation, onAvvia, onBottomSpace, onCover, arriving = null, onSeat, onCancelArriving, moving = null, onMoved = () => {},
}) {
  const compact = useCompactLayout();
  const floor = useFloor({ plan: room, sala, menu });
  const { plan, standard, parties, info, today } = floor;
  const canFurnish = isAdminRole(session.role); // gli arredi sono della sala di ogni giorno
  const [mode, setMode] = useState(arriving ? { type: "place" } : moving ? { type: "assign", key: `order:${moving}` } : VIEW);
  const [guests, setGuests] = useState(null); // come `arriving`, ma scelti qui
  const [chosen, setChosen] = useState(null); // i tavoli scelti (assign, place); null = ancora il consiglio
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const say = (tone, text) => setNotice(text ? { tone, text } : null);
  const problem = (text) => text && say("error", text);
  const go = (next) => { setMode(next); setChosen(null); setNotice(null); };

  const who = arriving || guests;
  const choosing = mode.type === "assign" || mode.type === "place";
  const party = mode.type === "place" ? who?.party : mode.key ? parties.find((p) => p.key === mode.key) : null;
  const ready = floor.ready && (mode.type !== "place" || floor.live);
  // Il consiglio è già scelto: spesso basta confermare.
  const picked = !choosing || !party ? [] : chosen || (party.tables.length > 0 ? party.tables : ready ? suggestGroup(plan, parties, party, who?.start) : []);

  // Chi è appena arrivato siede adesso: si guarda il turno in corso.
  useEffect(() => { if (arriving) { floor.look(sala.now); setGuests(null); go({ type: "place" }); } }, [arriving]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (moving) { floor.look(sala.now); go({ type: "assign", key: `order:${moving}` }); } }, [moving]); // eslint-disable-line react-hooks/exhaustive-deps
  // Avviata, annullata, chiusa o spostata a un altro turno da un altro dispositivo.
  const gone = mode.type === "assign" && floor.ready && !party && !busy;
  useEffect(() => { if (gone) { go(VIEW); problem("Nel frattempo è cambiato qualcosa: questo gruppo non è più in questo turno."); onMoved(); } }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps
  // Il tavolo di cui si sistemano persone e sedie, finché c'è lo stesso gruppo.
  const peopleAt = mode.type === "people" && tableByNumber(plan, mode.table) && (partyAt(parties, mode.table)?.key || null) === mode.key ? floor.unitOf(mode.table)[0] : null;
  const left = mode.type === "people" && floor.ready && !peopleAt;
  useEffect(() => { if (left) go(VIEW); }, [left]);
  // I messaggi buoni se ne vanno da soli; gli errori restano fino al prossimo gesto.
  useEffect(() => {
    if (!notice || notice.tone === "error") return undefined;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const bottomRef = useRef(null);
  useLayoutEffect(() => {
    if (!compact || !onBottomSpace || !bottomRef.current) return undefined;
    const ro = new ResizeObserver(() => onBottomSpace(bottomRef.current?.offsetHeight || 0));
    ro.observe(bottomRef.current);
    return () => { ro.disconnect(); onBottomSpace(null); };
  }, [compact]); // eslint-disable-line react-hooks/exhaustive-deps

  // Aprendo un tavolo la comanda arriva nell'elenco prima della sua pagina: il
  // pannello resta com'era, se no sotto il dito cambierebbe tutto per un attimo.
  // Ma con la rete lenta (o senza) la pagina non si apre da sola: dopo poco si offre.
  const opening = useRef(null);
  const appeared = busy && mode.type === "card" && partyAt(parties, mode.table)?.kind === "order" ? partyAt(parties, mode.table).id : null;
  useEffect(() => {
    if (!appeared) return undefined;
    const timer = setTimeout(() => { opening.current.late = true; setBusy(false); go({ ...VIEW, fresh: appeared }); }, OPENING_MS);
    return () => clearTimeout(timer);
  }, [appeared]);

  /* ---- far sedere ---- */
  const change = async (action, okText = "") => {
    const { error, tell } = await floor.apply(action);
    if (error) { problem(error); return false; }
    if (tell) say("error", `${okText} ${tell}`.trim());
    return true;
  };
  const cancel = () => {
    if (arriving) onCancelArriving();
    if (moving) onMoved();
    setGuests(null);
    go(VIEW);
  };
  useBack(cancel, mode.type !== VIEW.type);
  /** Chi arriva: si apre la comanda. Un tavolo solo (anche già unito), si va a ordinare; se se ne sono scelti di più, si resta a guardare la sala. */
  const seatNew = async (them, tables) => {
    const single = tables.join() === floor.unitOf(tables[0]).join();
    const mine = { late: false };
    opening.current = mine;
    setBusy(true);
    const close = floor.gather(tables);
    const id = await onSeat(them, tables);
    setBusy(false);
    // Avviando una prenotazione il motivo lo dà già sala.startError.
    if (!id) { say("error", them.reservation ? "" : "Tavolo non aperto: controlla la connessione e riprova."); return; }
    if (close.length > 0) change({ tables: close });
    setGuests(null);
    if (mine.late) return; // intanto si è già andati avanti con «Apri la comanda»
    if (single) { onOpenOrder(id); return; }
    go({ ...VIEW, fresh: id });
    say("ok", `Tavolo ${Math.min(...tables)}: salvato. Quando vuoi, apri la comanda.`);
  };
  const seatKnown = async (them, tables) => {
    if (tables.join() === them.tables.join()) return;
    setBusy(true);
    go(VIEW);
    const text = seatsText([{ party: them, tables }]);
    say("ok", text);
    await change({ tables: floor.gather(tables), seats: [{ party: them, tables }] }, text);
    setBusy(false);
    if (moving) onMoved();
  };
  const seat = (tables) => (mode.type === "place" ? seatNew(who, tables) : seatKnown(party, tables));

  // Quante persone, dal tavolo toccato (o da «Nuovo tavolo», senza tavolo).
  const onGuests = (number) => (adults, children) => {
    const block = number ? floor.freeBlock(number) : [];
    const fields = { tableNumber: number || 0, tables: block, tableName: "", adults, children, notes: "" };
    const them = { fields, reservation: null, party: arrivingParty(fields), start: number };
    if (number && partyFits(plan, block, them.party)) { seatNew(them, block); return; }
    setGuests(them);
    go({ type: "place" });
  };

  /** Un gruppo che c'è già, al tavolo n: se basta è fatta, se no (o se c'è un avviso) si sceglie e si conferma. */
  const seatAt = (them, n) => {
    if (them.tables.includes(n)) return;
    const block = partyAt(parties, n) ? [n] : floor.freeBlock(n);
    const { error, warnings } = checkAssignment(plan, parties, them, block);
    if (error) { problem(error); return; }
    const well = partyFits(plan, block, them);
    if (warnings.length === 0 && well) { seatKnown(them, block); return; }
    go({ type: "assign", key: them.key });
    setChosen(well ? block : suggestGroup(plan, parties, them, n));
  };

  /* ---- prendere in mano i clienti ---- */
  const mapApi = useRef(null);
  const [carry, setCarry] = useState(null); // { party, at: [x, y], over: numero | null }
  const onLift = (target, at) => setCarry({ party: partyAt(parties, target.table), at, over: null });
  const onCarry = (at, over) => setCarry((c) => c && { ...c, at, over: over?.table || null });
  const onCarryEnd = (over) => { if (over && carry) seatAt(carry.party, over.table); setCarry(null); };
  // Lo stesso partendo da chi aspetta un tavolo, fuori dalla mappa.
  const grab = useRef(null);
  const carryProps = (them) => ({
    onPointerDown: (e) => { if (e.button > 0 || busy) return; grab.current = { x: e.clientX, y: e.clientY, moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId); },
    onPointerMove: (e) => {
      const g = grab.current;
      if (!g || g.done || (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 9)) return;
      g.moved = true;
      const at = mapApi.current.pointOf(e);
      g.over = mapApi.current.tableAt(at);
      setCarry({ party: them, at, over: g.over?.table || null });
    },
    onPointerUp: () => { const g = grab.current; if (!g?.moved) { grab.current = null; return; } g.done = true; setCarry(null); if (g.over) seatAt(them, g.over.table); },
    onPointerCancel: () => { grab.current = null; setCarry(null); },
    // Il «click» che il browser manda dopo un trascinamento non è un tocco.
    onClickCapture: (e) => { if (grab.current?.moved) { e.preventDefault(); e.stopPropagation(); } grab.current = null; },
  });

  /* ---- trascinare e girare ---- */
  const peopleIn = (numbers) => numbers.reduce((s, n) => s + (info.get(n)?.people || 0), 0);
  const item = mode.item ? furnitureById(plan, mode.item) : null;
  const { draft } = mode;
  const onMove = (target, dx, dy, snap) => {
    if (target.furniture) {
      const moved = movedFurniture(draft || furnitureById(plan, target.furniture), dx, dy);
      const wrong = furnitureProblem(moved, plan, standard);
      return { plan: withFurniture(plan, moved.id, moved), ok: !wrong, wrong, item: moved };
    }
    if (target.bench) {
      const { bench, ok } = moveBench(plan, target.bench, dx, dy);
      return { plan: ok ? withBench(plan, bench) : plan, ok, bench };
    }
    const unit = floor.unitOf(target.table);
    if (target.person >= 0) {
      const here = unit.map((n) => tableByNumber(plan, n));
      const count = peopleIn(unit);
      const marks = info.get(unit[0]).marks;
      const from = seatsAround(plan, here, count, marks)[target.person];
      const { tables, seat: at } = moveSeat(plan, here, count, target.person, from.x + dx, from.y + dy, marks);
      return { plan: withTables(plan, tables), ok: true, tables, seat: at };
    }
    const { tables, ok } = moveTables(plan, unit, dx, dy, snap);
    const after = withTables(plan, tables);
    const moved = tables.map((x) => x.number);
    const { seats } = dropEffect({ before: plan, after, standard, parties, moved });
    const link = seats.find((s) => moved.every((n) => s.tables.includes(n)))?.tables || freeGroups(after, standard, parties).find((g) => g.includes(moved[0]) && g.length > moved.length);
    return { plan: after, ok, tables, link };
  };
  const settle = (tables) => {
    const after = withTables(plan, tables);
    const moved = tables.map((x) => x.number);
    const { seats, conflict } = dropEffect({ before: plan, after, standard, parties, moved });
    // Mentre si sceglie, un tavolo attaccato a quelli scelti è scelto anche lui.
    if (!choosing) setMode(VIEW);
    else if (moved.every((n) => !partyAt(parties, n)) && picked.some((n) => moved.some((m) => broughtTogether(after, standard, m, n)))) setChosen([...new Set([...picked, ...moved])]);
    const loose = freeGroups(after, standard, parties).find((g) => g.includes(moved[0]) && g.length > moved.length);
    const text = seatsText(seats) || (loose ? `Uniti: ora è il tavolo ${loose[0]}.` : "");
    if (conflict) say("info", `${text} ${conflict.map(partyName).join(" e ")} hanno due conti diversi: i tavoli restano solo vicini.`.trim());
    else say("ok", text);
    change({ tables, seats }, text);
  };
  const onDrop = (target, result) => {
    if (target.furniture) {
      setNotice(result.ok ? null : { tone: "error", text: `${result.wrong} È rimasto dov'era.` });
      if (draft) { if (result.ok) setMode((m) => ({ ...m, draft: result.item })); return; }
      if (result.ok) floor.putFurniture(target.furniture, result.item).then(problem);
      return;
    }
    if (target.bench) {
      if (result.ok) { setNotice(null); change({ benches: [result.bench] }); } else problem("Qui la panca non ci sta: è rimasta dov'era.");
      return;
    }
    if (target.person >= 0) {
      setNotice(null);
      if (peopleAt) setMode((m) => ({ ...m, seat: result.seat }));
      if (result.tables.length > 0) change({ tables: result.tables });
      return;
    }
    if (!result.ok) { problem("Qui non ci sta: il tavolo è rimasto dov'era."); return; }
    const still = result.tables.every((x) => { const was = tableByNumber(plan, x.number); return was.x === x.x && was.y === x.y; });
    if (!still) settle(result.tables);
  };
  const rotate = (n) => {
    const { tables, ok } = rotateTables(plan, floor.unitOf(n));
    if (ok) settle(tables);
    else problem("Girato non ci sta: prima fai spazio intorno.");
  };
  const separate = (n) => {
    const numbers = floor.unitOf(n);
    const split = splitUnit({ plan, standard, parties, numbers });
    if (!split) { problem("Non c'è spazio per separarli: prima sposta qualcosa."); return; }
    go(VIEW);
    // Chi resta a un tavolo troppo piccolo si vede subito.
    const tight = split.seats.flatMap(({ party: p, tables }) => partyProblems(plan, [], { ...p, tables }));
    const text = [seatsText(split.seats) || `Separati: ${numbers.join(" e ")}.`, ...tight].join(" ");
    say(tight.length > 0 ? "info" : "ok", text);
    change(split, text);
  };
  /* ---- persone e sedie del tavolo ingrandito ---- */
  const unit = peopleAt ? floor.unitOf(peopleAt) : [];
  const around = unit.map((n) => tableByNumber(plan, n));
  const [guestCount, marks, seatedParty] = [peopleIn(unit), info.get(peopleAt)?.marks || [], peopleAt ? partyAt(parties, peopleAt) : null];
  const seats = peopleAt ? seatsAround(plan, around, guestCount, marks) : [];
  const seatIndex = mode.seat ? seats.findIndex((s) => s.x === mode.seat.x && s.y === mode.seat.y) : -1;
  const chooseSeat = (at) => setMode((m) => ({ ...m, seat: at, bench: null }));
  const handPlaced = around.filter((x) => x.places.length > 0 || x.fixed);
  const usualPlaces = () => { chooseSeat(null); change({ tables: handPlaced.map((x) => ({ ...x, places: [], fixed: false })) }); };
  const markGuest = (mark) => {
    const next = markSeat(plan, around, guestCount, seatIndex, mark, marks);
    change({ tables: next.tables, marks: { party: seatedParty, next: withMarksAt(plan, seatedParty, unit, next.marks) } });
  };
  const newSeat = () => {
    const added = addSeat(plan, around, guestCount, marks);
    if (!added) { problem("Non c'è posto per un'altra sedia."); return; }
    setNotice(null);
    chooseSeat(added.seat);
    change({ tables: added.tables });
  };
  const dropSeat = () => { chooseSeat(null); change({ tables: removeSeat(plan, around, guestCount, seatIndex, marks).tables }); };

  /* ---- panche ---- */
  const bench = mode.bench ? benchById(plan, mode.bench) : null;
  const chooseBench = (id) => setMode((m) => ({ ...m, seat: null, bench: id }));
  const turnBench = (id) => {
    const { bench: next, ok } = rotateBench(plan, id);
    if (ok) change({ benches: [next] });
    else problem(benchById(plan, id)?.table ? "È al tavolo: per girarla prima staccala." : "Girata non ci sta: prima fai spazio intorno.");
  };
  const storeBench = () => { const next = putAside(plan, bench.id); if (peopleAt) chooseBench(null); else go(VIEW); change({ benches: [next] }); };
  // Prima quelle da parte, poi quelle staccate in sala.
  const spareBench = benchesAside(plan)[0] || benchesOf(plan).find((b) => !b.table) || null;
  const newBench = () => {
    const next = hookBench(plan, around, spareBench, seats);
    if (!next) { problem("Non c'è posto per un'altra panca a questo tavolo."); return; }
    setNotice(null);
    chooseBench(next.id);
    change({ benches: [next] });
  };

  /* ---- cancellare un tavolo, o toglierlo dalla sala ---- */
  const cancelTable = async (them) => {
    const [number] = them.tables;
    const question = cancelQuestion(them.doc, pendingDishes(them.doc));
    go(VIEW);
    if (question && !await confirmAction({ title: `Cancellare il tavolo ${number}?`, message: question, confirmLabel: "Cancella il tavolo", cancelLabel: "No, lascialo", danger: true })) return;
    setBusy(true);
    say("info", `Cancello il tavolo ${number}…`); // con poco segnale ci mette qualche secondo
    const { error, booking } = await floor.cancelOrder(them);
    setBusy(false);
    if (error) { problem(error); return; }
    const kitchen = (them.doc.items || []).length > 0 ? " Avvisa la cucina." : "";
    say("ok", `Tavolo ${number} cancellato.${booking ? ` ${booking.name || "La prenotazione"} torna in attesa.` : ""}${kitchen}`);
  };
  const renumber = (n, to) => {
    const { error, tables, seats, swap } = floor.renumber(n, to);
    if (error) { problem(error); return; }
    const text = `${swap ? `Scambiati: il ${n} ora è il ${to}, e il ${to} è il ${n}` : `Il ${n} ora è il ${to}`}, solo per ${today ? "oggi" : "quel giorno"}.`;
    go(VIEW);
    say("ok", text);
    change({ tables, seats }, text);
  };
  const removeTables = (numbers) => {
    go(VIEW);
    const expected = bookingsAt(floor.reservations, numbers).map(bookedText); // chi arriva all'altro turno resterebbe senza
    say(expected.length > 0 ? "error" : "ok", [`Tavolo ${numbers[0]} tolto dalla sala, solo per ${today ? "oggi" : "quel giorno"}.`, ...expected].join(" "));
    change({ tables: numbers.map((n) => ({ ...tableByNumber(plan, n), removed: true })) });
  };
  const returnTable = (them) => {
    const back = putBack(plan, them);
    if (!back) { problem("Non c'è spazio per rimetterlo: prima sposta qualcosa."); return; }
    go(VIEW);
    say("ok", `Tavolo ${back.number} di nuovo in sala.`);
    change({ tables: [back] });
  };
  /* ---- la disposizione consigliata ---- */
  // Se intanto cambia qualcosa (un collega, una prenotazione nuova) si ricalcola.
  const arranging = mode.type === "arrange" && floor.ready;
  const proposal = useMemo(() => (arranging ? floor.suggest() : null), [arranging, plan, parties.map((p) => `${p.key}:${p.tables}:${p.people}:${p.time}`).join("|"), floor.day, floor.service]); // eslint-disable-line react-hooks/exhaustive-deps
  const useProposal = async () => {
    setBusy(true);
    const error = await floor.arrange(proposal);
    setBusy(false);
    if (error) { problem(error); return; }
    go(VIEW);
    say("ok", "Tavoli disposti.");
  };
  const undo = () => { setNotice(null); floor.undo().then(problem); };
  const reset = async () => {
    const apart = parties.filter((p) => p.tables.length > 1 && !isOneBlock(standard, p.tables));
    if (await confirmAction({
      title: "Rimettere la sala standard?",
      message: `I tavoli tornano al loro posto; chi è assegnato resta al suo tavolo.${apart.length > 0 ? ` I tavoli uniti di ${apart.map(partyName).join(", ")} finiranno lontani: andranno riavvicinati.` : ""}`,
      confirmLabel: "Rimetti a posto",
    })) { go(VIEW); floor.reset().then(problem); }
  };

  /* ---- arredi ---- */
  // → true se l'arredo ci sta e si salva.
  const putFurniture = (next) => {
    const wrong = furnitureProblem(next, plan, standard);
    setNotice(wrong ? { tone: "error", text: wrong } : null);
    if (!wrong) floor.putFurniture(next.id, next).then(problem);
    return !wrong;
  };
  const removeFurniture = async () => {
    if (!await confirmAction({ title: `Togliere «${furnitureName(item)}»?`, message: "Sparisce dalla piantina di ogni giorno, per tutti.", confirmLabel: "Togli", danger: true })) return;
    go(VIEW);
    say("ok", `Tolto: ${furnitureName(item)}.`);
    floor.putFurniture(item.id, null).then(problem);
  };
  const addFurniture = () => go({ type: "furniture", isNew: true, draft: newFurniture({ ...plan, tables: [...plan.tables, ...standard.tables] }, `arredo-${Date.now()}`) });

  /* ---- toccare ---- */
  const onTap = (target) => {
    if (mode.type === "furniture" || arranging || busy) return;
    if (peopleAt) { if (target?.bench) { chooseBench(target.bench); return; } const at = target?.person >= 0 ? seats[target.person] : null; chooseSeat(at && { x: at.x, y: at.y }); return; }
    if (choosing) {
      if (!target?.table || !party) return;
      const block = partyAt(parties, target.table) ? [target.table] : floor.freeBlock(target.table);
      const next = tapWhileChoosing(plan, parties, party, picked, block);
      setNotice(null);
      if (next.error) problem(next.error);
      else if (next.done) seat(next.done);
      else setChosen(next.chosen);
      return;
    }
    if (!target) { go(VIEW); return; }
    if (target.furniture) { go({ type: "item", item: target.furniture }); return; }
    if (target.bench) { go({ type: "bench", bench: target.bench }); return; }
    const here = partyAt(parties, target.table);
    if (here?.kind === "order") onOpenOrder(here.id);
    else go({ type: here || tableByNumber(plan, target.table).use ? "table" : "card", table: target.table });
  };
  const quiet = arranging || choosing || peopleAt || mode.type === "furniture"; // mentre si sceglie vale solo toccare (e trascinare i tavoli)
  const onHold = (target) => { if (!busy && floor.ready) go({ type: "table", table: target.table }); };
  const onDouble = (target) => {
    if (busy || !floor.ready) return;
    if (target.table) rotate(target.table);
    else if (target.bench) turnBench(target.bench);
    else if (item) putFurniture(rotateFurniture(item));
  };

  const table = mode.table && tableByNumber(plan, mode.table) ? mode.table : null;
  const selected = choosing ? picked : table ? floor.blockOf(table) : [];
  // Chi c'è, in breve: bambini, celiaci… scritto sul tavolo e letto ad alta voce.
  const withSummary = (i) => {
    if (i.use) return { ...i, summary: [{ ...i.use, count: 0 }] };
    const summary = i.party ? guestSummary(floor.kinds, i.marks, i.children) : [];
    return summary.length > 0 ? { ...i, summary, label: `${i.label}, ${summaryText(summary)}` } : i;
  };
  const infoOf = (n) => {
    const i = withSummary((proposal?.info || info).get(n) || { status: "free", label: `Tavolo ${n}` });
    if (proposal?.info) return i;
    return { ...i, selected: selected.includes(n), dim: choosing && !selected.includes(n) && Boolean(i.party) && i.party.key !== party?.key };
  };

  // La tendina, finché il suo tavolo c'è.
  const menuAt = mode.type === "table" ? table : null;
  useEffect(() => { onCover?.(Boolean(menuAt)); }, [menuAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onCover?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  const near = menuAt ? joinable(plan, parties, floor.loose, menuAt) : [];
  const joinTo = (n) => {
    const { party: them, tables } = near.find((x) => x.number === n);
    const text = seatsText([{ party: them, tables }]);
    go(VIEW);
    say("ok", text);
    change({ seats: [{ party: them, tables }] }, text);
  };
  /** «Tavolo torta», o di nuovo un tavolo per i clienti. */
  const useFor = (use) => {
    const { use: now, ...it } = tableByNumber(plan, menuAt);
    go(VIEW);
    say("ok", now === use ? `Il ${menuAt} è di nuovo per i clienti.` : `Il ${menuAt} è il ${TABLE_USES[use].label.toLowerCase()}, solo per ${today ? "oggi" : "quel giorno"}.`);
    change({ tables: [now === use ? it : { ...it, use }] });
  };
  const act = (key, arg) => {
    const them = partyAt(parties, menuAt);
    const run = {
      open: () => onOpenOrder(them.id),
      arrived: () => { go(VIEW); onAvvia(them.doc); },
      guests: () => go({ type: "card", table: menuAt }),
      move: () => go({ type: "assign", key: them.key }),
      people: () => go({ type: "people", table: menuAt, key: them?.key || null }),
      booking: () => onOpenReservation(them.doc),
      turn: () => { go(VIEW); rotate(menuAt); },
      join: () => joinTo(arg),
      use: () => useFor(arg),
      split: () => separate(menuAt),
      unseat: () => seatKnown(them, []),
      cancel: () => cancelTable(them),
      remove: () => removeTables(floor.unitOf(menuAt)),
    };
    run[key]();
  };

  const todo = todoOf(floor);
  const overview = () => (
    <Overview t={t} compact={compact} floor={floor} todo={todo} go={go} printedBy={session.name} carryProps={compact ? null : carryProps} onAddFurniture={canFurnish ? addFurniture : null} onReturn={returnTable} onReset={reset} />
  );
  const panels = {
    view: compact ? null : overview,
    menu: overview,
    card: table && (busy || !partyAt(parties, table)) && (() => (
      <FreeTablePanel t={t} floor={floor} number={table} busy={busy} onClose={() => go(VIEW)} onGuests={onGuests(table)} onDetails={(children) => onNew({ tableNumber: table, children, joined: floor.loose })} onSeatHere={(them) => seatAt(them, table)} />
    )),
    people: peopleAt && (() => <PeoplePanel t={t} party={seatedParty} number={peopleAt} kinds={floor.kinds} seat={seats[seatIndex]} onMark={markGuest} bench={bench} onAddBench={spareBench ? newBench : null} onStoreBench={storeBench} onAdd={newSeat} onRemove={dropSeat} onUsual={handPlaced.length > 0 ? usualPlaces : null} onUndo={floor.canUndo ? undo : null} onDone={() => go(VIEW)} />),
    new: () => <><PanelTitle t={t} title="Quanti sono?" onClose={() => go(VIEW)} /><GuestPad t={t} fits={(n, children) => plan.tables.some((x) => fitsWell([x], n + children, children))} busy={busy} onPick={onGuests(null)} onDetails={(children) => onNew({ children, joined: floor.loose })} /></>,
    assign: party && (() => <ChoosePanel t={t} floor={floor} party={party} tables={picked} busy={busy} onCancel={cancel} onConfirm={() => seat(picked)} />),
    place: party && (() => <ChoosePanel t={t} floor={floor} party={party} tables={picked} busy={busy} onCancel={cancel} onConfirm={() => seat(picked)} />),
    arrange: proposal && (() => <ArrangePanel t={t} proposal={proposal} busy={busy} onUse={useProposal} onClose={() => go(VIEW)} />),
    bench: bench && (() => <BenchPanel t={t} bench={bench} onRotate={bench.table ? null : () => turnBench(bench.id)} onStore={storeBench} onDone={() => go(VIEW)} />),
    item: item && (() => (
      <FurniturePanel t={t} floor={floor} item={item} onRotate={() => putFurniture(rotateFurniture(item))} onEdit={() => go({ type: "furniture", draft: item })} onRemove={removeFurniture} onUndo={undo} onDone={() => go(VIEW)} />
    )),
    furniture: () => (
      <FurnitureEditPanel t={t} compact={compact} draft={draft} isNew={mode.isNew} onChange={(next) => { setNotice(null); setMode((m) => ({ ...m, draft: next })); }}
        onSave={() => { if (putFurniture(draft)) setMode({ type: "item", item: draft.id }); }} onCancel={() => go(mode.isNew ? VIEW : { type: "item", item: draft.id })} />
    ),
    prospetto: null,
  };
  const panel = panels[mode.type] || panels.view;
  const message = notice || (sala.startError ? { tone: "error", text: sala.startError } : null);

  const round = { height: 52, minWidth: 52, borderRadius: 16, border: "none", background: "#fff", color: "#1b1b1a", boxShadow: "0 2px 8px rgba(0,0,0,.25)", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer", fontFamily: FONT, fontSize: 16, fontWeight: 700, pointerEvents: "auto" };
  const main = { ...round, padding: "0 16px 0 12px", background: t.primary, color: t.bg, whiteSpace: "nowrap" };
  const map = (
    <div style={{ flex: 1, minHeight: 0, minWidth: 0, position: "relative", display: "flex" }}>
      <FloorMap plan={proposal?.plan || (draft ? withFurniture(plan, draft.id, draft) : plan)} infoOf={infoOf} links={arranging ? [] : choosing && picked.length > floor.unitOf(picked[0]).length ? [...floor.apart, picked] : floor.apart}
        draggable={(target) => (target.furniture ? target.furniture === (draft?.id || item?.id) : !busy && floor.ready && !draft && !arranging)} zoomButtons={!compact} loading={!floor.ready}
        pickFurniture={canFurnish && !choosing && !arranging} pickOnly={draft?.id} selectedFurniture={draft?.id || item?.id} onMove={onMove} onDrop={onDrop} onTap={onTap} onHold={quiet ? null : onHold} onDouble={quiet ? null : onDouble}
        benches={(!quiet || Boolean(peopleAt)) && !busy && floor.ready} selectedBench={bench?.id}
        people={!quiet && !busy && floor.ready} peopleAt={floor.ready ? peopleAt : null} kinds={floor.kinds} selectedSeat={peopleAt ? mode.seat : null}
        canLift={(target) => !quiet && !busy && floor.ready && Boolean(partyAt(parties, target.table))} onLift={onLift} onCarry={onCarry} onCarryEnd={onCarryEnd} highlight={carry?.over} apiRef={mapApi} focus={choosing || table ? selected : []}
        insetLeft={compact ? 0 : 66} label={`Piantina, ${serviceLabel(floor.service).toLowerCase()} di ${dayText(floor.day, floor.today).toLowerCase()}`} />
      {carry && (
        <div data-testid="carry" aria-hidden="true" style={{ position: "absolute", left: `clamp(90px, ${carry.at[0]}px, calc(100% - 90px))`, top: carry.at[1], transform: "translate(-50%, calc(-100% - 54px))", zIndex: 40, pointerEvents: "none", display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 14px", borderRadius: 999, background: "#1b1b1a", color: "#fff", boxShadow: "0 8px 22px rgba(0,0,0,.4)", fontSize: 17, fontWeight: 800, whiteSpace: "nowrap" }}>
          <Users size={20} />{carry.party.people} · {partyName(carry.party)}
        </div>
      )}
      {menuAt && <TableMenu t={t} floor={floor} number={menuAt} near={near.map((x) => x.number)} rectOf={() => mapApi.current?.rectOf(menuAt)} onAction={act} onNumber={(to) => renumber(floor.unitOf(menuAt)[0], to)} onClose={() => go(VIEW)} />}
      {/* Sopra la mappa: cosa è appena successo, e i soli pulsanti che servono. A destra resta il posto dell'assistente. */}
      <div style={{ position: "absolute", left: compact ? 10 : ZOOM_BUTTONS, right: compact ? 84 : 10, bottom: 12, display: "grid", gap: 8, pointerEvents: "none" }}>
        {compact && !panel && message && <div style={{ justifySelf: "start", padding: "10px 14px", borderRadius: 14, background: "#fff", boxShadow: "0 2px 10px rgba(0,0,0,.25)" }}><Notice notice={message} /></div>}
        <div style={{ display: "flex", gap: 8 }}>
          {mode.fresh && <button type="button" className="mdp-btn" onClick={() => onOpenOrder(mode.fresh)} style={main}><Utensils size={22} />Apri la comanda</button>}
          {floor.canUndo && (compact ? !panel || choosing : mode.type !== "item" && !peopleAt && !draft) && <button type="button" className="mdp-btn" aria-label="Annulla l'ultima cosa fatta" title="Annulla" onClick={undo} style={round}><Undo2 size={24} /></button>}
        </div>
      </div>
    </div>
  );
  const top = (
    <>
      {MODE_TEXT[mode.type] ? <ModeBar t={t} floor={floor} text={MODE_TEXT[mode.type]} everyDay={Boolean(item || draft)} /> : <DayBar t={t} floor={floor} onList={onList} onMenu={compact ? () => go({ type: mode.type === "menu" ? "view" : "menu" }) : null} />}
      <StaffNotesStrip notes={notes} style={{ margin: "8px 12px" }} />
    </>
  );
  const prospetto = mode.type === "prospetto" && <ProspettoPanel t={t} menu={menu} session={session} floor={floor} sheet={compact} dayLabel={dayLabel(floor.day)} onClose={() => go(VIEW)} />;

  if (compact) {
    return (
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", fontFamily: FONT, color: t.ink }}>
        {top}
        {map}
        <div ref={bottomRef} style={{ maxHeight: "74%", flexShrink: 0, display: "flex", flexDirection: "column" }}>
          {panel ? (
            <section aria-label="Dettagli della sala" style={{ overflowY: "auto", overscrollBehavior: "contain", padding: "12px 14px", display: "grid", gap: 10, background: t.bg, borderTop: `1px solid ${t.line}`, boxShadow: "0 -6px 18px rgba(0,0,0,.08)", boxSizing: "border-box" }}>
              {message && <Notice notice={message} />}{panel()}
            </section>
          ) : <Tray t={t} todo={todo} go={go} carryProps={carryProps} canArrange={floor.canArrange} />}
        </div>
        {prospetto}
      </div>
    );
  }
  return (
    <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: `minmax(0, 1fr) ${SIDE_PANEL_WIDTH}`, gridTemplateRows: "minmax(0, 1fr)", fontFamily: FONT, color: t.ink }}>
      <div style={{ minHeight: 0, minWidth: 0, display: "flex", flexDirection: "column" }}>{top}{map}</div>
      {prospetto || (
        <section aria-label="Dettagli della sala" style={{ minHeight: 0, overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 12, background: t.card, borderLeft: `1px solid ${t.line}` }}>
          {message && <Notice notice={message} />}{panel()}
        </section>
      )}
    </div>
  );
}
