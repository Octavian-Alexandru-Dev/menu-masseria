// COPIA da HACCP-Control/src/core/checklists.js: non modificarla qui. Si cambia
// nell'HACCP e si ricopia (vedi src/haccp/README.md).
// Check-list a domande (scheda "Check-list inizio lavoro" del manuale del
// locale, modello SIGRA, § 8.6.1: anche attrezzature e congelatori): ogni giorno, prima di iniziare, il rilevatore
// risponde a una serie di domande; una risposta "anomala" richiede di
// scegliere le azioni correttive previste dalla scheda (in più, volendo,
// una nota). Logica pura: la usano registers.js (regola di conformità),
// RegisterView.jsx (percorso guidato), PrintReport.jsx (griglia della
// settimana) e il bot.
//
// `ok`: la risposta attesa. Alcune domande sono "positive" (I locali sono
// puliti? → sì), altre "negative" (Sono presenti rifiuti? → no): la scheda
// cartacea le mescola, qui lo dichiara ogni domanda.

export const CHECKLIST_INIZIO_LAVORO = {
  id: "inizio-lavoro",
  title: "Check-list inizio lavoro",
  questions: [
    { id: "locali", text: "I locali sono puliti?", short: "Locali puliti", ok: true,
      actions: ["Non iniziare la lavorazione", "Provvedere alla pulizia dei locali"] },
    { id: "rifiuti", text: "Sono presenti rifiuti o materiali estranei alla lavorazione?", short: "Rifiuti o materiali estranei", ok: false,
      actions: ["Allontanare i rifiuti o materiali estranei alla lavorazione", "Ripristinare le condizioni igieniche dei locali e delle superfici"] },
    { id: "attrezzature", text: "Le attrezzature sono pulite?", short: "Attrezzature pulite", ok: true,
      actions: ["Non utilizzarle per la lavorazione", "Provvedere alla pulizia delle attrezzature"] },
    { id: "utensili", text: "Gli utensili sono puliti e sanificati?", short: "Utensili puliti e sanificati", ok: true,
      actions: ["Non utilizzarli per la lavorazione", "Provvedere alla pulizia degli utensili"] },
    { id: "celle", text: "Le celle frigorifere/armadi sono pulite?", short: "Celle e armadi puliti", ok: true,
      actions: ["Spostare i prodotti", "Provvedere alla pulizia delle celle/armadi"] },
    { id: "piani", text: "I piani di lavoro e i banchi espositivi sono puliti e sanificati?", short: "Piani e banchi puliti", ok: true,
      actions: ["Non iniziare la lavorazione", "Provvedere alla pulizia dei piani di lavoro"] },
    { id: "vesti", text: "Sono state indossate vesti, sopravvesti e copricapo di colore chiaro e puliti?", short: "Vesti e copricapo", ok: true,
      actions: ["Non iniziare la lavorazione", "Provvedere alla sostituzione degli indumenti non puliti", "Indossare il copricapo"] },
    { id: "monili", text: "Le mani sono prive di anelli, braccialetti ecc.?", short: "Mani senza anelli e braccialetti", ok: true,
      actions: ["Non iniziare la lavorazione", "Togliersi anelli, braccialetti, ecc.", "Indossare guanti, ove previsto"] },
    { id: "lavaggio", text: "Le mani sono state lavate?", short: "Mani lavate", ok: true,
      actions: ["Non iniziare la lavorazione", "Lavare e asciugare le mani"] },
    { id: "ferite", text: "Le mani presentano escoriazioni, foruncoli, piaghe ecc.?", short: "Escoriazioni o ferite alle mani", ok: false,
      actions: ["Non iniziare la lavorazione", "Provvedere alla copertura delle parti mediante protezioni impermeabili quali guanti"] },
    { id: "temperature", text: "Le temperature di cella, armadi e banco per la conservazione del prodotto fresco sono idonee (0 / +4 °C)?", short: "Temperature 0 / +4 °C", ok: true,
      actions: ["Verificare il funzionamento del termostato o del termometro", "Verificare il funzionamento della cella"] },
    { id: "temperature-congelatori", text: "Le temperature delle apparecchiature per congelati e surgelati sono idonee (-18 °C)?", short: "Temperature congelatori -18 °C", ok: true,
      actions: ["Verificare il funzionamento del termostato o del termometro", "Spostare i prodotti in un altro congelatore", "Valutare l'idoneità dei prodotti"] },
  ],
};

export const CHECKLISTS = [CHECKLIST_INIZIO_LAVORO];

export function checklistById(id) {
  return CHECKLISTS.find((c) => c.id === id) || null;
}

// values: { answers: { [questionId]: true|false }, actions: { [questionId]: [indice…] }, notes: { [questionId]: "…" } }
export function isAnomaly(question, answer) {
  return typeof answer === "boolean" && answer !== question.ok;
}

export function checklistAnomalies(checklist, values) {
  return checklist.questions
    .filter((q) => isAnomaly(q, values?.answers?.[q.id]))
    .map((q) => ({
      question: q,
      actions: (values?.actions?.[q.id] || []).filter((i) => q.actions[i] !== undefined).map((i) => q.actions[i]),
      note: String(values?.notes?.[q.id] || "").trim(),
    }));
}

// Cosa manca per poter registrare: domande senza risposta, anomalie senza
// azione correttiva.
export function checklistMissing(checklist, values) {
  const unanswered = checklist.questions.filter((q) => typeof values?.answers?.[q.id] !== "boolean");
  const withoutAction = checklistAnomalies(checklist, values).filter((a) => a.actions.length === 0 && !a.note);
  return { unanswered, withoutAction };
}

// Motivi di non conformità (come `check` dei registri a modulo).
export function checklistReasons(checklist, values) {
  return checklistAnomalies(checklist, values).map((a) => `${a.question.short}: ${a.question.ok ? "no" : "sì"}`);
}

// Azione correttiva scritta nella voce, ricavata dalle scelte.
export function checklistCorrectiveNote(checklist, values) {
  return checklistAnomalies(checklist, values)
    .map((a) => `${a.question.short} → ${[...a.actions, a.note].filter(Boolean).join("; ")}`)
    .join(" · ");
}

export function emptyChecklistValues() {
  return { answers: {}, actions: {}, notes: {} };
}

// Lunedì (00:00 locale) della settimana di `date`.
export function weekStart(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
