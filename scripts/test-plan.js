// Dai file cambiati ai test da lanciare (tests/spec-map.js). Puro: i file li
// legge chi chiama (scripts/test-e2e-changed.js, tests/test-levels.spec.js).
import { ESSENTIAL, GROUPS, IGNORED, SHARED, SPECS_BY_FILE, matchPath } from "../tests/spec-map.js";

/** I test scritti in una spec: [{ title, line }]. */
export function testsIn(source) {
  return source.split("\n").flatMap((text, i) => {
    const m = /^\s*test\(\s*(["'`])((?:\\.|(?!\1).)*)\1/.exec(text);
    return m ? [{ title: m[2].replace(/\\(.)/g, "$1"), line: i + 1 }] : [];
  });
}

/** files → { specs: Set("nome" | "nome#gruppo"), reasons: [[file, perché]], unmapped: [] }. */
export function planFor(files, { importersOf = () => [], exists = () => true } = {}) {
  const specs = new Set(), reasons = [], unmapped = [];
  const add = (file, list, why) => { list.forEach((s) => specs.add(s)); reasons.push([file, why || list.join(", ")]); };
  for (const file of files) {
    const spec = file.match(/^tests\/([^/]+)\.spec\.js$/)?.[1];
    const shared = matchPath(file, Object.keys(SHARED)), mapped = matchPath(file, Object.keys(SPECS_BY_FILE));
    if (spec) add(file, exists(file) ? [spec] : [], exists(file) ? "" : "spec eliminata: nessun test");
    else if (shared) add(file, [...ESSENTIAL, ...SHARED[shared]], `condiviso da tutto → essenziali${SHARED[shared].length ? ` + ${SHARED[shared].join(", ")}` : ""}`);
    else if (mapped) add(file, SPECS_BY_FILE[mapped]);
    else if (file.startsWith("tests/") && file.endsWith(".js")) { const list = importersOf(file); add(file, list, list.length ? "" : "helper non usato da nessuna spec"); }
    else if (file.endsWith(".md") || matchPath(file, IGNORED)) reasons.push([file, "nessun test"]);
    else { unmapped.push(file); add(file, ESSENTIAL, "NON è in tests/spec-map.js → essenziali (aggiungilo alla mappa)"); }
  }
  return { specs, reasons, unmapped };
}

/** Le spec scelte → gli argomenti di Playwright: la spec intera, o le righe dei test del gruppo. `area`: sempre intera. */
export function playwrightArgs(specs, read, { area = false } = {}) {
  const wanted = new Map(); // spec → Set(gruppi) | null (intera)
  for (const s of specs) {
    const [name, group] = s.split("#");
    if (!group || area || wanted.get(name) === null) wanted.set(name, null);
    else wanted.set(name, (wanted.get(name) || new Set()).add(group));
  }
  return [...wanted].sort(([a], [b]) => a.localeCompare(b)).flatMap(([name, groups]) => {
    const file = `tests/${name}.spec.js`;
    if (!groups) return [file];
    const chosen = testsIn(read(file)).filter((t) => [...groups].some((g) => GROUPS[name][g].test(t.title)));
    return chosen.length ? chosen.map((t) => `${file}:${t.line}`) : [file]; // un gruppo vuoto non deve passare per «tutto verde»
  });
}
