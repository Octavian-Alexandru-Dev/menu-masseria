import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test, expect } from "./helpers/test.js";
import { ESSENTIAL, GROUPS, IGNORED, SHARED, SPECS_BY_FILE, matchPath } from "./spec-map.js";
import { planFor, playwrightArgs, testsIn } from "../scripts/test-plan.js";

// I livelli dei test (docs/testing.md): la mappa non deve lasciare buchi, o un
// errore passerebbe lo sviluppo senza che nessuno l'abbia provato.
const read = (file) => readFileSync(file, "utf8");

test("ogni spec e ogni gruppo nominati nella mappa esistono", () => {
  const named = new Set([...ESSENTIAL, ...Object.values(SHARED).flat(), ...Object.values(SPECS_BY_FILE).flat()]);
  const wrong = [...named].filter((s) => { const [name, group] = s.split("#"); return !existsSync(`tests/${name}.spec.js`) || (group && !GROUPS[name]?.[group]); });
  expect(wrong).toEqual([]);
});

test("nelle spec divise in gruppi ogni test sta almeno in un gruppo, e nessun gruppo è vuoto", () => {
  for (const [name, groups] of Object.entries(GROUPS)) {
    const titles = testsIn(read(`tests/${name}.spec.js`)).map((t) => t.title);
    for (const [group, re] of Object.entries(groups)) expect(titles.filter((t) => re.test(t)).length, `${name}#${group}`).toBeGreaterThan(0);
    if (Object.keys(groups).length > 1) expect(titles.filter((t) => !Object.values(groups).some((re) => re.test(t))), name).toEqual([]);
  }
});

test("ogni file dell'app è nella mappa", () => {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "src", "bot"], { encoding: "utf8" }).trim().split("\n");
  expect(files.filter((f) => !f.endsWith(".md") && existsSync(f) && !matchPath(f, [...Object.keys(SHARED), ...Object.keys(SPECS_BY_FILE), ...IGNORED]))).toEqual([]);
});

test("il perimetro lancia solo il gruppo toccato, l'area tutta la spec; un file condiviso gli essenziali", () => {
  const source = 'test("stampa la comanda", () => {});\n  test("prenotazione nuova", () => {});\ntest("piantina: l\'albero", () => {});';
  expect(testsIn(source).map((t) => t.line)).toEqual([1, 2, 3]);
  expect(playwrightArgs(["till-sala#stampe"], () => source)).toEqual(["tests/till-sala.spec.js:1"]);
  expect(playwrightArgs(["till-sala#stampe", "till-sala#prenotazioni"], () => source)).toEqual(["tests/till-sala.spec.js:1", "tests/till-sala.spec.js:2"]);
  expect(playwrightArgs(["till-sala#stampe", "till-sala"], () => source)).toEqual(["tests/till-sala.spec.js"]);
  expect(playwrightArgs(["till-sala#stampe"], () => source, { area: true })).toEqual(["tests/till-sala.spec.js"]);
  expect(playwrightArgs(["till-sala#statistiche"], () => source)).toEqual(["tests/till-sala.spec.js"]);
  expect([...planFor(["src/shared.jsx"]).specs]).toEqual(expect.arrayContaining(ESSENTIAL));
  expect(planFor(["src/file-nuovo.js"])).toMatchObject({ unmapped: ["src/file-nuovo.js"] });
  expect([...planFor(["docs/testing.md"]).specs]).toEqual([]);
});
