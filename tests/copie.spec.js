import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test, expect } from "./helpers/test.js";

// Il codice che viene dalle altre app (src/haccp, copie.lock.json) si cambia
// dove è nato e si ricopia con masseria/coordinamento/copie.mjs, mai qui.
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("le copie sono come le ha lasciate lo strumento delle copie", () => {
  const lock = JSON.parse(read("copie.lock.json"));
  const changed = Object.keys(lock).filter((file) => createHash("sha256").update(read(file)).digest("hex") !== lock[file]);
  expect(changed, "si modificano nel progetto che le possiede, poi: node copie.mjs aggiorna").toEqual([]);
});
