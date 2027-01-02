// Incisioni a 1-bit per la stampante termica (512 punti di larghezza):
// divisori xilografici, timbri illustrati, banner di dedica, QR e disegni
// fatti col dito o da foto retinata. Puro: usa solo ./bitmap.js.
import { createBitmap } from "./bitmap.js";
import { SKETCH_WIDTH, SKETCH_HEIGHT } from "./receiptStyle.js";

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Uint8Array → stringa base64 compatta (senza btoa/Buffer, funziona ovunque). */
export function encodeBytesBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += BASE64[(n >> 18) & 63] + BASE64[(n >> 12) & 63]
      + (i + 1 < bytes.length ? BASE64[(n >> 6) & 63] : "=")
      + (i + 2 < bytes.length ? BASE64[n & 63] : "=");
  }
  return out;
}

export function decodeBytesBase64(str) {
  const clean = String(str || "").replace(/[^A-Za-z0-9+/=]/g, "");
  if (!clean) return new Uint8Array(0);
  const map = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64.length; i++) map[BASE64.charCodeAt(i)] = i;
  const out = [];
  for (let i = 0; i + 3 < clean.length; i += 4) {
    const a = map[clean.charCodeAt(i)];
    const b = map[clean.charCodeAt(i + 1)];
    const c = clean[i + 2] === "=" ? 0 : map[clean.charCodeAt(i + 2)];
    const d = clean[i + 3] === "=" ? 0 : map[clean.charCodeAt(i + 3)];
    if (a < 0 || b < 0 || c < 0 || d < 0) break;
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    out.push((n >> 16) & 255);
    if (clean[i + 2] !== "=") out.push((n >> 8) & 255);
    if (clean[i + 3] !== "=") out.push(n & 255);
  }
  return Uint8Array.from(out);
}

/** Disegno 1-bit (192×96) → stringa base64 da salvare nel menù. */
export function encodeSketchBitmap(bits) {
  const expected = (SKETCH_WIDTH / 8) * SKETCH_HEIGHT;
  if (!(bits instanceof Uint8Array) || bits.length !== expected) return "";
  let anyBlack = false;
  for (let i = 0; i < bits.length; i++) if (bits[i] !== 0) { anyBlack = true; break; }
  return anyBlack ? encodeBytesBase64(bits) : "";
}

/** Stringa base64 → bitmap ESC/POS raddoppiata a 384×192 (nitida sulla carta da 512 punti). */
export function decodeSketchBitmap(encoded, scale = 2) {
  const expected = (SKETCH_WIDTH / 8) * SKETCH_HEIGHT;
  const raw = decodeBytesBase64(encoded);
  if (raw.length !== expected) return null;
  if (scale === 1) return { bits: raw, bytesPerRow: SKETCH_WIDTH / 8, height: SKETCH_HEIGHT };
  const bmp = createBitmap(SKETCH_WIDTH * scale, SKETCH_HEIGHT * scale);
  const rowBytes = SKETCH_WIDTH / 8;
  for (let y = 0; y < SKETCH_HEIGHT; y++) {
    for (let x = 0; x < SKETCH_WIDTH; x++) {
      if (raw[y * rowBytes + (x >> 3)] & (0x80 >> (x & 7))) {
        bmp.fill({ x: x * scale, y: y * scale, w: scale, h: scale });
      }
    }
  }
  return bmp.image();
}

function drawLeaf(bmp, x0, y0, dx, dy, len) {
  for (let t = 0; t <= len; t++) {
    const u = t / len;
    const bulge = Math.max(1, Math.round(Math.sin(u * Math.PI) * (len * 0.26)));
    const px = Math.round(x0 + dx * t);
    const py = Math.round(y0 + dy * t);
    bmp.line(px - Math.round(dy * bulge), py + Math.round(dx * bulge), px + Math.round(dy * bulge), py - Math.round(dx * bulge), 1);
  }
}

/** Filetto tipografico inciso a 1-bit largo quanto lo scontrino. */
export function drawReceiptDivider(preset, width = 512) {
  const cx = Math.floor(width / 2);
  if (preset === "locanda") {
    const bmp = createBitmap(width, 20);
    bmp.line(18, 7, cx - 24, 7, 2);
    bmp.line(18, 12, cx - 24, 12, 1);
    bmp.line(cx + 24, 7, width - 18, 7, 2);
    bmp.line(cx + 24, 12, width - 18, 12, 1);
    // Rombo centrale tipografico
    for (let r = 0; r <= 7; r++) {
      bmp.line(cx - r, 9 - (7 - r), cx + r, 9 - (7 - r), 1);
      bmp.line(cx - r, 9 + (7 - r), cx + r, 9 + (7 - r), 1);
    }
    bmp.circle(cx, 9, 2, false);
    return bmp.image();
  }
  // "bottega": rametto inciso con foglioline e olive
  const bmp = createBitmap(width, 26);
  bmp.line(24, 13, cx - 72, 13, 1);
  bmp.line(cx + 72, 13, width - 24, 13, 1);
  bmp.circle(cx - 76, 13, 2, true);
  bmp.circle(cx + 76, 13, 2, true);
  bmp.line(cx - 58, 14, cx + 58, 12, 2);
  for (const off of [-42, -18, 8, 34]) {
    drawLeaf(bmp, cx + off, 13, 0.72, -0.68, 11);
    drawLeaf(bmp, cx + off + 7, 13, 0.72, 0.68, 11);
  }
  bmp.circle(cx - 6, 18, 3, true);
  bmp.circle(cx + 22, 8, 3, true);
  return bmp.image();
}

/** Banner festoso inciso per una dedica rapida al tavolo ("TANTI AUGURI!", ecc.). */
export function drawDedicationBanner(text, width = 440) {
  const clean = String(text || "").trim();
  if (!clean) return null;
  const bmp = createBitmap(width, 54);
  bmp.frame({ x: 4, y: 4, w: width - 8, h: 46 }, 2);
  bmp.frame({ x: 9, y: 9, w: width - 18, h: 36 }, 1, 4);
  bmp.circle(22, 27, 3, true);
  bmp.circle(width - 22, 27, 3, true);
  bmp.text(Math.floor(width / 2), 27, clean, 2);
  return bmp.image();
}

/** Timbro / vignetta xilografica a 1-bit (circa 240×110 punti). */
export function drawReceiptStamp(kind, sketch = "") {
  if (!kind || kind === "none") return null;
  if (kind === "sketch") return decodeSketchBitmap(sketch, 2);

  const w = 240;
  const h = 112;
  const cx = w / 2;
  const bmp = createBitmap(w, h);

  // Cornice a medaglione ovale/rettangolare stile ex-libris
  bmp.frame({ x: 10, y: 6, w: w - 20, h: h - 12 }, 2);
  bmp.frame({ x: 15, y: 11, w: w - 30, h: h - 22 }, 1);

  if (kind === "olive") {
    bmp.line(48, 76, 190, 34, 3);
    bmp.line(96, 62, 146, 82, 2);
    for (const [x, y, dx, dy] of [[68, 70, 0.4, -0.9], [92, 62, 0.5, -0.85], [120, 54, 0.45, -0.88], [150, 45, 0.5, -0.85], [82, 67, 0.7, 0.7], [114, 57, 0.7, 0.7], [146, 47, 0.75, 0.65]]) {
      drawLeaf(bmp, x, y, dx, dy, 18);
    }
    bmp.circle(104, 75, 6, true);
    bmp.circle(102, 73, 1, false);
    bmp.circle(136, 66, 6, true);
    bmp.circle(134, 64, 1, false);
  } else if (kind === "wheat") {
    bmp.line(cx - 56, 86, cx + 52, 26, 2);
    for (let i = 0; i < 6; i++) {
      const bx = cx - 34 + i * 13;
      const by = 74 - i * 8;
      drawLeaf(bmp, bx, by, 0.25, -0.96, 14);
      drawLeaf(bmp, bx, by, 0.96, -0.25, 14);
    }
    bmp.line(cx + 46, 29, cx + 72, 18, 1);
    bmp.line(cx + 42, 33, cx + 68, 28, 1);
    bmp.line(cx + 38, 37, cx + 64, 37, 1);
  } else if (kind === "wine") {
    // Calice inciso + grappolo accanto
    bmp.line(cx - 28, 26, cx + 4, 26, 2);
    bmp.line(cx - 28, 26, cx - 24, 52, 2);
    bmp.line(cx + 4, 26, cx, 52, 2);
    bmp.line(cx - 24, 52, cx - 12, 62, 2);
    bmp.line(cx, 52, cx - 12, 62, 2);
    bmp.fill({ x: cx - 22, y: 40, w: 21, h: 11 });
    bmp.line(cx - 12, 62, cx - 12, 86, 3);
    bmp.line(cx - 26, 86, cx + 2, 86, 3);
    // Grappolo d'uva
    for (const [gx, gy] of [[24, 46], [36, 46], [48, 46], [30, 57], [42, 57], [36, 68]]) {
      bmp.circle(cx + gx, gy, 5, true);
      bmp.circle(cx + gx - 1, gy - 1, 1, false);
    }
    drawLeaf(bmp, cx + 36, 38, 0.6, -0.8, 13);
  } else if (kind === "sun") {
    // Sole raggiato sopra le colline
    const sy = 52;
    bmp.circle(cx, sy, 14, true);
    for (let a = 0; a < 12; a++) {
      const rad = (a * Math.PI) / 6;
      if (Math.sin(rad) <= 0.25) {
        bmp.line(
          Math.round(cx + Math.cos(rad) * 19), Math.round(sy + Math.sin(rad) * 19),
          Math.round(cx + Math.cos(rad) * 30), Math.round(sy + Math.sin(rad) * 30), 2,
        );
      }
    }
    for (let x = 22; x < w - 22; x++) {
      const hill1 = Math.round(74 - Math.sin(((x - 22) / (w - 44)) * Math.PI) * 16);
      const hill2 = Math.round(84 - Math.cos(((x - 22) / (w - 44)) * Math.PI * 1.4) * 10);
      bmp.line(x, Math.max(hill1, 56), x, 92, x % 3 === 0 ? 1 : 0);
      if (x % 2 === 0) bmp.line(x, hill2, x, 92, 1);
    }
  }
  return bmp.image();
}

/** Matrice booleana del QR (n×n, true = scuro) → bitmap 1-bit con quiet zone e cornice fine. */
export function drawQrMatrixBitmap(matrix, moduleDots = 6) {
  if (!Array.isArray(matrix) || matrix.length === 0) return null;
  const n = matrix.length;
  const quiet = 3;
  const size = (n + quiet * 2) * moduleDots;
  const bmp = createBitmap(size, size);
  bmp.frame({ x: 0, y: 0, w: size, h: size }, 1);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (matrix[y][x]) {
        bmp.fill({ x: (x + quiet) * moduleDots, y: (y + quiet) * moduleDots, w: moduleDots, h: moduleDots });
      }
    }
  }
  return bmp.image();
}
