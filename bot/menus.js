// Quale menù vale: quello del momento o di un tavolo, come nell'app
// (src/core/menus.js), oppure quello nominato dalla persona.
import { asMenu, MAIN_MENU, MAIN_MENU_NAME, orderMenuId } from "../src/core/menus.js";
import { serviceNow } from "../src/core/service.js";
import { normalize } from "./text.js";

/** order: la comanda, o null per il menù del momento. Con forOrder c'è anche il prezzo fisso da mettere in conto. */
export async function currentMenu(ctx, { order = null, forOrder = false } = {}) {
  const main = await ctx.db.get("menu/data");
  if (!main?.menuPlan && !order?.menuId) return main;
  const toWall = ctx.clock.toWall || ((d) => d); // l'ora del locale: il server è in UTC
  const opened = order?.openedAt ? toWall(new Date(order.openedAt)) : null;
  const id = orderMenuId({ menuId: order?.menuId, openedAt: opened }, main, serviceNow(toWall(ctx.clock.now)));
  return id === MAIN_MENU ? main : asMenu(main, await ctx.db.get(`menus/${id}`), { order: forOrder });
}

/** "domenica" → { id, path, name } del menù con quel nome; senza nome, il principale. */
export async function namedMenu(ctx, text) {
  const wanted = normalize(text).replace(/^menu\s+((del|dello|della|degli|dei|di)\s+)?/, "");
  if (!wanted || wanted === "principale") return { id: MAIN_MENU, path: "menu/data", name: MAIN_MENU_NAME };
  const all = await ctx.db.query("menus");
  const found = all.find((m) => normalize(m.name) === wanted) || all.find((m) => normalize(m.name).includes(wanted));
  if (!found) throw new ctx.ToolError("NOT_FOUND", `Non c'è un menù «${text}». Ci sono: ${[MAIN_MENU_NAME, ...all.map((m) => m.name)].join(", ")}.`);
  return { id: found.id, path: `menus/${found.id}`, name: found.name };
}
