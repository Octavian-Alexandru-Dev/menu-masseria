// Il server lento a salvare: le scritture di Firestore restano ferme finché non
// si chiama la funzione restituita (l'app intanto le mostra già sullo schermo).
export async function holdWrites(page) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route(/Firestore\/Write\/channel/, async (route) => { await gate; await route.continue().catch(() => {}); });
  return release;
}
