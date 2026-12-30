// Il menù: cercare i piatti, leggere le impostazioni, preparare le modifiche.
import { parsePriceToCents, formatCentsAsPrice } from "../../src/core/money.js";
import { itemGoesToKitchen, defaultKitchenTicketForCategory } from "../../src/core/kitchenTicket.js";
import { menuEdits, combineEdits, MenuEditError, ON_REQUEST_PRICE, isOnRequestPrice } from "../../src/core/menuEdit.js";
import { defaultRepeatableForCategory } from "../../src/core/orderingOptions.js";
import { DISH_KINDS, kindLabel, kindOf, parseKind } from "../../src/core/dishKinds.js";
import { normalize, euro, euroToCents } from "../text.js";
import { findDish, findCategory } from "../find.js";
import { namedMenu } from "../menus.js";
import { MAIN_MENU, menusWithDish } from "../../src/core/menus.js";

const MENU_ADMINS = ["owner", "admin", "developer"];

const MAX_MENU_BYTES = 900_000; // come MenuApp.jsx: il limite di Firestore è 1 MiB

// Temi del menù (THEMES in shared.jsx, che importa React: qui solo i nomi).
const THEMES_IT = {
  rustica: "Calabria Rustica", ciro: "Cirò", uliveto: "Uliveto", minimal: "Minimal",
  bianco_terracotta: "Bianco e terracotta", bianco_oliva: "Bianco e oliva", bianco_vino: "Bianco e vino",
};

const LINKS = [["reviewLinks", "google"], ["reviewLinks", "tripadvisor"], ["socialLinks", "instagram"], ["socialLinks", "facebook"], ["socialLinks", "shop"]];

const fieldPath = (k) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : `\`${k.replace(/[`\\]/g, "\\$&")}\``);

const priceText = (p) => (isOnRequestPrice(p) ? "su richiesta" : `€ ${p || "0,00"}`);

const yesNo = (v, what) => {
  if (v === undefined || v === null) return undefined;
  if (typeof v === "boolean") return v;
  const n = normalize(v);
  if (["si", "true", "1"].includes(n)) return true;
  if (["no", "false", "0"].includes(n)) return false;
  throw new Error(what);
};

// Prezzo del menù: numero o "12,50" → "12,50"; "su richiesta" → SU RICHIESTA.
function menuPrice(ctx, value, what) {
  if (typeof value === "string" && isOnRequestPrice(value)) return ON_REQUEST_PRICE;
  const cents = euroToCents(ctx, value, what);
  if (cents == null) throw new ctx.ToolError("INVALID_INPUT", `Prezzo mancante per "${what}".`);
  return formatCentsAsPrice(cents);
}

// Le richieste della persona → modifiche di menuEdit.js (in ordine:
// categorie, piatti, impostazioni), righe leggibili per la conferma, avvisi
// e costi interni (menuCosts/data, documento a parte).
function planMenuChanges(ctx, menu, { piatti, categorie, impostazioni }) {
  const edits = [];
  const lines = [];
  const warnings = [];
  const costs = {};
  const created = [];
  // Copia di lavoro: una categoria creata qui si può già usare per un piatto.
  let work = menu;
  const apply = (edit) => { edits.push(edit); work = edit(work); };
  const bool = (v, what) => {
    try { return yesNo(v, what); } catch { throw new ctx.ToolError("INVALID_INPUT", `${what}: sì o no.`); }
  };
  // Tipo del piatto o della categoria (core/dishKinds.js); "" lo toglie.
  const kind = (v) => {
    if (v === undefined || v === null) return undefined;
    const key = parseKind(v);
    if (key === null) throw new ctx.ToolError("INVALID_INPUT", `Tipo «${v}» sconosciuto: ${DISH_KINDS.map((k) => k.label).join(", ")}.`);
    return key;
  };
  const setKind = (target, value, fields, parts) => {
    const key = kind(value);
    if (key === undefined || key === (target.kind || "")) return;
    fields.kind = key;
    parts.push(key ? `tipo: ${kindLabel(key)}` : "senza tipo");
  };
  const staleTranslations = (catId, itemId, name) => {
    const langs = Object.entries(menu.translations || {}).filter(([, tr]) => (itemId ? tr?.categories?.[catId]?.items?.[itemId] : tr?.categories?.[catId])).map(([l]) => l);
    if (langs.length) warnings.push(`Traduzioni di «${name}» (${langs.join(", ")}) da rivedere: Menù › Impostazioni › Traduzioni.`);
  };

  for (const c of categorie) {
    if (c.nuova) {
      const name = String(c.nome || "").trim();
      if (!name) throw new ctx.ToolError("INVALID_INPUT", "Manca il nome della nuova categoria.");
      if (work.categories.some((x) => normalize(x.name) === normalize(name))) throw new ctx.ToolError("INVALID_INPUT", `La categoria «${name}» c'è già.`);
      const id = `cat-${ctx.db.newId().slice(0, 8).toLowerCase()}`;
      apply(menuEdits.addCategory({ id, name, subtitle: String(c.sottotitolo || "").trim(), visible: bool(c.visibile, "visibile") ?? true, ...(kind(c.tipo) ? { kind: kind(c.tipo) } : {}), items: [] }));
      lines.push(`nuova categoria «${name}»`);
      created.push({ categoria: name, id });
      continue;
    }
    const cat = findCategory(ctx, work.categories, c.categoria);
    if (c.elimina) {
      apply(menuEdits.removeCategory(cat.id));
      lines.push(`ELIMINA la categoria «${cat.name}»${cat.items.length ? ` con i suoi ${cat.items.length} piatti` : ""}`);
      warnings.push(`Eliminare «${cat.name}» la toglie dal menù dei clienti e dai piatti da ordinare${cat.items.length ? `, con ${cat.items.length} piatti` : ""}. Le comande già fatte non cambiano.`);
      continue;
    }
    const fields = {};
    const parts = [];
    if (c.nome !== undefined && String(c.nome).trim() && c.nome.trim() !== cat.name) { fields.name = c.nome.trim(); parts.push(`nome → «${fields.name}»`); }
    if (c.sottotitolo !== undefined && String(c.sottotitolo).trim() !== (cat.subtitle || "")) { fields.subtitle = String(c.sottotitolo).trim(); parts.push(fields.subtitle ? `sottotitolo «${fields.subtitle}»` : "senza sottotitolo"); }
    const vis = bool(c.visibile, "visibile");
    if (vis !== undefined && vis !== (cat.visible !== false)) { fields.visible = vis; parts.push(vis ? "visibile ai clienti" : "nascosta ai clienti"); }
    setKind(cat, c.tipo, fields, parts);
    if (Object.keys(fields).length) apply(menuEdits.updateCategory(cat.id, fields));
    if (fields.name || fields.subtitle !== undefined) staleTranslations(cat.id, null, cat.name);
    const kitchen = bool(c.inComanda, "inComanda");
    if (kitchen !== undefined) { apply(menuEdits.setCategoryKitchenTicket(cat.id, kitchen)); parts.push(kitchen ? "tutti i piatti in comanda" : "nessun piatto in comanda"); }
    if (c.sposta) {
      const dir = c.sposta === "prima" ? -1 : c.sposta === "dopo" ? 1 : 0;
      if (!dir) throw new ctx.ToolError("INVALID_INPUT", "sposta: prima o dopo.");
      apply(menuEdits.moveCategory(cat.id, dir)); parts.push(`spostata ${c.sposta}`);
    }
    if (!parts.length) continue;
    lines.push(`categoria «${cat.name}»: ${parts.join(", ")}`);
  }

  for (const p of piatti) {
    if (p.nuovo) {
      const name = String(p.nome || "").trim();
      if (!name) throw new ctx.ToolError("INVALID_INPUT", "Manca il nome del nuovo piatto.");
      if (p.prezzo === undefined || p.prezzo === null || p.prezzo === "") throw new ctx.ToolError("NEEDS_ACTION", `A che prezzo metto «${name}»? (o "su richiesta")`);
      if (!p.categoria) throw new ctx.ToolError("NEEDS_ACTION", `In quale categoria metto «${name}»?`, { categorie: work.categories.map((c) => c.name) });
      const cat = findCategory(ctx, work.categories, p.categoria);
      const all = work.categories.flatMap((c) => c.items);
      if (all.some((i) => normalize(i.name) === normalize(name))) warnings.push(`C'è già un piatto «${name}» nel menù.`);
      const id = ctx.db.newId().slice(0, 10).toLowerCase();
      const kitchen = bool(p.inComanda, "inComanda");
      const item = {
        id, name, price: menuPrice(ctx, p.prezzo, name),
        kitchenTicket: kitchen ?? defaultKitchenTicketForCategory(cat), repeatable: defaultRepeatableForCategory(cat),
        visible: bool(p.visibile, "visibile") ?? true, staffOnly: bool(p.fuoriMenu, "fuoriMenu") ?? false,
        description: String(p.descrizione || "").trim(), tag: String(p.etichetta || "").trim(),
        searchTags: String(p.paroleChiave || "").trim(), image: "", ...(kind(p.tipo) ? { kind: kind(p.tipo) } : {}),
      };
      apply(menuEdits.addItem(cat.id, item));
      lines.push(`nuovo piatto «${name}» in ${cat.name} a ${priceText(item.price)}${item.staffOnly ? " (fuori menù, solo staff)" : ""}${item.kitchenTicket ? "" : " (non in comanda)"}`);
      created.push({ piatto: name, id });
      if (p.costo !== undefined && p.costo !== null && p.costo !== "") costs[id] = formatCentsAsPrice(euroToCents(ctx, p.costo, name));
      continue;
    }
    const dishes = work.categories.flatMap((c) => c.items.map((item) => ({ item, category: c })));
    const { item, category } = findDish(ctx, dishes, p.piatto);
    if (p.elimina) {
      apply(menuEdits.removeItem(item.id));
      lines.push(`ELIMINA «${item.name}» (${category.name})`);
      warnings.push(`«${item.name}» sparisce dal menù dei clienti e dai piatti da ordinare. Le comande già fatte non cambiano. Per toglierlo solo per oggi basta nasconderlo.`);
      continue;
    }
    const fields = {};
    const parts = [];
    const setText = (key, input, label) => {
      if (input === undefined || input === null) return;
      const v = String(input).trim();
      if (v === (item[key] || "")) return;
      fields[key] = v;
      parts.push(v ? `${label} «${v}»` : `senza ${label}`);
    };
    if (p.nome !== undefined && String(p.nome).trim() && p.nome.trim() !== item.name) { fields.name = p.nome.trim(); parts.push(`nome → «${fields.name}»`); }
    if (p.prezzo !== undefined && p.prezzo !== null && p.prezzo !== "") {
      const price = menuPrice(ctx, p.prezzo, item.name);
      if (price !== item.price) {
        fields.price = price;
        parts.push(`prezzo ${priceText(item.price)} → ${priceText(price)}`);
        const before = parsePriceToCents(item.price);
        if (before > 0 && parsePriceToCents(price) > before * 2) warnings.push(`Il prezzo di «${item.name}» più che raddoppia (${priceText(item.price)} → ${priceText(price)}): controlla.`);
      }
    }
    setText("description", p.descrizione, "descrizione");
    setText("tag", p.etichetta, "etichetta");
    setText("searchTags", p.paroleChiave, "parole di ricerca");
    const vis = bool(p.visibile, "visibile");
    if (vis !== undefined && vis !== (item.visible !== false)) { fields.visible = vis; parts.push(vis ? "di nuovo disponibile" : "nascosto (non si vede e non si ordina)"); }
    const staff = bool(p.fuoriMenu, "fuoriMenu");
    if (staff !== undefined && staff !== !!item.staffOnly) { fields.staffOnly = staff; parts.push(staff ? "fuori menù (solo staff)" : "nel menù dei clienti"); }
    const kitchen = bool(p.inComanda, "inComanda");
    if (kitchen !== undefined && kitchen !== itemGoesToKitchen(item)) { fields.kitchenTicket = kitchen; parts.push(kitchen ? "va in comanda" : "non va in comanda"); }
    setKind(item, p.tipo, fields, parts);
    if (Object.keys(fields).length) apply(menuEdits.updateItem(item.id, fields));
    if (fields.name || fields.description !== undefined || fields.tag !== undefined) staleTranslations(category.id, item.id, item.name);
    if (p.categoria) {
      const to = findCategory(ctx, work.categories, p.categoria);
      if (to.id !== category.id) { apply(menuEdits.moveItemToCategory(item.id, to.id)); parts.push(`spostato in ${to.name}`); }
    }
    if (p.sposta) {
      const dir = p.sposta === "prima" ? -1 : p.sposta === "dopo" ? 1 : 0;
      if (!dir) throw new ctx.ToolError("INVALID_INPUT", "sposta: prima o dopo.");
      apply(menuEdits.moveItem(item.id, dir)); parts.push(`spostato ${p.sposta} nella categoria`);
    }
    if (p.costo !== undefined && p.costo !== null && p.costo !== "") {
      costs[item.id] = formatCentsAsPrice(euroToCents(ctx, p.costo, item.name));
      parts.push(`costo interno € ${costs[item.id]}`);
    }
    if (!parts.length) continue;
    lines.push(`«${item.name}»: ${parts.join(", ")}`);
  }

  if (impostazioni) {
    const s = impostazioni;
    const fields = {};
    const parts = [];
    const text = (key, input, label) => {
      if (input === undefined || input === null) return;
      const v = String(input).trim();
      if (v === (menu[key] || "")) return;
      fields[key] = v;
      parts.push(`${label} «${v}»`);
    };
    text("restaurantName", s.nomeLocale, "nome del locale");
    text("location", s.luogo, "luogo");
    text("tagline", s.sottotitolo, "frase d'apertura");
    text("footerNote", s.notaPiePagina, "nota a piè di pagina");
    if (s.tema !== undefined && s.tema !== null) {
      const key = Object.keys(THEMES_IT).find((k) => k === s.tema || normalize(THEMES_IT[k]) === normalize(s.tema));
      if (!key) throw new ctx.ToolError("INVALID_INPUT", `Tema sconosciuto. Temi: ${Object.entries(THEMES_IT).map(([k, v]) => `${k} (${v})`).join(", ")}.`);
      if (key !== (menu.theme || "minimal")) { fields.theme = key; parts.push(`grafica ${THEMES_IT[key]}`); }
    }
    if (s.copertoAdulti !== undefined || s.copertoBambini !== undefined) {
      const coperto = { adults: menu.coperto?.adults || "", children: menu.coperto?.children || "" };
      if (s.copertoAdulti !== undefined) coperto.adults = formatCentsAsPrice(euroToCents(ctx, s.copertoAdulti, "coperto adulti") ?? 0);
      if (s.copertoBambini !== undefined) coperto.children = formatCentsAsPrice(euroToCents(ctx, s.copertoBambini, "coperto bambini") ?? 0);
      if (JSON.stringify(coperto) !== JSON.stringify({ adults: menu.coperto?.adults || "", children: menu.coperto?.children || "" })) {
        fields.coperto = { ...(menu.coperto || {}), ...coperto };
        parts.push(`coperto adulti € ${coperto.adults || "—"}, bambini € ${coperto.children || "—"}`);
      }
    }
    const search = bool(s.ricerca, "ricerca");
    if (search !== undefined && search !== (menu.searchEnabled !== false)) { fields.searchEnabled = search; parts.push(search ? "ricerca dei piatti attiva" : "ricerca dei piatti spenta"); }
    if (Object.keys(fields).length) apply(menuEdits.updateFields(fields));
    for (const [k, v] of Object.entries(s.link || {})) {
      const entry = LINKS.find(([, key]) => key === k);
      if (!entry) throw new ctx.ToolError("INVALID_INPUT", `Link sconosciuto "${k}": ${LINKS.map(([, key]) => key).join(", ")}.`);
      const [group] = entry;
      const cur = menu[group]?.[k] || {};
      const change = {};
      if (v?.url !== undefined && String(v.url).trim() !== (cur.url || "")) {
        const url = String(v.url).trim();
        if (url && !/^https:\/\/[^\s]+$/.test(url)) throw new ctx.ToolError("INVALID_INPUT", `Link ${k}: serve un indirizzo che inizia con https://.`);
        change.url = url;
      }
      const vis = bool(v?.visibile, `link ${k}`);
      if (vis !== undefined && vis !== (cur.visible === true)) change.visible = vis;
      if (!Object.keys(change).length) continue;
      apply(menuEdits.updateLink(group, k, change));
      parts.push(`link ${k}${change.url !== undefined ? ` ${change.url || "tolto"}` : ""}${change.visible !== undefined ? (change.visible ? " (visibile)" : " (nascosto)") : ""}`);
    }
    if (parts.length) lines.push(`impostazioni: ${parts.join(", ")}`);
  }

  if (!lines.length) throw new ctx.ToolError("INVALID_INPUT", "Il menù è già così: nessuna modifica da fare.");
  return { edits, lines, warnings, costs, created };
}

// Un piatto copiato sta in più menù: se è finito, va tolto anche dagli altri.
async function sameDishElsewhere(ctx, before, after, openId) {
  const was = new Map(before.categories.flatMap((c) => c.items).map((i) => [i.id, JSON.stringify(i)]));
  const changed = after.categories.flatMap((c) => c.items).filter((i) => was.has(i.id) && was.get(i.id) !== JSON.stringify(i));
  const others = changed.length ? await ctx.db.query("menus") : [];
  if (!others.length) return [];
  const main = openId === MAIN_MENU ? before : await ctx.db.get("menu/data");
  return changed.flatMap((i) => {
    const names = menusWithDish(i.id, main, others, openId).map((m) => m.name);
    return names.length ? [`«${i.name}» è anche in: ${names.join(", ")}. Lì non cambia, se non lo chiedi.`] : [];
  });
}

export const menuTools = {
  async menu_piatti_cerca({ testo, categoria, menu: menuName }, ctx) {
    const which = await namedMenu(ctx, menuName);
    const menu = await ctx.db.get(which.path);
    if (!menu) throw new ctx.ToolError("NOT_FOUND", "Il menù non è ancora stato pubblicato.");
    // Il costo interno solo a chi gestisce il menù (come la cassa: TillMenu è per gli admin).
    const costs = MENU_ADMINS.includes(ctx.user.role) ? (await ctx.db.get("menuCosts/data")) || {} : null;
    const n = normalize(testo);
    const c = normalize(categoria);
    const out = [];
    for (const cat of menu.categories || []) {
      if (c && !normalize(cat.name).includes(c)) continue;
      for (const item of cat.items || []) {
        const hay = normalize(`${item.name} ${item.description || ""} ${item.searchTags || ""} ${cat.name}`);
        if (n && !hay.includes(n)) continue;
        const cents = parsePriceToCents(item.price);
        out.push({
          id: item.id, nome: item.name, categoria: cat.name, categoriaId: cat.id,
          prezzo: cents > 0 ? euro(cents) : item.price || "", descrizione: item.description || "",
          visibileAiClienti: item.visible !== false && cat.visible !== false && !item.staffOnly, soloStaff: !!item.staffOnly,
          nascosto: item.visible === false, inComanda: itemGoesToKitchen(item),
          tipo: kindOf(item, cat), etichetta: item.tag || "", paroleChiave: item.searchTags || "", foto: !!item.image,
          ...(costs ? { costo: costs[item.id] ? `€ ${costs[item.id]}` : null } : {}),
        });
      }
    }
    return ctx.ok({
      menu: which.name, ...(menu.fixedPrice ? { prezzoFisso: `€ ${menu.fixedPrice} a persona`, comprende: menu.included || "", copertoCompreso: Boolean(menu.coversIncluded) } : {}),
      totale: out.length, piatti: out.slice(0, 40),
      categorie: (menu.categories || []).map((x) => ({ id: x.id, nome: x.name, sottotitolo: x.subtitle || "", visibile: x.visible !== false, piatti: (x.items || []).length })),
    });
  },

  // Impostazioni del menù (MenuSettings.jsx > Locale e grafica, Coperto e
  // ricerca, Link e social): com'è adesso, per cambiarle con menu_carta_prepara.
  async menu_carta_leggi(_input, ctx) {
    const menu = await ctx.db.get("menu/data");
    if (!menu) throw new ctx.ToolError("NOT_FOUND", "Il menù non è ancora stato pubblicato.");
    const link = (g, k) => ({ url: menu[g]?.[k]?.url || "", visibile: menu[g]?.[k]?.visible === true });
    return ctx.ok({
      nomeLocale: menu.restaurantName || "", luogo: menu.location || "", sottotitolo: menu.tagline || "", notaPiePagina: menu.footerNote || "",
      tema: menu.theme || "minimal", temi: Object.keys(THEMES_IT),
      copertoAdulti: menu.coperto?.adults || "", copertoBambini: menu.coperto?.children || "", ricerca: menu.searchEnabled !== false,
      link: Object.fromEntries(LINKS.map(([g, k]) => [k, link(g, k)])),
      lingue: Object.keys(menu.translations || {}),
      categorie: (menu.categories || []).map((x) => ({ id: x.id, nome: x.name, sottotitolo: x.subtitle || "", visibile: x.visible !== false, piatti: (x.items || []).length })),
    });
  },

  // Gestione menù dalla chat: piatti, categorie e impostazioni in UNA bozza
  // (il menù è un solo documento: due bozze non si possono unire). Stesse
  // modifiche della cassa (src/core/menuEdit.js), applicate al menù com'è
  // sul server; la conferma fallisce se nel frattempo è cambiato.
  // `menu`: il nome di uno degli altri menù (domenica, operai…); senza, il principale.
  async menu_carta_prepara({ piatti = [], categorie = [], impostazioni = null, menu: menuName }, ctx) {
    if (!MENU_ADMINS.includes(ctx.user.role)) throw new ctx.ToolError("FORBIDDEN", "Il menù lo modificano solo il proprietario e gli amministratori.");
    if (!piatti.length && !categorie.length && !impostazioni) throw new ctx.ToolError("INVALID_INPUT", "Nessuna modifica indicata.");
    const which = await namedMenu(ctx, menuName);
    const isMain = which.id === MAIN_MENU;
    if (!isMain && impostazioni) throw new ctx.ToolError("INVALID_INPUT", `Le impostazioni valgono per tutti i menù: rifai la richiesta senza indicare «${which.name}».`);
    const { doc: menu, updateTime } = await ctx.db.get(which.path, { meta: true });
    if (!menu) throw new ctx.ToolError("NOT_FOUND", "Il menù non esiste ancora: crealo da un backup nella cassa.");
    const costsMeta = await ctx.db.get("menuCosts/data", { meta: true });
    const plan = planMenuChanges(ctx, menu, { piatti, categorie, impostazioni });

    let next;
    try {
      next = combineEdits(...plan.edits)(menu);
    } catch (err) {
      if (err instanceof MenuEditError) throw new ctx.ToolError("INVALID_INPUT", err.message);
      throw err;
    }
    const nextData = { ...next };
    delete nextData.id; // aggiunto dalla lettura, non è un campo del documento
    if (JSON.stringify(nextData).length > MAX_MENU_BYTES) throw new ctx.ToolError("INVALID_INPUT", "Il menù diventerebbe troppo grande per essere salvato.");
    const fields = Object.keys(nextData).filter((k) => JSON.stringify(nextData[k]) !== JSON.stringify(menu[k]));
    const writes = [];
    if (fields.length) writes.push({ op: "update", path: which.path, ifUpdateTime: updateTime, fields, data: Object.fromEntries(fields.map((k) => [k, nextData[k]])) });
    if (Object.keys(plan.costs).length) {
      writes.push(costsMeta.doc
        ? { op: "update", path: "menuCosts/data", ifUpdateTime: costsMeta.updateTime, fields: Object.keys(plan.costs).map(fieldPath), data: plan.costs }
        : { op: "create", path: "menuCosts/data", data: plan.costs });
    }
    if (!writes.length) throw new ctx.ToolError("INVALID_INPUT", "Il menù è già così: nessuna modifica da fare.");
    return ctx.draft({
      summary: `${isMain ? "Menù" : which.name}: ${plan.lines.join(" · ")}`.slice(0, 1500),
      preview: { chiave: isMain ? "carta" : `carta:${which.id}`, modifiche: plan.lines },
      warnings: [...plan.warnings, ...await sameDishElsewhere(ctx, menu, next, which.id)],
      writes,
      result: plan.created.length ? { nuovi: plan.created } : {},
    });
  },
};
