// COPIA di haccp/src/core/registers.js: non si modifica qui (masseria/coordinamento/copie.mjs).
// Catalogo dichiarativo dei registri HACCP "a modulo" (cotture,
// abbattimento, decongelamento, olio di frittura, accettazione merce,
// manutenzioni, infestanti, non conformità, formazione, rifiuti).
//
// Ogni registro è descritto solo da dati: campi del modulo, piano
// commerciale a cui appartiene (base/pro, vedi settings.js) e una regola di
// conformità. Da questa sola definizione derivano il modulo di
// compilazione, lo storico del giorno e la tabella del report PDF
// (RegisterView.jsx, PrintReport.jsx): aggiungere un registro nuovo vuol
// dire aggiungere un oggetto qui, non una schermata nuova.
//
// Stessa filosofia del registro temperature: un valore non conforme non
// viene MAI rifiutato. `check(values)` restituisce i motivi di non
// conformità; se ce n'è almeno uno il modulo chiede un'azione correttiva
// prima di salvare (blocco soft) e la voce resta marcata `nonConforming`.
//
// I limiti predefiniti seguono le buone prassi più diffuse nei manuali di
// autocontrollo (Reg. CE 852/2004 e linee guida di settore): cottura a
// cuore ≥ 75 °C, abbattimento positivo a ≤ +3 °C entro 90', negativo a
// ≤ -18 °C entro 240', composti polari dell'olio ≤ 25%. Sono valori di
// riferimento modificabili qui, non verità normative assolute: il manuale
// HACCP del locale resta la fonte da rispettare.

import { CHECKLIST_INIZIO_LAVORO, checklistReasons, checklistAnomalies } from "./checklists.js";

// Limiti predefiniti, sostituibili da quelli del manuale del locale
// (piano HACCP importato, `limits` — vedi plan.js e
// docs/piano-haccp.schema.json). Ogni regola `check(values, limits)` li
// riceve già fusi con quelli del piano.
export const DEFAULT_LIMITS = {
  cookingCoreMin: 75,
  chillPositiveEndMax: 3,
  chillPositiveMinutesMax: 90,
  chillNegativeEndMax: -18,
  chillNegativeMinutesMax: 240,
  thawFridgeMax: 4,
  fryingPolarMax: 25,
  expiryWarningDays: 3,
};

export function mergeLimits(planLimits) {
  return { ...DEFAULT_LIMITS, ...(planLimits || {}) };
}

const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

export const PLANS = {
  base: { id: "base", label: "Base" },
  pro: { id: "pro", label: "Pro" },
};

export const REGISTER_GROUPS = [
  { id: "quotidiani", label: "Controlli quotidiani" },
  { id: "merci", label: "Merci e tracciabilità" },
  { id: "gestione", label: "Gestione e prevenzione" },
];

// Temperature di trasporto all'arrivo (tabella del manuale, § 3.2.3):
// `law` è la temperatura di legge, `max` la deroga ammessa alla consegna.
// Oltre `max` la merce va respinta. Categoria facoltativa: senza, l'app
// non giudica la temperatura (prodotti a temperatura ambiente).
export const TRANSPORT_LIMITS = [
  { id: "latte", label: "Latte pastorizzato, panna, ricotta", law: "0/+4 °C", max: 9 },
  { id: "latticini", label: "Formaggi freschi, yogurt, latti fermentati", law: "0/+4 °C", max: 14 },
  { id: "burro", label: "Burro", law: "+1/+6 °C", max: 14 },
  { id: "carni", label: "Carni", law: "-1/+7 °C", max: 10 },
  { id: "pollame", label: "Pollame e conigli", law: "+1/+4 °C", max: 8 },
  { id: "selvaggina", label: "Selvaggina e frattaglie", law: "+1/+3 °C", max: 8 },
  { id: "congelati", label: "Congelati (carni, pollame, gelati alla frutta)", law: "-10 °C", max: -7 },
  { id: "gelati", label: "Altri gelati", law: "-15 °C", max: -12 },
  { id: "surgelati", label: "Surgelati e prodotti della pesca congelati", law: "-18 °C", max: -15 },
];

// Verifiche SÌ/NO (campo `yesno`, valori "si" / "no"): non conforme se la
// risposta data è diversa da quella attesa (`ok`). Una risposta mancante
// non è un "no": la blocca `missingRequired`. Le voci registrate prima di
// questi campi non li hanno e restano conformi.
export const YES = "si";
export const NO = "no";
function yesNoReasons(keys, v) {
  return keys.filter(({ key, ok }) => v[key] && v[key] !== ok).map(({ key, label }) => `${label}: ${v[key] === NO ? "no" : "sì"}`);
}
export const PEST_CHECKS = [
  { key: "baitPresent", label: "Esca presente", ok: YES },
  { key: "baitIntact", label: "Esca integra", ok: YES },
  { key: "stationOk", label: "Postazione in ordine", ok: YES },
];

export const REGISTERS = [
  // Check-list a domande (kind "checklist"): niente campi liberi, un
  // percorso guidato domanda per domanda (RegisterView.jsx > ChecklistWizard)
  // e nel PDF la griglia della settimana come sulla scheda cartacea.
  {
    id: CHECKLIST_INIZIO_LAVORO.id,
    label: CHECKLIST_INIZIO_LAVORO.title,
    icon: "ListChecks",
    group: "quotidiani",
    plan: "base",
    kind: "checklist",
    checklist: CHECKLIST_INIZIO_LAVORO,
    description: "Ogni giorno prima di iniziare: locali, utensili, celle, igiene personale, temperature.",
    fields: [],
    check: (v) => checklistReasons(CHECKLIST_INIZIO_LAVORO, v),
    summary: (v) => {
      const n = checklistAnomalies(CHECKLIST_INIZIO_LAVORO, v).length;
      return n ? `${n} ${n === 1 ? "anomalia" : "anomalie"}` : "Tutto regolare";
    },
  },
  {
    id: "cotture",
    label: "Cotture",
    icon: "Flame",
    group: "quotidiani",
    plan: "base",
    description: "Temperatura al cuore dei prodotti cotti.",
    fields: [
      { key: "product", label: "Prodotto", type: "text", required: true, placeholder: "Arrosto di maiale" },
      { key: "lot", label: "Lotto", type: "lot", placeholder: "Opzionale" },
      { key: "coreTemp", label: "Temperatura al cuore (°C)", type: "number", required: true, placeholder: "75" },
      { key: "minutes", label: "Durata cottura (min)", type: "number", placeholder: "45" },
    ],
    check: (v, L = DEFAULT_LIMITS) => {
      const t = num(v.coreTemp);
      return t !== null && t < L.cookingCoreMin ? [`Temperatura al cuore sotto i ${L.cookingCoreMin} °C`] : [];
    },
    summary: (v) => `${v.product} · ${v.coreTemp} °C al cuore`,
  },
  {
    id: "abbattimento",
    label: "Abbattimento",
    icon: "Snowflake",
    group: "quotidiani",
    plan: "base",
    description: "Raffreddamento rapido in abbattitore, positivo o negativo.",
    fields: [
      { key: "product", label: "Prodotto", type: "text", required: true, placeholder: "Ragù" },
      { key: "lot", label: "Lotto", type: "lot", placeholder: "Opzionale" },
      { key: "mode", label: "Ciclo", type: "select", required: true, options: [
        { id: "positivo", label: "Positivo (+3 °C)" },
        { id: "negativo", label: "Negativo (-18 °C)" },
      ] },
      { key: "startTemp", label: "Temperatura iniziale (°C)", type: "number", required: true, placeholder: "70" },
      { key: "endTemp", label: "Temperatura finale (°C)", type: "number", required: true, placeholder: "3" },
      { key: "minutes", label: "Durata (min)", type: "number", required: true, placeholder: "90" },
    ],
    check: (v, L = DEFAULT_LIMITS) => {
      const end = num(v.endTemp);
      const min = num(v.minutes);
      const reasons = [];
      if (v.mode === "negativo") {
        if (end !== null && end > L.chillNegativeEndMax) reasons.push(`Temperatura finale sopra i ${L.chillNegativeEndMax} °C`);
        if (min !== null && min > L.chillNegativeMinutesMax) reasons.push(`Ciclo negativo oltre ${L.chillNegativeMinutesMax} minuti`);
      } else {
        if (end !== null && end > L.chillPositiveEndMax) reasons.push(`Temperatura finale sopra i +${L.chillPositiveEndMax} °C`);
        if (min !== null && min > L.chillPositiveMinutesMax) reasons.push(`Ciclo positivo oltre ${L.chillPositiveMinutesMax} minuti`);
      }
      return reasons;
    },
    summary: (v) => `${v.product} · ${v.startTemp} → ${v.endTemp} °C in ${v.minutes}'`,
  },
  {
    id: "decongelamento",
    label: "Decongelamento",
    icon: "Droplets",
    group: "quotidiani",
    plan: "base",
    description: "Metodo, inizio e fine dello scongelamento.",
    fields: [
      { key: "product", label: "Prodotto", type: "text", required: true, placeholder: "Filetti di orata" },
      { key: "lot", label: "Lotto", type: "lot", placeholder: "Opzionale" },
      { key: "method", label: "Metodo", type: "select", required: true, options: [
        { id: "frigo", label: "In frigorifero (0/+4 °C)" },
        { id: "acqua", label: "Acqua corrente fredda" },
        { id: "microonde", label: "Microonde" },
        { id: "cottura", label: "Cottura diretta" },
        { id: "ambiente", label: "Temperatura ambiente" },
      ] },
      { key: "useBy", label: "Da consumare entro", type: "date" },
      { key: "temp", label: "Temperatura a fine decongelamento (°C)", type: "number", placeholder: "4" },
    ],
    check: (v, L = DEFAULT_LIMITS) => {
      const reasons = [];
      if (v.method === "ambiente") reasons.push("Decongelamento a temperatura ambiente");
      const t = num(v.temp);
      if (v.method === "frigo" && t !== null && t > L.thawFridgeMax) reasons.push(`Temperatura sopra i +${L.thawFridgeMax} °C`);
      return reasons;
    },
    summary: (v) => `${v.product} · ${v.method}`,
  },
  {
    id: "olio",
    label: "Olio di frittura",
    icon: "Beaker",
    group: "quotidiani",
    plan: "base",
    description: "Controllo dei composti polari e sostituzione dell'olio.",
    fields: [
      { key: "fryer", label: "Friggitrice", type: "text", required: true, placeholder: "Friggitrice 1" },
      { key: "polar", label: "Composti polari (%)", type: "number", placeholder: "18" },
      { key: "action", label: "Intervento", type: "select", required: true, options: [
        { id: "controllo", label: "Solo controllo" },
        { id: "rabbocco", label: "Rabbocco" },
        { id: "filtrazione", label: "Filtrazione" },
        { id: "sostituzione", label: "Sostituzione completa" },
      ] },
    ],
    check: (v, L = DEFAULT_LIMITS) => {
      const p = num(v.polar);
      return p !== null && p > L.fryingPolarMax && v.action !== "sostituzione" ? [`Composti polari oltre il ${L.fryingPolarMax}% senza sostituzione`] : [];
    },
    summary: (v) => `${v.fryer} · ${v.polar ? `${v.polar}% polari · ` : ""}${v.action}`,
  },
  {
    id: "accettazione",
    label: "Accettazione merce",
    icon: "PackageCheck",
    group: "merci",
    plan: "pro",
    description: "Controllo delle forniture in arrivo. Ogni merce accettata diventa un lotto in magazzino.",
    createsLot: true,
    readsLabel: { lot: "lot", expiry: "expiry" }, // «Leggi l'etichetta» (LabelReader.jsx): cosa va in quale campo
    fields: [
      { key: "supplierId", label: "Fornitore", type: "supplier", required: true },
      { key: "product", label: "Prodotto", type: "product", required: true, placeholder: "Mozzarella fior di latte" },
      { key: "lot", label: "Lotto del fornitore", type: "text", required: true, placeholder: "L2411-07" },
      { key: "expiry", label: "Scadenza", type: "date", required: true },
      { key: "quantity", label: "Quantità", type: "text", placeholder: "10 kg" },
      { key: "unitCost", label: "Prezzo per unità (€)", type: "number", placeholder: "Facoltativo" },
      { key: "category", label: "Categoria per il limite di trasporto (— = temperatura ambiente)", type: "select", options: [
        ...TRANSPORT_LIMITS.map((t) => ({ id: t.id, label: `${t.label} · ${t.law}, max ${t.max} °C` })),
      ] },
      { key: "temp", label: "Temperatura all'arrivo (°C)", type: "number", placeholder: "4" },
      // SÌ/NO espliciti, senza risposta già data: chi riceve la merce deve
      // guardare imballo ed etichetta (una spunta già messa si conferma
      // senza guardare). Le voci vecchie hanno true/false e restano valide.
      { key: "packagingOk", label: "Imballo integro", type: "yesno", required: true, ok: YES },
      { key: "labelOk", label: "Etichettatura conforme", type: "yesno", required: true, ok: YES },
      { key: "outcome", label: "Esito", type: "select", required: true, defaultValue: "accettato", options: [
        { id: "accettato", label: "Accettato" },
        { id: "riserva", label: "Accettato con riserva" },
        { id: "respinto", label: "Respinto" },
      ] },
    ],
    check: (v) => {
      const reasons = [];
      const limit = TRANSPORT_LIMITS.find((t) => t.id === v.category);
      const t = num(v.temp);
      if (limit && t !== null && t > limit.max) reasons.push(`Temperatura all'arrivo ${t} °C oltre il limite di ${limit.max} °C (${limit.label.toLowerCase()})`);
      if (v.packagingOk === false || v.packagingOk === NO) reasons.push("Imballo non integro");
      if (v.labelOk === false || v.labelOk === NO) reasons.push("Etichettatura non conforme");
      if (v.outcome === "respinto") reasons.push("Merce respinta");
      if (v.outcome === "riserva") reasons.push("Merce accettata con riserva");
      return reasons;
    },
    summary: (v) => `${v.product} · lotto ${v.lot} · ${v.outcome}`,
  },
  {
    id: "manutenzione",
    label: "Manutenzione attrezzature",
    icon: "Wrench",
    group: "gestione",
    plan: "pro",
    description: "Interventi ordinari, straordinari e tarature.",
    fields: [
      { key: "equipment", label: "Attrezzatura", type: "text", required: true, placeholder: "Abbattitore" },
      { key: "kind", label: "Tipo di intervento", type: "select", required: true, options: [
        { id: "ordinaria", label: "Ordinaria" },
        { id: "straordinaria", label: "Straordinaria (guasto)" },
        { id: "taratura", label: "Taratura strumenti" },
      ] },
      { key: "description", label: "Descrizione", type: "textarea", required: true, placeholder: "Sostituzione guarnizione porta" },
      { key: "technician", label: "Tecnico / ditta", type: "text", placeholder: "Frigotecnica Srl" },
      { key: "nextDue", label: "Prossimo intervento", type: "date" },
    ],
    check: () => [],
    summary: (v) => `${v.equipment} · ${v.kind}`,
  },
  {
    id: "infestanti",
    label: "Controllo infestanti",
    icon: "Bug",
    group: "gestione",
    plan: "pro",
    description: "Ispezione delle postazioni con esche e trappole (pest control).",
    // Giro delle postazioni (RegisterView.jsx > PestRound): con le
    // postazioni in anagrafica (settings/pest) si compilano tutte in una
    // pagina, una voce per postazione. Le tre verifiche sono SÌ/NO espliciti
    // (mai una spunta che, vuota, non dice se è "no" o "non guardato").
    rounds: "pest",
    fields: [
      { key: "point", label: "Postazione", type: "text", required: true, placeholder: "Esca 3 · Magazzino" },
      { key: "baitPresent", label: "Esca presente", type: "yesno", required: true, ok: "si" },
      { key: "baitIntact", label: "Esca integra", type: "yesno", required: true, ok: "si" },
      { key: "stationOk", label: "Postazione in ordine", type: "yesno", required: true, ok: "si" },
      { key: "outcome", label: "Infestanti", type: "select", required: true, defaultValue: "assente", options: [
        { id: "assente", label: "Nessuna presenza" },
        { id: "tracce", label: "Tracce" },
        { id: "presenza", label: "Presenza di infestanti" },
      ] },
      { key: "company", label: "Ditta incaricata", type: "text", placeholder: "Opzionale" },
    ],
    check: (v) => [
      ...yesNoReasons(PEST_CHECKS, v),
      ...(v.outcome && v.outcome !== "assente" ? ["Rilevata attività di infestanti"] : []),
    ],
    summary: (v) => `${v.point} · ${v.outcome}`,
  },
  {
    id: "nonconformita",
    label: "Non conformità",
    icon: "OctagonAlert",
    group: "gestione",
    plan: "pro",
    description: "Anomalie, cause e azioni correttive adottate.",
    statusField: "status",
    fields: [
      { key: "area", label: "Area / processo", type: "text", required: true, placeholder: "Cella frigorifera" },
      { key: "description", label: "Descrizione dell'anomalia", type: "textarea", required: true },
      { key: "cause", label: "Causa", type: "textarea" },
      { key: "action", label: "Azione correttiva", type: "textarea", required: true },
      { key: "status", label: "Stato", type: "select", required: true, defaultValue: "aperta", options: [
        { id: "aperta", label: "Aperta" },
        { id: "chiusa", label: "Chiusa" },
      ] },
    ],
    check: () => [],
    summary: (v) => `${v.area} · ${v.status}`,
  },
  {
    id: "formazione",
    label: "Formazione del personale",
    icon: "GraduationCap",
    group: "gestione",
    plan: "pro",
    description: "Corsi HACCP e attestati, con scadenza dell'aggiornamento.",
    fields: [
      { key: "person", label: "Dipendente", type: "text", required: true, placeholder: "Mario Rossi" },
      { key: "course", label: "Corso", type: "text", required: true, placeholder: "HACCP addetti alimentaristi" },
      { key: "provider", label: "Ente formatore", type: "text" },
      { key: "date", label: "Data del corso", type: "date", required: true },
      { key: "hours", label: "Ore", type: "number" },
      { key: "expiry", label: "Scadenza attestato", type: "date" },
    ],
    check: () => [],
    summary: (v) => `${v.person} · ${v.course}`,
  },
  {
    id: "rifiuti",
    label: "Rifiuti e scarti",
    icon: "Recycle",
    group: "gestione",
    plan: "pro",
    description: "Smaltimento di scarti, sottoprodotti e olio esausto.",
    fields: [
      { key: "kind", label: "Tipologia", type: "select", required: true, options: [
        { id: "organico", label: "Organico / scarti alimentari" },
        { id: "olio", label: "Olio esausto" },
        { id: "sottoprodotti", label: "Sottoprodotti di origine animale" },
        { id: "imballaggi", label: "Imballaggi" },
        { id: "altro", label: "Altro" },
      ] },
      { key: "quantity", label: "Quantità (kg / l)", type: "number", required: true },
      { key: "company", label: "Ditta di ritiro", type: "text" },
      { key: "form", label: "N. formulario", type: "text" },
    ],
    check: () => [],
    summary: (v) => `${v.kind} · ${v.quantity}`,
  },
];

// Registri personalizzati dal manuale (piano HACCP, `customRegisters`):
// stessa forma dei registri qui sopra, con una regola di conformità
// generica ricavata dai campi — number fuori da min/max, checkbox diversa
// da mustBe, opzione di select marcata nonConforming.
export function customRegisterFromPlan(def) {
  const fields = def.fields.map((f) => ({
    ...f,
    options: f.type === "select" ? (f.options || []) : undefined,
  }));
  return {
    id: def.id,
    label: def.label,
    icon: "ClipboardList",
    group: def.group || "gestione",
    plan: "manuale",
    custom: true,
    description: def.description || "Registro previsto dal manuale HACCP del locale.",
    fields,
    check: (v) => {
      const reasons = [];
      for (const f of fields) {
        const value = v[f.key];
        if (f.type === "number") {
          const n = num(value);
          if (n === null) continue;
          if (typeof f.min === "number" && n < f.min) reasons.push(`${f.label}: sotto ${f.min}`);
          if (typeof f.max === "number" && n > f.max) reasons.push(`${f.label}: sopra ${f.max}`);
        } else if (f.type === "checkbox" && typeof f.mustBe === "boolean" && !!value !== f.mustBe) {
          reasons.push(`${f.label}: ${f.mustBe ? "no" : "sì"}`);
        } else if (f.type === "select") {
          const opt = f.options.find((o) => o.id === value);
          if (opt?.nonConforming) reasons.push(`${f.label}: ${opt.label}`);
        }
      }
      return reasons;
    },
    summary: (v) => fields.slice(0, 2).map((f) => v[f.key]).filter(Boolean).join(" · "),
  };
}

// Tutti i registri disponibili: quelli dell'app + quelli del manuale.
export function allRegisters(customDefs = []) {
  return [...REGISTERS, ...customDefs.map(customRegisterFromPlan)];
}

export function registerById(id, customDefs = []) {
  return allRegisters(customDefs).find((r) => r.id === id) || null;
}

// Valori iniziali di un modulo vuoto: defaultValue se dichiarato, false
// per le spunte, la prima opzione per le select obbligatorie.
export function initialValues(register) {
  const values = {};
  for (const f of register.fields) {
    if (f.defaultValue !== undefined) values[f.key] = f.defaultValue;
    else if (f.type === "checkbox") values[f.key] = false;
    else if (f.type === "select" && f.required) values[f.key] = f.options[0].id;
    else values[f.key] = "";
  }
  return values;
}

export function missingRequired(register, values) {
  return register.fields
    .filter((f) => f.required && f.type !== "checkbox")
    .filter((f) => String(values[f.key] ?? "").trim() === "")
    .map((f) => f.label);
}

// Campi numerici compilati con qualcosa che non è un numero ("settantacinque",
// "boh"): la regola di conformità li ignorerebbe e la voce risulterebbe
// conforme. Li rifiutano sia il modulo (RegisterView.jsx) sia l'assistente.
export function invalidNumbers(register, values) {
  return register.fields
    .filter((f) => f.type === "number")
    .filter((f) => String(values[f.key] ?? "").trim() !== "" && num(values[f.key]) === null)
    .map((f) => f.label);
}

// Segnaposto di un campo: un esempio si legge "es. …", così non sembra un
// valore già scritto. "Opzionale" / "Facoltativo" restano come sono.
const NOT_AN_EXAMPLE = /^(opzionale|facoltativo|es\.|ad es)/i;
export function placeholderHint(field) {
  const p = field?.placeholder;
  if (!p) return undefined;
  return NOT_AN_EXAMPLE.test(String(p).trim()) ? p : `es. ${p}`;
}

// Testo leggibile di un valore, per storico e PDF.
export function displayValue(field, value, { suppliers = [] } = {}) {
  if (value === undefined || value === null || value === "") return "—";
  if (field.type === "checkbox") return value ? "Sì" : "No";
  // true/false: voci registrate quando il campo era ancora una spunta.
  if (field.type === "yesno") return value === YES || value === true ? "Sì" : value === NO || value === false ? "No" : String(value);
  if (field.type === "select") return field.options.find((o) => o.id === value)?.label || value;
  if (field.type === "supplier") return suppliers.find((s) => s.id === value)?.name || "—";
  if (field.type === "date") {
    const [y, m, d] = String(value).split("-");
    return d ? `${d}/${m}/${y}` : value;
  }
  return String(value);
}
