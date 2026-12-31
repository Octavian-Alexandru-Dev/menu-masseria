// Il menù dei clienti si riapre anche senza rete. Alla build (vite.config.js) qui
// finiscono la versione e i pochi file che servono a chi guarda il menù e a fare il
// PDF. L'area del personale e l'HACCP (che ha il suo, in /haccp/) non passano da qui.
// I piatti non sono qui: li tiene Firestore sul telefono (src/firebase-db.js).
const VERSION = "__MENU_VERSION__";
const ASSETS = [/* __MENU_ASSETS__ */]; // con l'impronta nel nome: non cambiano mai
const PAGE = "/";
const LOGOS = ["/logo.webp", "/logo.jpg", "/favicon-32.png"];
const SHELL = `menu-shell-${VERSION}`;
const EXTRA = "menu-extra"; // foto e caratteri già visti
const MAX_EXTRA = 200;
const SLOW_MS = 4000; // rete lenta: meglio la copia che aspettare

async function install() {
  const cache = await caches.open(SHELL);
  await Promise.all([PAGE, ...LOGOS, ...ASSETS].map(async (path) => {
    // Un file già sul telefono dalla versione prima non si riscarica.
    const had = ASSETS.includes(path) && await caches.match(path, { ignoreVary: true });
    const res = had || await fetch(path, ASSETS.includes(path) ? {} : { cache: "reload" });
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    await cache.put(path, res);
  }));
  // Pagina e file della stessa versione, o senza rete resterebbe bianca.
  const html = await (await cache.match(PAGE)).text();
  if (!ASSETS.some((path) => html.includes(path))) throw new Error("La pagina è di un'altra versione");
}

async function activate() {
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith("menu-shell-") && n !== SHELL).map((n) => caches.delete(n)));
  await self.clients.claim();
}

const isMenuPage = (url) => (url.pathname === "/" && url.searchParams.get("area") !== "staff" && !url.searchParams.has("print"))
  || /^\/m\/[^/]+\/?$/.test(url.pathname);
const isFont = (url) => url.hostname === "fonts.gstatic.com" || url.hostname === "fonts.googleapis.com";
const isExtra = (url) => isFont(url) || (url.hostname === "res.cloudinary.com" && url.pathname.includes("/image/upload/"));

async function openPage(request) {
  const saved = await caches.match(PAGE, { ignoreVary: true });
  const network = fetch(request);
  if (!saved) return network;
  const slow = new Promise((resolve) => { setTimeout(resolve, SLOW_MS, saved); });
  return Promise.race([network.then((res) => (res.status >= 500 ? saved : res), () => saved), slow]);
}

async function fetchExtra(url, accept) {
  // «cors»: una risposta chiusa occuperebbe diversi MB di spazio l'una.
  const res = await fetch(url, { mode: "cors", credentials: "omit", ...(accept && { headers: { accept } }) });
  if (res.ok) {
    const cache = await caches.open(EXTRA);
    await cache.put(url, res.clone());
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_EXTRA)).map((k) => cache.delete(k)));
  }
  return res;
}

async function openExtra(request) {
  const saved = await caches.match(request.url, { ignoreVary: true });
  return saved || fetchExtra(request.url, request.headers.get("accept")).catch(() => fetch(request));
}

self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) => event.waitUntil(activate()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    if (isExtra(url)) event.respondWith(openExtra(request));
  } else if (request.mode === "navigate") {
    if (isMenuPage(url)) event.respondWith(openPage(request));
  } else if (ASSETS.includes(url.pathname) || LOGOS.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname, { ignoreVary: true }).then((saved) => saved || fetch(request)));
  }
});

// Quello che la prima visita ha scaricato prima che questo file partisse.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "keep") return;
  event.waitUntil(Promise.all(event.data.urls.filter((u) => isExtra(new URL(u))).slice(0, MAX_EXTRA).map(async (u) => {
    if (!await caches.match(u, { ignoreVary: true })) await fetchExtra(u).catch(() => {});
  })));
});
