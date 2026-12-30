// Turni, ore, paghe e incassi per le pagine del personale: letti solo se chi
// guarda può vederli (core/permissions.js, firestore.rules).
import { useEffect, useMemo, useState } from "react";
import { subscribeClocks, subscribePay, subscribeRota, subscribeShifts } from "./shiftsData";
import { fetchClosedOrdersInRange, aggregateOrders } from "./statsData";
import { atTime, revenueByDay } from "./core/shifts.js";
import { shiftDay } from "./core/service.js";
import { subscribeStaff, isStaffRole } from "./staffData";

const failed = (what) => (err) => console.error(`[personale] Lettura ${what} fallita:`, err);

export function useNow(every = 20_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), every); return () => clearInterval(id); }, [every]);
  return now;
}
/** Le persone vere: non l'account dell'assistente. */
export function usePeople() {
  const [people, setPeople] = useState([]);
  useEffect(() => subscribeStaff((list) => setPeople(list.filter((m) => isStaffRole(m.role)).sort((a, b) => (a.name || "").localeCompare(b.name || ""))), failed("personale")), []);
  return people;
}
/** uid: solo le proprie ore (chi non vede quelle di tutti). null finché non si sa. */
export function useShifts({ from, to, uid }) {
  const [shifts, setShifts] = useState(null);
  useEffect(() => { setShifts(null); return subscribeShifts({ from, to, uid }, setShifts, failed("ore")); }, [from, to, uid]);
  return shifts;
}
export function useClocks(uid) {
  const [clocks, setClocks] = useState(null);
  useEffect(() => subscribeClocks(uid, setClocks, failed("timbrature")), [uid]);
  return clocks;
}
export function useRota({ from, to }) {
  const [rota, setRota] = useState(null);
  useEffect(() => { setRota(null); return subscribeRota({ from, to }, setRota, failed("turni")); }, [from, to]);
  return rota;
}
const NO_PAY = {};
export function usePay(allowed) {
  const [pay, setPay] = useState(NO_PAY);
  useEffect(() => (allowed ? subscribePay(setPay, failed("paghe")) : undefined), [allowed]);
  return allowed ? pay : NO_PAY;
}
/** { giorno: centesimi }, o null finché si legge (sempre null senza permesso). refresh: rilegge quando cambia. */
export function useRevenue({ from, to }, allowed, refresh = 0) {
  const [orders, setOrders] = useState(null);
  useEffect(() => {
    if (!allowed) return undefined;
    let gone = false;
    if (!refresh) setOrders(null);
    fetchClosedOrdersInRange(atTime(from, "05:00"), atTime(shiftDay(to, 1), "05:00")).then((list) => { if (!gone) setOrders(list); }, (err) => { failed("incassi")(err); if (!gone) setOrders([]); });
    return () => { gone = true; };
  }, [from, to, allowed, refresh]);
  return useMemo(() => (allowed && orders ? revenueByDay(orders, (o) => aggregateOrders([o]).revenueCents) : null), [orders, allowed]);
}
