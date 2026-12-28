// Quick notes: the notes waiters write most often, as buttons in the line
// editor (OrderUi.jsx > LineEditor, phone and till). They only write into the
// line's free-text note ("al sangue, senza glutine"), so kitchen ticket,
// receipt and history need to know nothing about them.
//
// The restaurant writes them in Gestione menù (TillMenu.jsx), as plain text
// on the menu itself, so they travel with its JSON backup too:
//   category.quickNotes — for all its dishes
//   item.quickNotes     — only for that dish, shown first
// Separated by commas; "/" between alternatives, of which one at a time
// holds: "Al sangue / Media cottura / Ben cotta, Senza glutine".
// Pure functions.
const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const split = (text, separator) => String(text || "").split(separator).map((p) => p.trim()).filter(Boolean);

/** Text as written in Gestione menù → [{ label, alternatives }] (alternatives: the whole group, itself included). */
export function parseQuickNotes(text) {
  const seen = new Set();
  return split(text, /[,\n]/).flatMap((entry) => {
    const alternatives = split(entry, "/");
    return alternatives.map((label) => ({ label, alternatives }));
  }).filter(({ label }) => !seen.has(fold(label)) && seen.add(fold(label)));
}

/** The quick notes for a line of the order: the dish's own, then its category's. */
export function quickNotesFor(line, menu) {
  if (!line.menuItemId) return [];
  for (const category of menu?.categories || []) {
    const item = category.items.find((i) => i.id === line.menuItemId);
    if (item) return parseQuickNotes([item.quickNotes, category.quickNotes].filter(Boolean).join(","));
  }
  return [];
}

export const hasQuickNote = (notes, { label }) => split(notes, ",").some((p) => fold(p) === fold(label));

/** Adds the note, or takes it away if it's there; what was typed by hand stays. */
export function toggleQuickNote(notes, note) {
  const replaced = note.alternatives.map(fold);
  const kept = split(notes, ",").filter((p) => !replaced.includes(fold(p)));
  return (hasQuickNote(notes, note) ? kept : [...kept, note.label.toLowerCase()]).join(", ");
}
