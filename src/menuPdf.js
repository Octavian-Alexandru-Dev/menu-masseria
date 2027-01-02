// Il menù in PDF vettoriale, fatto direttamente sul dispositivo (funziona
// anche senza rete, uguale su Mac, Windows, iPhone e Android). Usato sia per
// il PDF scaricabile dai clienti (MenuToKeep.jsx, formato A5 predefinito) sia
// dallo Studio Stampa del menù (PrintPanel.jsx: A4/A5/Letter, 1 o 2 colonne,
// degustazione centrata, cornici, ornamenti vettoriali, densità e QR).
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import qrcode from "qrcode-generator";
import { printedPrice, UPDATED_LABEL } from "./menuPrint";
import { normalizeMenuPrintStyle, densityScale, paperSpec } from "./core/menuPrintStyle";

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

function drawFrame(page, spec, frame, ink) {
  if (frame === "none") return;
  const inset = Math.round(spec.marginX * 0.42);
  page.drawRectangle({
    x: inset, y: inset, width: spec.width - inset * 2, height: spec.height - inset * 2,
    borderColor: ink, borderWidth: frame === "double" ? 1.1 : 0.75,
  });
  if (frame === "double") {
    const inner = inset + 4.5;
    page.drawRectangle({
      x: inner, y: inner, width: spec.width - inner * 2, height: spec.height - inner * 2,
      borderColor: ink, borderWidth: 0.45,
    });
    for (const [cx, cy] of [
      [inner, inner], [spec.width - inner, inner],
      [inner, spec.height - inner], [spec.width - inner, spec.height - inner],
    ]) {
      page.drawCircle({ x: cx, y: cy, size: 1.8, color: ink });
    }
  }
}

function drawOrnament(page, cx, y, width, ornament, ink) {
  if (ornament === "none") return;
  const half = Math.min(width / 2, 54);
  if (ornament === "line") {
    page.drawLine({ start: { x: cx - half, y }, end: { x: cx - 6, y }, thickness: 0.7, color: ink });
    page.drawLine({ start: { x: cx + 6, y }, end: { x: cx + half, y }, thickness: 0.7, color: ink });
    page.drawCircle({ x: cx, y, size: 2.1, color: ink });
    return;
  }
  if (ornament === "wheat") {
    page.drawLine({ start: { x: cx - half, y }, end: { x: cx + half, y }, thickness: 0.75, color: ink });
    for (const off of [-20, -10, 0, 10, 20]) {
      page.drawEllipse({ x: cx + off, y: y + 3.2, xScale: 3.4, yScale: 1.5, color: ink });
      page.drawEllipse({ x: cx + off, y: y - 3.2, xScale: 3.4, yScale: 1.5, color: ink });
    }
    return;
  }
  // "branch": rametto d'ulivo stilizzato vettoriale
  page.drawLine({ start: { x: cx - half, y }, end: { x: cx + half, y }, thickness: 0.8, color: ink });
  for (const off of [-18, -6, 6, 18]) {
    page.drawEllipse({ x: cx + off, y: y + 3, xScale: 4, yScale: 1.6, color: ink });
    page.drawEllipse({ x: cx + off + 3, y: y - 3, xScale: 4, yScale: 1.6, color: ink });
  }
  page.drawCircle({ x: cx - 2, y: y - 2.6, size: 1.6, color: ink });
  page.drawCircle({ x: cx + 11, y: y + 2.6, size: 1.6, color: ink });
}

function drawQrVector(page, url, cx, topY, size, ink, bg) {
  if (!url) return 0;
  try {
    const qr = qrcode(0, "M");
    qr.addData(url);
    qr.make();
    const n = qr.getModuleCount();
    const pad = 4;
    const cell = (size - pad * 2) / n;
    const x0 = cx - size / 2;
    const y0 = topY - size;
    page.drawRectangle({ x: x0, y: y0, width: size, height: size, color: bg, borderColor: ink, borderWidth: 0.6 });
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        if (qr.isDark(row, col)) {
          page.drawRectangle({
            x: x0 + pad + col * cell,
            y: topY - pad - (row + 1) * cell,
            width: cell + 0.08,
            height: cell + 0.08,
            color: ink,
          });
        }
      }
    }
    return size;
  } catch (err) {
    console.error("[menù] QR PDF non generato:", err);
    return 0;
  }
}

/**
 * payload: buildPrintPayload · theme: uno di THEMES · ui: UI_STRINGS della lingua
 * logo: byte JPEG o null · address: dove si trova il menù aggiornato
 * style: override opzionale (default: payload.printStyle, carta A5 per i clienti)
 * → i byte del PDF
 */
export async function menuPdf({ payload, theme: t, ui, logo = null, address = "", style: styleArg = null, qrUrl = "" }) {
  const defaultPaper = payload.paperSize || "A5";
  const style = normalizeMenuPrintStyle(styleArg || payload.printStyle || { paperSize: defaultPaper, columns: payload.columns }, { defaultPaper });
  const spec = paperSpec(style.paperSize);
  const k = densityScale(style.density);
  const cols = style.layout === "bistrot" ? 2 : 1;
  const colGap = cols === 2 ? Math.round(22 * k) : 0;
  const fullWidth = spec.width - spec.marginX * 2;
  const colWidth = (fullWidth - colGap * (cols - 1)) / cols;
  const bottom = spec.marginBottom;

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
  let y;
  let colIndex = 0;
  let colTopY = spec.height - spec.marginTop;
  let pageLowestY = colTopY;

  const colLeft = () => spec.marginX + colIndex * (colWidth + colGap);

  const newPage = () => {
    page = pdf.addPage([spec.width, spec.height]);
    page.drawRectangle({ x: 0, y: 0, width: spec.width, height: spec.height, color: color("bg") });
    drawFrame(page, spec, style.frame, color("secondary"));
    colIndex = 0;
    colTopY = spec.height - spec.marginTop;
    pageLowestY = colTopY;
    y = colTopY;
  };

  const nextColumnOrPage = () => {
    pageLowestY = Math.min(pageLowestY, y);
    if (colIndex + 1 < cols) {
      colIndex += 1;
      y = colTopY;
    } else {
      newPage();
    }
  };

  const room = (height) => { if (y - height < bottom) nextColumnOrPage(); };
  const put = (text, w, size, x, ink) => page.drawText(text, { x, y: y - size, size, font: w.font, color: ink });
  const centeredIn = (text, w, size, ink, left, boxWidth, { after = 0, leading = 1.25 } = {}) => {
    for (const line of w.lines(text, size, boxWidth)) {
      put(line, w, size, left + (boxWidth - w.width(line, size)) / 2, ink);
      y -= size * leading;
    }
    y -= after;
  };
  const centered = (text, w, size, ink, opts) => centeredIn(text, w, size, ink, spec.marginX, fullWidth, opts);

  newPage();
  if (logo) {
    const image = await pdf.embedJpg(logo);
    const size = image.scaleToFit(130 * k, 80 * k);
    page.drawImage(image, { ...size, x: (spec.width - size.width) / 2, y: y - size.height });
    y -= size.height + 12 * k;
  }
  centered(payload.restaurantName, display, 24 * k, color("ink"), { after: 4 * k });
  centered(payload.tagline, body, 10.5 * k, color("inkSoft"), { after: 4 * k });
  centered((payload.location || "").toUpperCase(), body, 8 * k, color("secondary"), { after: 8 * k });
  if (payload.variant) {
    const { name, fixedPrice, included } = payload.variant;
    centered(name, display, 18 * k, color("primary"), { after: 2 * k });
    if (fixedPrice) centered(`€ ${fixedPrice} ${ui.perPerson}`, bold, 12 * k, color("accent"), { after: 2 * k });
    centered(included, body, 10.5 * k, color("inkSoft"), { after: 6 * k });
  }
  if (style.ornament !== "none") {
    y -= 2 * k;
    drawOrnament(page, spec.width / 2, y, fullWidth * 0.4, style.ornament, color("secondary"));
    y -= 10 * k;
  }
  colTopY = y;
  pageLowestY = y;

  const szName = 12 * k;
  const szPrice = 11.5 * k;
  const szDesc = 9.5 * k;
  const szTag = 7.5 * k;
  const lineStep = 15 * k;
  const descStep = 12 * k;

  // Un piatto non si spezza mai tra due pagine/colonne, e il titolo resta con il primo.
  const measure = (item) => {
    const price = item.included || item.price ? bold.clean(printedPrice(item, ui)) : "";
    const priceWidth = price ? bold.width(price, szPrice) : 0;
    const tasting = style.layout === "tasting";
    const nameWidth = tasting ? colWidth - 16 : colWidth - (price ? priceWidth + GAP : 0);
    const names = body.lines(item.name, szName, nameWidth);
    const about = note.lines(item.description, szDesc, tasting ? colWidth - 28 : colWidth - 36);
    const tag = bold.clean(item.tag).toUpperCase();
    const height = names.length * lineStep
      + (tasting && price ? lineStep * 0.95 : 0)
      + (tag ? 12 * k : 0)
      + about.length * descStep
      + 9 * k;
    return { price, priceWidth, names, about, tag, height };
  };

  const drawItem = ({ price, priceWidth, names, about, tag }) => {
    const left = colLeft();
    if (style.layout === "tasting") {
      for (const line of names) {
        put(line, body, szName, left + (colWidth - body.width(line, szName)) / 2, color("ink"));
        y -= lineStep;
      }
      if (price) {
        put(price, bold, szPrice, left + (colWidth - priceWidth) / 2, color("accent"));
        y -= lineStep * 0.95;
      }
      if (tag) {
        put(tag, bold, szTag, left + (colWidth - bold.width(tag, szTag)) / 2, color("secondary"));
        y -= 12 * k;
      }
      for (const line of about) {
        put(line, note, szDesc, left + (colWidth - note.width(line, szDesc)) / 2, color("inkSoft"));
        y -= descStep;
      }
      y -= 9 * k;
      return;
    }

    names.forEach((line, i) => {
      put(line, body, szName, left, color("ink"));
      if (i === names.length - 1 && price) {
        const from = left + body.width(line, szName) + 6;
        const to = left + colWidth - priceWidth - 6;
        if (to > from) {
          page.drawLine({
            start: { x: from, y: y - 11 * k },
            end: { x: to, y: y - 11 * k },
            thickness: 0.8,
            color: color("line"),
            dashArray: [1, 3],
          });
        }
        put(price, bold, szPrice, left + colWidth - priceWidth, color("accent"));
      }
      y -= lineStep;
    });
    if (tag) { put(tag, bold, szTag, left, color("secondary")); y -= 12 * k; }
    for (const line of about) { put(line, note, szDesc, left, color("inkSoft")); y -= descStep; }
    y -= 9 * k;
  };

  for (const category of payload.categories) {
    const items = category.items.map(measure);
    const szCat = (cols === 2 ? 16 : 19) * k;
    const titles = display.lines(category.name, szCat, colWidth).length * (szCat * 1.26)
      + (category.subtitle ? 14 * k : 0) + 34 * k;
    const totalCatH = titles + items.reduce((sum, it) => sum + it.height, 0);
    if (payload.avoidCategorySplit && totalCatH <= spec.height - spec.marginTop - bottom && y - totalCatH < bottom) {
      nextColumnOrPage();
    } else {
      room(titles + items[0].height);
    }
    const left = colLeft();
    y -= 12 * k;
    if (category.subtitle) centeredIn(category.subtitle.toUpperCase(), body, 7.5 * k, color("secondary"), left, colWidth, { after: 4 * k });
    centeredIn(category.name, display, szCat, color("primary"), left, colWidth, { after: 4 * k });
    if (style.ornament !== "none") {
      drawOrnament(page, left + colWidth / 2, y, Math.min(colWidth * 0.45, 52), style.ornament, color("secondary"));
    }
    y -= 12 * k;
    for (const item of items) { room(item.height); drawItem(item); }
  }

  // Nota a piè di pagina e QR opzionale (sempre su tutta la larghezza della pagina)
  const resolvedQr = style.showQr ? (qrUrl || (address ? (address.startsWith("http") ? address : `https://${address}`) : "")) : "";
  const footerH = (payload.footerNote ? note.lines(payload.footerNote, szDesc, fullWidth).length * descStep + 18 * k : 0)
    + (resolvedQr ? 72 * k : 0);
  if (footerH > 0) {
    if (cols === 2) {
      y = Math.min(pageLowestY, y);
    }
    if (y - footerH < bottom) newPage();
    y -= 12 * k;
    if (payload.footerNote) centered(payload.footerNote, note, szDesc, color("inkSoft"), { after: 8 * k });
    if (resolvedQr) {
      const drawn = drawQrVector(page, resolvedQr, spec.width / 2, y, 56 * k, color("ink"), color("bg"));
      y -= drawn + 6 * k;
    }
  }

  // In fondo a ogni pagina: di quando è, e dove vedere se è cambiato.
  const date = payload.generatedDate && `${UPDATED_LABEL[payload.lang] || UPDATED_LABEL.it} ${payload.generatedDate}`;
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    y = Math.max(24, Math.round(spec.marginBottom * 0.62));
    centered([date, address, `${i + 1}/${pages.length}`].filter(Boolean).join("  ·  "), body, 7.5, color("inkSoft"));
  });
  return pdf.save();
}
