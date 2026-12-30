// Le riprese originali e le voci dei video della guida: senza, un video si può
// solo rifare per intero. Stanno in un posto solo per tutti i worktree, dentro
// la cartella principale del progetto e fuori da git (docs/tutorial.md).
import { execFileSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const main = () => path.dirname(execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: import.meta.dirname, encoding: "utf8" }).trim());
export const ARCHIVE = process.env.MDP_FOOTAGE_DIR || path.join(main(), "demo", ".recordings", "archive");
export const VOICES = path.join(ARCHIVE, "voice");
