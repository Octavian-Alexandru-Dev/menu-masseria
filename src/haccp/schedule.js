// COPIA di haccp/src/core/schedule.js: non si modifica qui (masseria/coordinamento/copie.mjs).
// Calendario dei controlli: dal piano HACCP (plan.js) — o, se il locale
// non ne ha ancora importato uno, da un piano minimo ricavato
// dall'anagrafica — calcola cosa c'è da fare oggi, questa settimana e
// questo mese, e cosa risulta già fatto confrontandolo con le
// registrazioni reali. Funzioni pure, senza Firestore: la dashboard
// (Dashboard.jsx) passa i dati già letti.
//
// Linguaggio volutamente neutro: un controllo è "Da fare" o "Fatto",
// mai "in ritardo" o "saltato" (stessa scelta del piano di pulizia: l'app
// aiuta a non dimenticare, non sorveglia). Il momento della giornata e il
// giorno consigliato sono indicazioni, non scadenze che scattano.

import { columnForLog } from "./temperatureGrid.js";

// Momento del piano → fascia del registro temperature (colonna del report):
// apertura ore 10, servizio ore 13, chiusura ore 21. Una lettura conta per
// il momento se cade nella sua colonna (fascia scelta, o ora per le letture
// registrate con le fasce di prima).
export const MOMENT_TO_SLOT = { apertura: "ore-10", servizio: "ore-13", pomeriggio: "ore-18", chiusura: "ore-21" };
const WEEKDAY_IDS = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
const WEEKDAY_LABELS = { lun: "lunedì", mar: "martedì", mer: "mercoledì", gio: "giovedì", ven: "venerdì", sab: "sabato", dom: "domenica" };

export const SECTIONS = [
  { id: "apertura", label: "Apertura" },
  { id: "servizio", label: "Durante il servizio" },
  { id: "pomeriggio", label: "Pomeriggio" },
  { id: "chiusura", label: "Chiusura" },
  { id: "giornata", label: "In giornata" },
  { id: "settimana", label: "Questa settimana" },
  { id: "mese", label: "Questo mese" },
];

export function startOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const diff = (d.getDay() + 6) % 7; // lunedì = 0
  d.setDate(d.getDate() - diff);
  return d;
}

export function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function startOfDayLocal(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

const at = (r) => r.recordedAt || r.createdAt;
const tsToDate = (v) => (v && typeof v.toDate === "function" ? v.toDate() : v ? new Date(v) : new Date());

// Piano minimo quando non c'è un manuale importato: temperature di tutti
// gli apparecchi in apertura e chiusura, e il piano di pulizia con le sue
// frequenze. Stessa forma dei `controls` del piano importato.
export function derivedControls(cleaningTasks) {
  const controls = [
    { id: "auto-temperature", title: "Temperature frigo e congelatori", register: "temperature", frequency: { type: "giornaliera", moments: ["apertura", "chiusura"] } },
    { id: "auto-inizio-lavoro", title: "Check-list inizio lavoro", register: "inizio-lavoro", frequency: { type: "giornaliera", moments: ["apertura"] } },
  ];
  for (const t of cleaningTasks.filter((x) => x.active !== false)) {
    const type = t.frequency || "giornaliera";
    controls.push({
      id: `auto-pulizia-${t.id}`, title: t.name, register: "pulizie", cleaningTaskId: t.id,
      frequency: type === "giornaliera" ? { type, moments: ["chiusura"] } : { type },
    });
  }
  for (const r of ["cotture", "abbattimento", "accettazione"]) {
    controls.push({ id: `auto-${r}`, title: null, register: r, frequency: { type: "al-bisogno" } });
  }
  return controls;
}

// Controlli dei registri accesi in "Moduli attivi" (settings/modules):
// temperature e pulizie ci sono sempre, un registro mai configurato è
// acceso. Home, report, scontrino, allarmi push e assistente usano questa
// stessa funzione, così dicono tutti la stessa cosa.
const ALWAYS_ON = ["temperature", "pulizie"];
export function enabledControls(controls, modules) {
  return controls.filter((c) => ALWAYS_ON.includes(c.register) || modules?.[c.register] !== false);
}

// Controlli effettivi con i riferimenti già tradotti in id dei documenti.
export function effectiveControls(planDoc, cleaningTasks) {
  if (!planDoc?.plan) return { controls: derivedControls(cleaningTasks), fromPlan: false };
  const maps = planDoc.maps || {};
  const controls = planDoc.plan.controls.map((c) => ({
    ...c,
    equipmentIds: (c.equipmentIds || []).map((id) => maps.equipment?.[id]).filter(Boolean),
    cleaningTaskId: c.cleaningTaskId ? maps.cleaningTasks?.[c.cleaningTaskId] : undefined,
    zoneId: c.zoneId ? maps.zones?.[c.zoneId] : undefined,
  }));
  return { controls, fromPlan: true };
}

function occursInDay(freq, date) {
  if (!freq.weekdays || freq.weekdays.length === 0) return true;
  return freq.weekdays.includes(WEEKDAY_IDS[date.getDay()]);
}

function hintFor(freq) {
  if (freq.type === "settimanale" && freq.weekdays?.length) return `consigliato ${freq.weekdays.map((d) => WEEKDAY_LABELS[d]).join(", ")}`;
  if (freq.type === "mensile" && freq.dayOfMonth) return `consigliato il giorno ${freq.dayOfMonth}`;
  return "";
}

// Registrazioni che "contano" per un controllo in un periodo, dalla più
// recente.
function recordsFor(control, { tempLogs, cleaningLogs, entries, equipmentIds }, since) {
  const after = (r) => at(r) == null || tsToDate(at(r)) >= since;
  if (control.register === "temperature") {
    return tempLogs.filter((l) => after(l) && equipmentIds.includes(l.equipmentId));
  }
  if (control.register === "pulizie") {
    return cleaningLogs.filter((l) => after(l) && l.taskId === control.cleaningTaskId);
  }
  return entries.filter((e) => after(e) && (e.controlId === control.id || (e.registerType === control.register && !e.controlId)));
}

/**
 * @returns {{ sections: {id,label,items}[], onDemand: object[], progress: {done,total} }}
 */
export function buildSchedule({ controls, equipment, tempLogs = [], cleaningLogs = [], entries = [], now = new Date(), customLabels = {} }) {
  const dayStart = startOfDayLocal(now);
  const weekStart = startOfWeek(now);
  const monthStart = startOfMonth(now);
  const activeEquipment = equipment.filter((e) => e.active !== false);
  const bySection = Object.fromEntries(SECTIONS.map((s) => [s.id, []]));
  const onDemand = [];

  for (const control of controls) {
    const freq = control.frequency || { type: "giornaliera" };
    if (freq.type === "al-bisogno") {
      onDemand.push(control);
      continue;
    }
    if (freq.type === "annuale" && freq.month && freq.month !== now.getMonth() + 1) continue;
    if (freq.type === "giornaliera" && !occursInDay(freq, now)) continue;

    let equipmentIds = [];
    if (control.register === "temperature") {
      equipmentIds = control.equipmentIds?.length
        ? control.equipmentIds
        : activeEquipment.filter((e) => !control.zoneId || e.zoneId === control.zoneId).map((e) => e.id);
      equipmentIds = equipmentIds.filter((id) => activeEquipment.some((e) => e.id === id));
      if (equipmentIds.length === 0) continue;
    }

    const since = freq.type === "giornaliera" ? dayStart : freq.type === "settimanale" ? weekStart : monthStart;
    const records = recordsFor(control, { tempLogs, cleaningLogs, entries, equipmentIds }, since)
      .sort((a, b) => tsToDate(at(b)) - tsToDate(at(a)));
    const title = control.title || customLabels[control.register] || control.register;
    const base = {
      controlId: control.id, title, register: control.register, instructions: control.instructions || "",
      responsible: control.responsible || "operatore", ccpId: control.ccpId, manualRef: control.manualRef || "",
      cleaningTaskId: control.cleaningTaskId,
    };

    if (freq.type === "giornaliera") {
      const moments = freq.moments?.length ? freq.moments : [null];
      moments.forEach((moment, index) => {
        let doneCount;
        let total;
        let last;
        let missing;
        if (control.register === "temperature") {
          const slot = moment ? MOMENT_TO_SLOT[moment] : null;
          const column = slot ? columnForLog({ slot }) : -1;
          const inSlot = records.filter((r) => !slot || columnForLog(r, tsToDate(at(r))) === column);
          total = equipmentIds.length;
          missing = equipmentIds.filter((id) => !inSlot.some((r) => r.equipmentId === id));
          doneCount = total - missing.length;
          last = inSlot[0];
        } else {
          // Una registrazione per momento: la n-esima del giorno copre
          // l'n-esimo momento previsto.
          total = 1;
          doneCount = records.length > index ? 1 : 0;
          last = doneCount ? records[Math.min(index, records.length - 1)] : null;
        }
        bySection[moment || "giornata"].push({
          ...base, key: `${control.id}:${moment || "giornata"}`, moment, period: "giorno",
          // Temperature: apparecchi ancora senza lettura in questa fascia.
          ...(missing ? { missingEquipmentIds: missing } : {}),
          doneCount, total, status: doneCount >= total ? "fatto" : doneCount > 0 ? "parziale" : "da-fare",
          last: last ? { userName: last.userName, at: at(last) } : null,
        });
      });
    } else {
      const section = freq.type === "settimanale" ? "settimana" : "mese";
      const done = records.length > 0;
      bySection[section].push({
        ...base, key: `${control.id}:${section}`, moment: null, period: section, hint: hintFor(freq),
        doneCount: done ? 1 : 0, total: 1, status: done ? "fatto" : "da-fare",
        last: done ? { userName: records[0].userName, at: at(records[0]) } : null,
      });
    }
  }

  const sections = SECTIONS.map((s) => ({ ...s, items: bySection[s.id] })).filter((s) => s.items.length > 0);
  const today = sections.filter((s) => !["settimana", "mese"].includes(s.id)).flatMap((s) => s.items);
  return {
    sections,
    onDemand,
    progress: { done: today.filter((i) => i.status === "fatto").length, total: today.length },
  };
}

// Conformità degli ultimi N giorni: quota di registrazioni conformi su
// temperature e registri a modulo (le pulizie non hanno un esito).
export function complianceRate({ tempLogs = [], entries = [], days = 7, now = new Date() }) {
  const since = startOfDayLocal(now);
  since.setDate(since.getDate() - (days - 1));
  const inRange = (r) => tsToDate(at(r)) >= since;
  const t = tempLogs.filter(inRange);
  const e = entries.filter(inRange).filter((x) => x.registerType !== "produzione");
  const total = t.length + e.length;
  if (total === 0) return null;
  const bad = t.filter((x) => x.outOfRange).length + e.filter((x) => x.nonConforming).length;
  return { rate: Math.round(((total - bad) / total) * 100), total, bad };
}
