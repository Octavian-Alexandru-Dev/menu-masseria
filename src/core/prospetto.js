// Prospetto per la cucina: quante persone per tavolo, fila per fila, e le
// quantità da preparare. Puro. Le preparazioni le scrive il ristoratore
// (Impostazioni > Preparazioni) nel documento del menù:
//   menu.preparations [{ id, name, adults, children, every }]
//   = `adults` pezzi per adulto e `children` per bambino, ogni `every` persone.
import { zoneOf, tableByNumber } from "./floorPlan.js";
import { partyName } from "./seating.js";
import { marksText, seatKinds } from "./seatKinds.js";

const qty = (v, fallback) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : fallback);

export const preparations = (menu) => (Array.isArray(menu?.preparations) ? menu.preparations : [])
  .filter((p) => p?.name).map((p, i) => ({ id: p.id || `prep-${i + 1}`, name: p.name, adults: qty(p.adults, 1), children: qty(p.children, 1), every: Math.max(1, Math.round(qty(p.every, 1))) }));

/** Dal modulo delle impostazioni ai dati da salvare; una riga senza nome è un errore. */
export function parsePreparations(rows) {
  if (rows.some((r) => !String(r.name || "").trim())) return { error: "Ogni preparazione deve avere un nome.", value: null };
  if (rows.some((r) => !r.adults && !r.children)) return { error: "Indica quante per adulto o per bambino.", value: null };
  return { error: null, value: preparations({ preparations: rows.map((r) => ({ ...r, name: r.name.trim() })) }) };
}

/** "1 per adulto, nessuno per bambino" / "1 ogni 4 persone". */
export function preparationText({ adults, children, every }) {
  if (adults === children) return every > 1 ? `${adults} ogni ${every} persone` : `${adults} a persona`;
  const each = every > 1 ? ` ogni ${every}` : "";
  const part = (n, one, many) => (n > 0 ? `${n} ${each ? `${each.trim()} ${many}` : `per ${one}`}` : `nessuno per ${one}`);
  return `${part(adults, "adulto", "adulti")}, ${part(children, "bambino", "bambini")}`;
}

/** Per un gruppo si arrotonda in su: un tagliere ogni 4 persone, in 5 ne servono 2. */
export const preparationFor = (prep, covers) => Math.ceil((((covers?.adults || 0) * prep.adults) + ((covers?.children || 0) * prep.children)) / prep.every - 1e-9);

/**
 * Le file nell'ordine della pianta, ciascuna con i suoi tavoli dal fondo in su
 * (o dall'alto, plan.readFrom); per ultimi i tavoli fuori pianta e chi non ha
 * ancora un tavolo. Tavoli uniti = un tavolo solo, nella fila del primo: un 4 e
 * un 2 attaccati sono un tavolo da 6. Righe: { party, tables, people, children, note };
 * nella nota anche chi sono (kinds: core/seatKinds.js).
 */
export function prospettoRows(plan, parties, kinds = []) {
  const zones = plan ? (plan.zones.length > 0 ? plan.zones.map((z) => z.name) : ["Tavoli"]) : [];
  const groups = [...zones.map((name) => ({ name, rows: [] })), { name: "Altri tavoli", rows: [] }, { name: "Senza tavolo", rows: [] }];
  const other = groups[groups.length - 2];
  const none = groups[groups.length - 1];
  for (const party of parties) {
    const t = plan && party.tables.map((n) => tableByNumber(plan, n)).find(Boolean);
    const zone = party.tables.length === 0 ? none : t ? groups[Math.max(0, zoneOf(plan, t))] : other;
    zone.rows.push({ party, tables: party.tables, people: party.people, children: party.covers?.children || 0, note: [party.notes, marksText(kinds, party.marks || [])].filter(Boolean).join(" · "), y: t ? t.y : 0 });
  }
  const dir = plan?.readFrom === "top" ? 1 : -1;
  for (const g of groups) if (g !== none) g.rows.sort((a, b) => dir * (a.y - b.y) || (a.tables[0] || 0) - (b.tables[0] || 0));
  return groups.filter((g) => g.rows.length > 0);
}

export const prospettoPeople = (parties) => parties.reduce((s, p) => s + p.people, 0);
export const prospettoTotals = (menu, parties) => preparations(menu).map((p) => ({ name: p.name, total: parties.reduce((s, x) => s + preparationFor(p, x.covers), 0) }));

/** Quello che la cassa stampa (escpos.js > buildProspettoTicket): fotografia del momento. */
export function buildProspettoPayload({ plan, parties, menu, serviceLabel, dayLabel, now = new Date(), printedBy = "" }) {
  return {
    title: "PROSPETTO", serviceLabel, dayLabel, people: prospettoPeople(parties),
    groups: prospettoRows(plan, parties, seatKinds(menu)).map((g) => ({
      name: g.name, people: g.rows.reduce((s, r) => s + r.people, 0),
      rows: g.rows.map((r) => ({
        people: r.people, table: r.tables.length > 0 ? String(r.tables[0]) : null, name: partyName(r.party), time: r.party.time, children: r.children, note: r.note,
      })),
    })),
    preparations: prospettoTotals(menu, parties),
    printedLabel: `Stampato alle ${now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}${printedBy ? ` - ${printedBy}` : ""}`,
  };
}
