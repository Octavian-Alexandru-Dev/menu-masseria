// Serve una versione costruita dell'app (vite preview), per machine.js > serve:
//   web.js <cartella> <host> <porta>      porta 0 = una libera qualsiasi
// È un processo a parte per non dipendere dalla versione di Vite con cui è
// partito il programma, e finisce da solo se quello si interrompe.
import process from "node:process";
import { preview } from "vite";

const [outDir, host, port] = process.argv.slice(2);
process.on("disconnect", () => process.exit(0));
const server = await preview({
  configFile: false, logLevel: "warn",
  build: { outDir },
  preview: { host, port: Number(port), strictPort: true, allowedHosts: [".local"] }, // anche http://nome-computer.local
});
process.send({ port: server.httpServer.address().port });
