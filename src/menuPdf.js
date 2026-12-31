// Il menù dei clienti in PDF, fatto sul loro telefono: funziona anche senza rete.
// Riceve quello che prepara menuPrint.js (buildPrintPayload), quindi gli stessi
// piatti e prezzi della pagina. Si scarica solo quando serve (MenuToKeep.jsx).
// Pagine A5: sul telefono si leggono senza ingrandire, e in stampa vanno bene.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { printedPrice, UPDATED_LABEL } from "./menuPrint";

const PAGE = { width: 420, height: 595 };
const SIDE = 34;
const TOP = 36;
const BOTTOM = 46;
const WIDTH = PAGE.width - SIDE * 2;
const GAP = 14; // tra il nome del piatto e il prezzo

const hexParts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** "#RRGGBB", oppure "rgba(r,g,b,a)" steso sullo sfondo: nel PDF un colore è pieno. */
function solid(color, background) {
  if (color.startsWith("#")) return rgb(...hexParts(color));
  const [r, g, b, a] = color.match(/[\d.]+/g).map(Number);
  const under = hexParts(background);
  return rgb(...[r, g, b].map((v, i) => (v / 255) * a + under[i] * (1 - a)));
}

/** I caratteri del PDF hanno solo l'alfabeto occidentale: il resto perde l'accento o sparisce. */
function writer(font) {
  const known = new Set(font.getCharacterSet());
  const fits = (ch) => known.has(ch.codePointAt(0));
  const clean = (text) => [...String(text || "").normalize("NFC").replace(/\s+/g, " ")]
    .map((ch) => (fits(ch) ? ch : [...ch.normalize("NFD")].filter(fits).join(""))).join("").trim();
  const width = (text, size) => font.widthOfTextAtSize(text, size);
  /** Le righe che stanno in `max`; una parola più larga si spezza. */
  const lines = (text, size, max) => {
    const out = [];
    let line = "";
    for (const word of clean(text).split(" ").filter(Boolean)) {
      if (width(line ? `${line} ${word}` : word, size) <= max) { line = line ? `${line} ${word}` : word; continue; }
      if (line) out.push(line);
      line = "";
      for (const ch of word) {
        if (width(line + ch, size) > max) { out.push(line); line = ""; }
        line += ch;
      }
    }
    return line ? [...out, line] : out;
  };
  return { font, clean, width, lines };
}

/**
 * payload: buildPrintPayload · theme: uno di THEMES · ui: UI_STRINGS della lingua
 * logo: byte JPEG o null · address: dove si trova il menù aggiornato
 * → i byte del PDF
 */
export async function menuPdf({ payload, theme: t, ui, logo = null, address = "" }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle([payload.restaurantName, payload.variant?.name || "Menù"].filter(Boolean).join(" — "), { showInWindowTitleBar: true });
  pdf.setLanguage(payload.lang);
  const serif = t.italic !== false;
  const [display, body, bold, note] = (await Promise.all([
    serif ? StandardFonts.TimesRomanBoldItalic : StandardFonts.HelveticaBold,
    StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique,
  ].map((name) => pdf.embedFont(name)))).map(writer);
  const color = (key) => solid(t[key], t.bg);

  let page;
  let y; // dove comincia il prossimo pezzo, dall'alto verso il basso
  const newPage = () => {
    page = pdf.addPage([PAGE.width, PAGE.height]);
    page.drawRectangle({ x: 0, y: 0, ...PAGE, color: color("bg") });
    y = PAGE.height - TOP;
  };
  const room = (height) => { if (y - height < BOTTOM) newPage(); };
  const put = (text, w, size, x, ink) => page.drawText(text, { x, y: y - size, size, font: w.font, color: ink });
  const centered = (text, w, size, ink, { after = 0, leading = 1.25 } = {}) => {
    for (const line of w.lines(text, size, WIDTH)) { put(line, w, size, (PAGE.width - w.width(line, size)) / 2, ink); y -= size * leading; }
    y -= after;
  };
  const rule = (width) => { page.drawLine({ start: { x: (PAGE.width - width) / 2, y }, end: { x: (PAGE.width + width) / 2, y }, thickness: 0.8, color: color("secondary") }); };

  newPage();
  if (logo) {
    const image = await pdf.embedJpg(logo);
    const size = image.scaleToFit(130, 80);
    page.drawImage(image, { ...size, x: (PAGE.width - size.width) / 2, y: y - size.height });
    y -= size.height + 12;
  }
  centered(payload.restaurantName, display, 24, color("ink"), { after: 4 });
  centered(payload.tagline, body, 10.5, color("inkSoft"), { after: 4 });
  centered((payload.location || "").toUpperCase(), body, 8, color("secondary"), { after: 8 });
  if (payload.variant) {
    const { name, fixedPrice, included } = payload.variant;
    centered(name, display, 18, color("primary"), { after: 2 });
    if (fixedPrice) centered(`€ ${fixedPrice} ${ui.perPerson}`, bold, 12, color("accent"), { after: 2 });
    centered(included, body, 10.5, color("inkSoft"), { after: 6 });
  }

  // Un piatto non si spezza mai tra due pagine, e il titolo resta con il primo.
  const measure = (item) => {
    const price = item.included || item.price ? bold.clean(printedPrice(item, ui)) : "";
    const priceWidth = price ? bold.width(price, 11.5) : 0;
    const names = body.lines(item.name, 12, WIDTH - (price ? priceWidth + GAP : 0));
    const about = note.lines(item.description, 9.5, WIDTH - 40);
    const tag = bold.clean(item.tag).toUpperCase();
    return { price, priceWidth, names, about, tag, height: names.length * 15 + (tag ? 12 : 0) + about.length * 12 + 9 };
  };
  const drawItem = ({ price, priceWidth, names, about, tag }) => {
    names.forEach((line, i) => {
      put(line, body, 12, SIDE, color("ink"));
      if (i === names.length - 1 && price) {
        const from = SIDE + body.width(line, 12) + 6;
        const to = PAGE.width - SIDE - priceWidth - 6;
        if (to > from) page.drawLine({ start: { x: from, y: y - 11 }, end: { x: to, y: y - 11 }, thickness: 0.8, color: color("line"), dashArray: [1, 3] });
        put(price, bold, 11.5, PAGE.width - SIDE - priceWidth, color("accent"));
      }
      y -= 15;
    });
    if (tag) { put(tag, bold, 7.5, SIDE, color("secondary")); y -= 12; }
    for (const line of about) { put(line, note, 9.5, SIDE, color("inkSoft")); y -= 12; }
    y -= 9;
  };

  for (const category of payload.categories) {
    const items = category.items.map(measure);
    const titles = display.lines(category.name, 19, WIDTH).length * 24 + (category.subtitle ? 14 : 0) + 38;
    room(titles + items[0].height);
    y -= 14;
    if (category.subtitle) centered(category.subtitle.toUpperCase(), body, 7.5, color("secondary"), { after: 4 });
    centered(category.name, display, 19, color("primary"), { after: 2 });
    rule(46);
    y -= 14;
    for (const item of items) { room(item.height); drawItem(item); }
  }

  if (payload.footerNote) {
    room(note.lines(payload.footerNote, 9.5, WIDTH).length * 12 + 16);
    y -= 14;
    centered(payload.footerNote, note, 9.5, color("inkSoft"));
  }

  // In fondo a ogni pagina: di quando è, e dove vedere se è cambiato.
  const date = payload.generatedDate && `${UPDATED_LABEL[payload.lang] || UPDATED_LABEL.it} ${payload.generatedDate}`;
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    y = 30;
    centered([date, address, `${i + 1}/${pages.length}`].filter(Boolean).join("  ·  "), body, 7.5, color("inkSoft"));
  });
  return pdf.save();
}
