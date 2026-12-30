// Un colpetto del telefono quando qualcosa è fatto: si sente senza guardare.
// Dove non c'è la vibrazione (iPhone, computer, cassa) non succede niente.
const PATTERNS = { tick: 12, confirm: 30, sent: [30, 60, 30] };

export function vibrate(kind) {
  try { globalThis.navigator?.vibrate?.(PATTERNS[kind]); } catch { /* i telefoni che non vibrano */ }
}
