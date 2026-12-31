import { readdirSync, readFileSync } from "node:fs";
import { test, expect } from "./helpers/test.js";

// I confini tra i moduli (CLAUDE.md, «Architettura»; docs/ecosistema.md): regole
// pure, dati e schermate non si mescolano, e i file non tornano a crescere.
const ROOT = new URL("../", import.meta.url);
const files = (folder) => readdirSync(new URL(folder, ROOT), { recursive: true })
  .filter((f) => /\.jsx?$/.test(f)).map((f) => `${folder}${f}`);
const imports = (file) => [...readFileSync(new URL(file, ROOT), "utf8").matchAll(/(?:from\s*|import\s*\(?\s*)["']([^"']+)["']/g)].map((m) => m[1]);
const breaking = (list, forbidden) => list.flatMap((f) => imports(f).filter((i) => forbidden.test(i)).map((i) => `${f} → ${i}`));

test("le regole (src/core) non conoscono Firebase, React né il resto dell'app", () => {
  expect(breaking(files("src/core/"), /^firebase|^react|^\.\.\/(?!\.\.\/site\.config)/)).toEqual([]);
});

test("le schermate non parlano con il database: passano dai moduli dei dati", () => {
  // main.jsx è l'avvio: sceglie tra emulatore e sito vero.
  const screens = files("src/").filter((f) => f.endsWith(".jsx") && f !== "src/main.jsx");
  expect(breaking(screens, /^firebase\/|firebase-(db|auth)/)).toEqual([]);
});

test("la base comune (src/common) sta in piedi da sola: si copia nelle altre app", () => {
  expect(breaking(files("src/common/"), /^\.\.\/|^firebase/)).toEqual([]);
});

// Chi è già oltre può solo dimagrire: quando scende, si abbassa il numero qui.
// Le copie (src/haccp) si dividono dove nascono.
const LIMIT = 450;
const ALLOWED = {
  "src/ClientView.jsx": 588,
  "src/FloorMap.jsx": 581,
  "src/FloorScreen.jsx": 594,
  "src/OrderUi.jsx": 520,
  "src/TillMenu.jsx": 718,
  "src/TillReservations.jsx": 542,
  "src/TillSala.jsx": 725,
  "src/TillUi.jsx": 465,
  "src/core/floorPlan.js": 685,
  "src/core/seating.js": 459,
  "src/escpos.js": 526,
  "src/shared.jsx": 537,
  "src/waiter/OrderDetail.jsx": 532,
};

test("nessun file cresce oltre misura", () => {
  const long = files("src/").filter((f) => !f.startsWith("src/haccp/")).map((f) => [f, readFileSync(new URL(f, ROOT), "utf8").split("\n").length]).filter(([f, n]) => n > (ALLOWED[f] || LIMIT));
  expect(long, "si divide per responsabilità, non si alza il limite").toEqual([]);
});
