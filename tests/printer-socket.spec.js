import { test, expect } from "@playwright/test";
import net from "node:net";
import { createRequire } from "node:module";

// La parte del programma della cassa che parla con la stampante
// (desktop-client/src/printer.js), provata con una stampante finta e senza
// Electron: un foglio non deve mai uscire due volte.
const { printRaw } = createRequire(import.meta.url)("../desktop-client/src/printer.js");

const TICKET = Buffer.concat([Buffer.from("COMANDA"), Buffer.alloc(8 * 1024 * 1024, 0x20)]); // non sta tutto nel primo invio

// Conta i fogli cominciati; onTicket decide cosa fa la stampante appena ne riceve uno.
async function fakePrinter(onTicket = () => {}) {
  const state = { tickets: 0 };
  const server = net.createServer((socket) => {
    let started = false;
    socket.on("error", () => {});
    socket.on("data", (d) => {
      if (started || d[0] === 0x10) return; // 0x10: la domanda sulla carta
      started = true;
      state.tickets += 1;
      onTicket(socket);
    });
  });
  const listen = (port) => new Promise((resolve) => { server.listen(port, "127.0.0.1", resolve); });
  await listen(0);
  state.port = server.address().port;
  state.server = server;
  state.listen = listen;
  return state;
}

test("la stampante chiude a metà del foglio: niente secondo invio, e si dice di guardare se è uscito", async () => {
  const printer = await fakePrinter((socket) => socket.resetAndDestroy());
  try {
    await expect(printRaw({ host: "127.0.0.1", port: printer.port }, TICKET)).rejects.toThrow(/guarda se il foglio è uscito prima di ristampare/);
    await new Promise((r) => { setTimeout(r, 800); });
    expect(printer.tickets).toBe(1);
  } finally {
    printer.server.close();
  }
});

test("la stampante non accetta ancora collegamenti: si riprova da soli e il foglio esce una volta", async () => {
  const printer = await fakePrinter();
  try {
    const printing = printRaw({ host: "127.0.0.1", port: printer.port }, Buffer.from("COMANDA"));
    // Dopo la domanda sulla carta (500 ms) la stampante è occupata per un momento.
    await new Promise((r) => { setTimeout(r, 200); });
    await new Promise((r) => { printer.server.close(r); });
    await new Promise((r) => { setTimeout(r, 120); });
    await printer.listen(printer.port);
    await printing;
    await expect.poll(() => printer.tickets).toBe(1);
  } finally {
    printer.server.close();
  }
});
