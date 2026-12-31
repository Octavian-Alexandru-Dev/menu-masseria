// Finto guscio Android (window.mdpAndroid, contratto in src/common/androidApp.js):
// una pagina Playwright si comporta come dentro l'app. Ciò che la pagina chiede
// al telefono finisce in __phone.told; tellPage manda un messaggio alla pagina.
// `can`: cosa sa fare in più quest'app; `answers`: le risposte alle domande (tipo → messaggio).
export async function installAndroidMock(page, { version = "1.0.3", name = "Masseria", can = [], answers = {} } = {}) {
  await page.addInitScript(({ hello, replies }) => {
    const heard = [];
    const phone = { told: [], send: (message) => heard.forEach((cb) => cb({ data: JSON.stringify(message) })) };
    globalThis.__phone = phone;
    globalThis.mdpAndroid = {
      addEventListener: (_, cb) => heard.push(cb),
      postMessage: (text) => {
        const message = JSON.parse(text);
        phone.told.push(message);
        if (message.type === "hello") setTimeout(() => phone.send({ type: "hello", ...hello }), 0);
        if (replies[message.type]) setTimeout(() => phone.send(replies[message.type]), 0);
      },
    };
  }, { hello: { version, name, can }, replies: answers });
}
export const tellPage = (page, message) => page.evaluate((m) => globalThis.__phone.send(m), message);
export const toldPhone = (page, type) => page.evaluate((t) => globalThis.__phone.told.filter((m) => m.type === t), type);

/** Il tasto indietro del telefono → true se la pagina ha chiuso qualcosa. */
export async function pressBack(page) {
  return page.evaluate(() => {
    const id = Math.floor(performance.now() * 1000);
    globalThis.__phone.send({ type: "back", id });
    return globalThis.__phone.told.find((m) => m.type === "back.done" && m.id === id).handled;
  });
}

/** La release su GitHub: la versione pubblicata, o null se non c'è ancora. → le richieste arrivate */
export async function fakeAndroidRelease(page, version) {
  const calls = [];
  await page.route("http://127.0.0.1:9/app-android", (route) => {
    calls.push(route.request().url());
    return version === null ? route.fulfill({ status: 404, json: { message: "Not Found" } })
      : route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { name: `App Android ${version}`, assets: [{ name: "sala.apk", state: "uploaded", browser_download_url: "https://esempio.it/sala.apk" }] } });
  });
  return calls;
}
