// Popola gli emulatori Firebase locali (Auth + Firestore, vedi
// docker-compose.emulator.yml) con un menù demo e gli account di test, così
// l'app e la suite Playwright funzionano da subito senza un vero progetto
// Firebase. Idempotente: rieseguibile senza duplicare nulla (stesse email
// fisse, stessi percorsi). I dati stanno in tests/helpers/seed.js.
//
// Uso: npm run seed:emulator (richiede gli emulatori già avviati, vedi
// npm run emulators:up).
import { SEED_ACCOUNTS, seedProject } from "../tests/helpers/seed.js";

try {
  const uids = await seedProject();
  console.log("[seed-emulator] Fatto:", uids);
  console.log("\nCredenziali di accesso (emulatore locale — vedi npm run dev:local):");
  for (const account of Object.values(SEED_ACCOUNTS)) {
    if (!account.role || account.role === "legacy-role") continue; // account solo per test automatici, non per l'uso interattivo
    console.log(`  ${account.role.padEnd(7)} → ${account.email} / ${account.password}`);
  }
  console.log("");
  process.exit(0);
} catch (err) {
  console.error("[seed-emulator] Fallito:", err);
  process.exit(1);
}
