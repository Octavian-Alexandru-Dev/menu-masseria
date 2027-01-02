// Impaginazione dello scontrino (preconto): un'unica lista di blocchi usata sia
// dall'anteprima su carta termica nell'Atelier dello Scontrino sia dal
// generatore ESC/POS (escpos.js > buildReceipt), così schermo e carta coincidono.
import site from "../site.config.js";
import { DEFAULT_RECEIPT_STYLE } from "./core/receiptStyle.js";
import { drawReceiptDivider, drawDedicationBanner, drawReceiptStamp } from "./core/receiptArt.js";
import { buildReceiptQrBitmap } from "./receiptQr.js";

export const RECEIPT_COLUMNS = 42;
export const PAPER_WIDTH_DOTS = 512;
export const LOGO_WIDTH_DOTS = 400;

export const CUSTOMER_CHECK_TITLE = "Qualcosa non torna?";
export const CUSTOMER_CHECK_MESSAGE =
  "Controlla il tuo conto e se trovi un errore, dillo a uno di noi. Lo sistemiamo subito con un sorriso.";

/**
 * Costruisce i blocchi dello scontrino da `payload` (printJobs.js > buildReceiptPayload).
 * `helpers`: { wrapText, labelAmountLines, formatEuro } da escpos.js.
 */
export function layoutReceiptBlocks(payload, { logo = null, columns = RECEIPT_COLUMNS, helpers }) {
  const { wrapText, labelAmountLines, formatEuro } = helpers;
  const s = payload.style || null;
  const preset = s?.preset || "classic";
  const showLogo = s ? s.showLogo !== false : true;
  const showCheckBox = s ? s.showCheckBox !== false : true;
  const greeting = s && s.greeting !== undefined ? s.greeting : DEFAULT_RECEIPT_STYLE.greeting;

  const blocks = [];
  const pushText = (text, opts = {}) => blocks.push({ kind: "text", text, ...opts });
  const pushRule = (ch) => pushText(ch.repeat(columns));
  const pushDivider = (strong = false) => {
    if (preset === "bottega") {
      blocks.push({ kind: "bitmap", bitmap: drawReceiptDivider("bottega", PAPER_WIDTH_DOTS), role: "divider" });
    } else if (preset === "locanda" && strong) {
      blocks.push({ kind: "bitmap", bitmap: drawReceiptDivider("locanda", PAPER_WIDTH_DOTS), role: "divider" });
    } else {
      pushRule(strong ? "=" : "-");
    }
  };

  // Intestazione: logo raster oppure nome del locale in grande
  const useLogo = showLogo && logo;
  if (useLogo) {
    blocks.push({ kind: "bitmap", bitmap: logo, role: "logo", trailingBlank: true });
  } else {
    const title = payload.restaurantName || site.logoName;
    if (preset === "locanda") {
      const inner = columns - 2;
      pushText(`╔${"═".repeat(inner)}╗`, { align: "center" });
      for (const l of wrapText(title, Math.floor(columns / 2) - 2)) pushText(l, { align: "center", doubleSize: true, bold: true });
      pushText(`╚${"═".repeat(inner)}╝`, { align: "center" });
    } else {
      pushText(title, { align: "center", doubleSize: true });
    }
  }

  pushText(`Preconto - ${payload.tableLabel}`, { align: "center" });
  if (payload.dateLabel) pushText(payload.dateLabel, { align: "center" });

  // Dedica occasionale scelta al volo per il tavolo ("TANTI AUGURI!", ecc.)
  if (s?.dedication) {
    const banner = drawDedicationBanner(s.dedication, 440);
    if (banner) blocks.push({ kind: "bitmap", bitmap: banner, role: "dedication" });
  }

  pushDivider(false);

  // Righe ordinate e coperto
  const lines = payload.lines || [];
  if (lines.length === 0) pushText("Nessun piatto ordinato.");
  for (const l of lines) {
    for (const row of labelAmountLines(`${l.quantity}x ${l.name}`, formatEuro(l.totalCents), columns)) pushText(row);
    if (l.notes) for (const note of wrapText(`(${l.notes})`, columns - 3)) pushText(`   ${note}`);
  }
  if (payload.coperto && payload.coperto.totalCents > 0) {
    for (const row of labelAmountLines(payload.coperto.label, formatEuro(payload.coperto.totalCents), columns)) pushText(row);
  }

  pushDivider(false);

  // Totale (incorniciato a doppia linea nello stile "Locanda storica")
  if (preset === "locanda") {
    const inner = columns - 4;
    pushText(`╔${"═".repeat(columns - 2)}╗`, { bold: true });
    for (const row of labelAmountLines("TOTALE", formatEuro(payload.totalCents || 0), inner)) {
      pushText(`║ ${row} ║`, { bold: true, doubleHeight: true });
    }
    pushText(`╚${"═".repeat(columns - 2)}╝`, { bold: true });
  } else {
    for (const row of labelAmountLines("TOTALE", formatEuro(payload.totalCents || 0), columns)) {
      pushText(row, { bold: true, doubleHeight: true });
    }
    pushDivider(true);
  }

  // Riquadro cortesia controllo conto
  if (showCheckBox) {
    pushText(CUSTOMER_CHECK_TITLE, { align: "center", bold: true });
    for (const row of wrapText(CUSTOMER_CHECK_MESSAGE, columns)) pushText(row, { align: "center" });
    pushDivider(true);
  }

  // Vignetta / timbro xilografico o disegno/foto incisa a 1-bit
  if (s?.stamp && s.stamp !== "none") {
    const stampBmp = drawReceiptStamp(s.stamp, s.sketch);
    if (stampBmp) blocks.push({ kind: "bitmap", bitmap: stampBmp, role: "stamp" });
  }

  // Sorpresa di fine pasto: pensiero a rotazione oppure codice QR inciso
  if (s?.quote) {
    blocks.push({ kind: "blank" });
    for (const row of wrapText(`«${s.quote}»`, columns - 2)) pushText(row, { align: "center" });
  }
  if (s?.qrUrl) {
    const qrBmp = buildReceiptQrBitmap(s.qrUrl, 5);
    if (qrBmp) {
      blocks.push({ kind: "blank" });
      blocks.push({ kind: "bitmap", bitmap: qrBmp, role: "qr" });
      if (s.qrCaption) {
        for (const row of wrapText(s.qrCaption, columns - 2)) pushText(row, { align: "center" });
      }
    }
  }

  if (greeting) {
    blocks.push({ kind: "blank" });
    for (const row of wrapText(greeting, columns)) pushText(row, { align: "center" });
  }
  blocks.push({ kind: "blank" });
  pushText("DOCUMENTO NON FISCALE", { align: "center", small: true });

  return blocks;
}
