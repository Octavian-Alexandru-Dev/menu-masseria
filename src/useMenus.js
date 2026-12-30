// Quale menù si vede. Per i clienti (useShownMenu): quello dell'indirizzo, o
// quello del momento. Per il personale (useMenus): tutti, e quello di ogni
// tavolo. Le regole sono in core/menus.js.
import { useEffect, useMemo, useState } from "react";
import { serviceNow } from "./core/service.js";
import { asMenu, MAIN_MENU, MAIN_MENU_NAME, orderMenuId, shownMenu } from "./core/menus.js";
import { subscribeMenus, subscribeOneMenu } from "./menusData";

const CLOCK_MS = 60_000; // al cambio di turno il menù cambia da solo, anche a pagina aperta

function useServiceNow() {
  const [now, setNow] = useState(serviceNow);
  useEffect(() => {
    const timer = setInterval(() => setNow((before) => {
      const next = serviceNow();
      return next.day === before.day && next.service === before.service ? before : next;
    }), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * main: il principale (useMenu) · asked: il menù dell'indirizzo, o null
 * → il menù da mostrare, o null finché non si sa. Se un menù non c'è più, il principale.
 */
export function useShownMenu(main, asked = null) {
  const now = useServiceNow();
  const id = main ? asked || shownMenu(main, now).id : MAIN_MENU;
  const [found, setFound] = useState({ id: null, menu: null });
  useEffect(() => {
    if (id === MAIN_MENU) return undefined;
    return subscribeOneMenu(id, (menu, { fromCache }) => {
      if (!menu && fromCache) return; // senza rete e mai visto: non vuol dire che non c'è
      setFound({ id, menu });
    }, (err) => { console.error("[menù] Lettura fallita:", err); setFound({ id, menu: null }); });
  }, [id]);
  return useMemo(() => {
    if (!main || id === MAIN_MENU) return main;
    return found.id === id ? asMenu(main, found.menu) : null;
  }, [main, id, found]);
}

/**
 * list: undefined finché si leggono, poi [{ id, name, … }] senza il principale.
 * ready: prima, `forOrder` darebbe il principale anche a un tavolo che ne usa un altro.
 */
export function useMenus(main) {
  const now = useServiceNow();
  const [list, setList] = useState(undefined);
  useEffect(() => subscribeMenus(setList, (err) => { console.error("[menù] Elenco non letto:", err); setList([]); }), []);
  return useMemo(() => {
    const byId = (id) => (list || []).find((m) => m.id === id) || null;
    const all = [{ id: MAIN_MENU, name: MAIN_MENU_NAME }, ...(list || []).map(({ id, name }) => ({ id, name }))];
    /** Il menù con cui si prende la comanda di un tavolo; se è stato eliminato, il principale. */
    const forOrder = (order) => {
      const variant = byId(orderMenuId(order, main, now));
      return { id: variant?.id || MAIN_MENU, menu: asMenu(main, variant, { order: true }) };
    };
    return { list, ready: list !== undefined, all, byId, now, forOrder };
  }, [main, list, now]);
}
