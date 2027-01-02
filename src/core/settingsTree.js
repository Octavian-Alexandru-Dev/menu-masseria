// Struttura gerarchica delle Impostazioni (stile Impostazioni di macOS):
//   Livello 1: categorie (massimo 7, con colore e icona dedicati)
//   Livello 2: voci/sottocategorie (massimo 6 per categoria, ciascuna con parole chiave)
//   Livello 3: pannello dell'impostazione.
//
// Regole permanenti per il futuro (verificate da tests/settings-tree.spec.js):
//  - ogni nuova impostazione DEVE essere aggiunta qui dentro una categoria;
//  - massimo MAX_SETTINGS_CATEGORIES categorie di primo livello;
//  - massimo MAX_ITEMS_PER_CATEGORY voci per categoria (se si supera, si riorganizza);
//  - ogni voce ha descrizione breve e almeno MIN_KEYWORDS_PER_ITEM parole chiave per la ricerca;
//  - una sola casa per voce (mai duplicati: i temi trasversali si trovano con la ricerca).
// Puro: nessun import React, Firebase o DOM.
import { fold } from "./text.js";

export const MAX_SETTINGS_CATEGORIES = 7;
export const MAX_ITEMS_PER_CATEGORY = 6;
export const MIN_KEYWORDS_PER_ITEM = 2;

export const SETTINGS_CATEGORIES = [
  {
    id: "locale_menu",
    label: "Locale e Menù",
    description: "Identità, tema grafico, lingue e stampa del menù",
    accent: "#b5522c",
  },
  {
    id: "sala_servizio",
    label: "Sala e Servizio",
    description: "Ordini, coperto, piantina, ospiti e cucina",
    accent: "#2e7d4f",
  },
  {
    id: "stampe_cassa",
    label: "Stampe e Cassa",
    description: "Stampanti, scontrino, stampe programmate e PIN",
    accent: "#2f62a8",
  },
  {
    id: "automazioni_sito",
    label: "Automazioni e Sito",
    description: "Regole della cassa, assistente clienti, novità e social",
    accent: "#7a4fa3",
  },
  {
    id: "personale_accessi",
    label: "Personale e Accessi",
    description: "Presenze automatiche, video guida e informative",
    accent: "#c77700",
  },
  {
    id: "sistema_dati",
    label: "Sistema e Dati",
    description: "Backup, ripristino e novità delle versioni",
    accent: "#55606e",
  },
];

export const SETTINGS_ITEMS = [
  // 1. Locale e Menù
  {
    key: "identity",
    category: "locale_menu",
    label: "Locale e grafica",
    description: "Nome, località, frasi del menù, colori",
    keywords: ["nome", "tema", "colori", "grafica", "località", "logo", "tagline", "piè di pagina"],
  },
  {
    key: "translations",
    category: "locale_menu",
    label: "Traduzioni",
    description: "Inglese, spagnolo, tedesco, francese",
    keywords: ["lingue", "inglese", "spagnolo", "tedesco", "francese", "traduci"],
    perMenu: true,
  },
  {
    key: "print",
    category: "locale_menu",
    label: "Stampa del menù",
    description: "Modello grafico, fogli dal vivo e PDF",
    keywords: ["pdf", "stampa", "fogli", "a4", "a5", "colonne", "cornice", "template", "qr"],
    perMenu: true,
  },
  {
    key: "preview",
    category: "locale_menu",
    label: "Vedi il menù dei clienti",
    description: "Apre il menù pubblico com'è adesso",
    keywords: ["anteprima", "pubblico", "clienti", "sito"],
    action: true,
  },

  // 2. Sala e Servizio
  {
    key: "ordering",
    category: "sala_servizio",
    label: "Ordini e prenotazioni",
    description: "Sconti rapidi, orari prenotabili, tavoli automatici, voce",
    keywords: ["sconti", "orari", "prenotazioni", "voce", "comandi", "tavoli", "portate"],
  },
  {
    key: "coperto",
    category: "sala_servizio",
    label: "Coperto e ricerca",
    description: "Coperto a persona, ricerca dei piatti",
    keywords: ["coperto", "adulti", "bambini", "ricerca", "piatti"],
  },
  {
    key: "room",
    category: "sala_servizio",
    label: "Sala e tavoli",
    description: "La piantina: tavoli, posti, arredi",
    keywords: ["piantina", "mappa", "tavoli", "arredi", "panche", "sedie", "sala"],
  },
  {
    key: "seatKinds",
    category: "sala_servizio",
    label: "Tipi di ospite",
    description: "Bambino, seggiolone, vegetariano…: colore e disegno delle sedie",
    keywords: ["celiaci", "vegetariani", "seggioloni", "bambini", "allergie", "ospiti", "sedie"],
  },
  {
    key: "preparations",
    category: "sala_servizio",
    label: "Preparazioni",
    description: "Quante cose preparare a persona, nel prospetto per la cucina",
    keywords: ["cucina", "prospetto", "porzioni", "quantità", "preparare"],
  },

  // 3. Stampe e Cassa
  {
    key: "printers",
    category: "stampe_cassa",
    label: "Stampanti",
    description: "Quelle del locale e cosa esce da ognuna",
    keywords: ["stampante", "rete", "ip", "termica", "cucina", "cassa"],
  },
  {
    key: "receiptStyle",
    category: "stampe_cassa",
    label: "Scontrino del conto",
    description: "Grafica, incisioni, frasi a sorpresa e QR sul preconto",
    keywords: ["preconto", "scontrino", "incisione", "disegno", "qr", "frasi", "dedica", "xilografia"],
  },
  {
    key: "printSchedules",
    category: "stampe_cassa",
    label: "Stampe automatiche",
    description: "Cosa la cassa stampa da sola, in quali giorni e a che ora",
    keywords: ["automatiche", "orario", "calendario", "pulizie", "prenotazioni", "cose da fare"],
  },
  {
    key: "haccpPrint",
    category: "stampe_cassa",
    label: "Stampa stato HACCP",
    description: "Scontrino dei registri HACCP alla cassa: giorni e ora",
    keywords: ["haccp", "mucca", "registri", "temperature", "pulizie"],
  },
  {
    key: "tillLock",
    category: "stampe_cassa",
    label: "Blocco cassa",
    description: "PIN per sbloccare la cassa, dopo quanto si blocca",
    keywords: ["pin", "blocco", "sicurezza", "password", "timeout", "cassa"],
  },

  // 4. Automazioni e Sito
  {
    key: "automations",
    category: "automazioni_sito",
    label: "Automazioni",
    description: "Regole e azioni eseguite dalla cassa, con galleria pronta",
    keywords: ["automazioni", "regole", "condizioni", "galleria", "store", "avvisi", "note"],
  },
  {
    key: "customerAssistant",
    category: "automazioni_sito",
    label: "Assistente clienti",
    description: "Risponde a chi scrive o chiama: quando, dove, con quali regole",
    keywords: ["assistente", "whatsapp", "telefono", "bot", "ai", "richieste", "clienti"],
  },
  {
    key: "news",
    category: "automazioni_sito",
    label: "Novità sul sito",
    description: "Serate, offerte e avvisi in evidenza sulla pagina principale",
    keywords: ["serate", "offerte", "avvisi", "eventi", "landing", "sito"],
  },
  {
    key: "links",
    category: "automazioni_sito",
    label: "Link e social",
    description: "Recensioni, Instagram, Facebook, shop",
    keywords: ["recensioni", "google", "tripadvisor", "instagram", "facebook", "shop", "social"],
  },

  // 5. Personale e Accessi
  {
    key: "arrival",
    category: "personale_accessi",
    label: "Entrata automatica",
    description: "Chi arriva al locale risulta entrato da solo",
    keywords: ["wifi", "presenze", "entrata", "turni", "ore", "timbratura"],
  },
  {
    key: "training",
    category: "personale_accessi",
    label: "Formazione",
    description: "Chi ha visto i video della guida",
    keywords: ["video", "guida", "tutorial", "personale", "formazione"],
  },
  {
    key: "legal",
    category: "personale_accessi",
    label: "Condizioni e privacy",
    description: "I testi per il personale e chi li ha confermati",
    keywords: ["privacy", "termini", "condizioni", "informativa", "legale"],
  },

  // 6. Sistema e Dati
  {
    key: "backup",
    category: "sistema_dati",
    label: "Backup",
    description: "Scarica il menù o torna a una versione precedente",
    keywords: ["backup", "json", "ripristina", "scarica", "esporta", "salvataggio", "versioni", "storico", "indietro"],
  },
  {
    key: "changelog",
    category: "sistema_dati",
    label: "Novità e versioni",
    description: "Cosa è cambiato nell'app, versione per versione",
    keywords: ["versione", "aggiornamenti", "novità", "changelog", "app"],
  },
];

const ITEM_MAP = Object.fromEntries(SETTINGS_ITEMS.map((i) => [i.key, i]));
const CAT_MAP = Object.fromEntries(SETTINGS_CATEGORIES.map((c) => [c.id, c]));

export const settingMeta = (key) => ITEM_MAP[key] || null;
export const categoryById = (id) => CAT_MAP[id] || null;
export const categoryOfSetting = (key) => (ITEM_MAP[key] ? CAT_MAP[ITEM_MAP[key].category] || null : null);

/** Categorie non vuote con le sole voci presenti in `availableKeys` (o tutte se omesso). */
export function settingsByCategory(availableKeys = null) {
  const allowed = availableKeys ? new Set(availableKeys) : null;
  return SETTINGS_CATEGORIES.map((cat) => ({
    ...cat,
    items: SETTINGS_ITEMS.filter((it) => it.category === cat.id && (!allowed || allowed.has(it.key))),
  })).filter((cat) => cat.items.length > 0);
}

/**
 * Ricerca istantanea su nome, descrizione, parole chiave e categoria (insensibile
 * a maiuscole e accenti). Più parole: tutte devono corrispondere (AND).
 */
export function searchSettings(query, availableKeys = null) {
  const tokens = fold(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const allowed = availableKeys ? new Set(availableKeys) : null;
  return SETTINGS_ITEMS.filter((it) => {
    if (allowed && !allowed.has(it.key)) return false;
    const cat = CAT_MAP[it.category];
    const hay = fold([it.label, it.description, ...(it.keywords || []), cat?.label || ""].join(" "));
    return tokens.every((tk) => hay.includes(tk));
  }).map((it) => ({ ...it, categoryMeta: CAT_MAP[it.category] }));
}

/** Controllo automatico delle regole permanenti della gerarchia (usato dai test). */
export function settingsTreeProblems(categories = SETTINGS_CATEGORIES, items = SETTINGS_ITEMS) {
  const problems = [];
  if (categories.length === 0) problems.push("servono categorie di primo livello");
  if (categories.length > MAX_SETTINGS_CATEGORIES) {
    problems.push(`troppe categorie di primo livello (${categories.length}, massimo ${MAX_SETTINGS_CATEGORIES})`);
  }
  const catIds = new Set();
  for (const c of categories) {
    if (!c.id || !c.label || !c.description) problems.push(`categoria incompleta: ${c.id || "?"}`);
    if (catIds.has(c.id)) problems.push(`categoria duplicata: ${c.id}`);
    catIds.add(c.id);
  }
  const keys = new Set();
  const counts = Object.fromEntries(categories.map((c) => [c.id, 0]));
  for (const it of items) {
    if (!it.key || !it.label || !it.description) problems.push(`voce incompleta: ${it.key || "?"}`);
    if (keys.has(it.key)) problems.push(`voce duplicata: ${it.key}`);
    keys.add(it.key);
    if (!catIds.has(it.category)) {
      problems.push(`${it.key}: categoria sconosciuta (${it.category})`);
    } else {
      counts[it.category] += 1;
    }
    if (!Array.isArray(it.keywords) || it.keywords.length < MIN_KEYWORDS_PER_ITEM) {
      problems.push(`${it.key}: servono almeno ${MIN_KEYWORDS_PER_ITEM} parole chiave per la ricerca`);
    }
  }
  for (const c of categories) {
    if (counts[c.id] === 0) problems.push(`categoria vuota: ${c.id}`);
    if (counts[c.id] > MAX_ITEMS_PER_CATEGORY) {
      problems.push(`categoria ${c.id} ha troppe voci (${counts[c.id]}, massimo ${MAX_ITEMS_PER_CATEGORY})`);
    }
  }
  return problems;
}
