// COPIA da HACCP-Control/src/core/temperatureGrid.js: non modificarla qui. Si cambia
// nell'HACCP e si ricopia (vedi src/haccp/README.md).
// Fasce del registro temperature e griglia del report: una riga per
// giorno e per apparecchio, una colonna per orario di controllo (10, 13,
// 18, 21). Le stesse fasce sono quelle tra cui sceglie l'operatore in
// TemperatureCheck.jsx (e il bot, campo `fascia`): una lettura registrata
// "Ore 18:00" finisce nella colonna 18 anche se presa alle 19:40. Le
// letture vecchie (fasce apertura / metà giornata / chiusura, prima delle
// quattro colonne) vanno nella colonna più vicina all'ora in cui sono state
// prese. Se due letture cadono nella stessa colonna compaiono entrambe, in
// ordine. Logica pura: la usano PrintReport.jsx, TemperatureCheck.jsx,
// schedule.js, il bot e i dati demo; è provata in tests/report-grid.spec.js.

export const REPORT_HOURS = [10, 13, 18, 21];

const pad = (h) => String(h).padStart(2, "0");
export const TEMPERATURE_SLOTS = REPORT_HOURS.map((hour) => ({ id: `ore-${pad(hour)}`, hour, label: `Ore ${pad(hour)}:00` }));

// Nomi delle fasce usate prima delle quattro colonne: restano solo per
// mostrare le letture già registrate.
export const LEGACY_SLOT_LABELS = { apertura: "Apertura", "meta-giornata": "Metà giornata", chiusura: "Chiusura" };

export function slotLabel(slotId) {
  return TEMPERATURE_SLOTS.find((s) => s.id === slotId)?.label || LEGACY_SLOT_LABELS[slotId] || slotId || "";
}

export function columnForTime(date, hours = REPORT_HOURS) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  let best = 0;
  for (let i = 1; i < hours.length; i++) {
    if (Math.abs(hours[i] * 60 - minutes) < Math.abs(hours[best] * 60 - minutes)) best = i;
  }
  return best;
}

// Fascia suggerita per una lettura presa a quest'ora: la colonna più vicina.
export function slotForTime(date = new Date()) {
  return TEMPERATURE_SLOTS[columnForTime(date)].id;
}

// Colonna di una lettura: quella della fascia scelta; per le fasce vecchie
// (o assenti) quella più vicina all'ora di rilevazione `at` (Date).
export function columnForLog(log, at, hours = REPORT_HOURS) {
  const slot = TEMPERATURE_SLOTS.find((s) => s.id === log.slot);
  const index = slot ? hours.indexOf(slot.hour) : -1;
  if (index >= 0) return index;
  return at ? columnForTime(at, hours) : -1;
}

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// logs: [{ ...lettura (slot), at: Date (ora di rilevazione), equipmentName, zoneName }]
// → [{ day: "AAAA-MM-GG", date: Date, equipmentId, equipmentName, zoneName,
//      range: {min,max}|null, cells: [[lettura…] per ogni colonna] }]
// in ordine di giorno, poi zona, poi apparecchio.
export function buildTemperatureGrid(logs, { hours = REPORT_HOURS, equipment = [] } = {}) {
  const rows = new Map();
  for (const log of logs) {
    if (!log.at) continue;
    const day = dayKey(log.at);
    const key = `${day}|${log.equipmentId}`;
    if (!rows.has(key)) {
      const eq = equipment.find((e) => e.id === log.equipmentId);
      rows.set(key, {
        day, date: new Date(log.at.getFullYear(), log.at.getMonth(), log.at.getDate()),
        equipmentId: log.equipmentId, equipmentName: log.equipmentName || eq?.name || "—", zoneName: log.zoneName || "",
        range: eq && eq.tMin != null && eq.tMax != null ? { min: eq.tMin, max: eq.tMax } : null,
        cells: hours.map(() => []),
      });
    }
    rows.get(key).cells[columnForLog(log, log.at, hours)].push(log);
  }
  for (const row of rows.values()) for (const cell of row.cells) cell.sort((a, b) => a.at - b.at);
  return [...rows.values()].sort((a, b) =>
    a.day.localeCompare(b.day) || a.zoneName.localeCompare(b.zoneName, "it") || a.equipmentName.localeCompare(b.equipmentName, "it"));
}
