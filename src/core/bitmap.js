// Un foglio a un bit per punto (nero o bianco), per la stampante della cassa:
// rettangoli, linee, cerchi e scritte. Puro. Stesso formato di
// escpos.js > grayToMonoBitmap: { bits, bytesPerRow, height }.

// Caratteri 5×7: una colonna per numero, il bit più basso è in alto.
const FONT = {
  0: "3e4141413e", 1: "00427f4000", 2: "4261514946", 3: "2141454b31", 4: "1814127f10", 5: "2745454539", 6: "3c4a494930", 7: "0171090503", 8: "3649494936", 9: "064949291e",
  A: "7e1111117e", B: "7f49494936", C: "3e41414122", D: "7f4141221c", E: "7f49494941", F: "7f09090901", G: "3e4149497a", H: "7f0808087f", I: "00417f4100", J: "2040413f01",
  K: "7f08142241", L: "7f40404040", M: "7f020c027f", N: "7f0408107f", O: "3e4141413e", P: "7f09090906", Q: "3e4151215e", R: "7f09192946", S: "4649494931", T: "01017f0101",
  U: "3f4040403f", V: "1f2040201f", W: "3f4038403f", X: "6314081463", Y: "0708700807", Z: "6151494543", ".": "0060600000", "-": "0808080808", "'": "0005030000", "+": "08083e0808",
};
const glyphs = (value) => [...String(value).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase()].map((c) => (FONT[c] || "0000000000").match(/../g).map((x) => parseInt(x, 16)));
export const textWidth = (value, scale) => [...String(value)].length * 6 * scale - scale;
export const textHeight = (scale) => 7 * scale;

export function createBitmap(width, height) {
  const bytesPerRow = Math.ceil(width / 8);
  const bits = new Uint8Array(bytesPerRow * height);
  const dot = (x, y, black = true) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = y * bytesPerRow + (x >> 3);
    if (black) bits[i] |= 0x80 >> (x & 7); else bits[i] &= ~(0x80 >> (x & 7));
  };
  const fill = (r, black = true) => { for (let y = r.y; y < r.y + r.h; y += 1) for (let x = r.x; x < r.x + r.w; x += 1) dot(x, y, black); };
  const api = {
    width, height, fill,
    isBlack: (x, y) => Boolean(bits[y * bytesPerRow + (x >> 3)] & (0x80 >> (x & 7))),
    /** Solo il bordo, spesso `size`; dash: tratteggiato. */
    frame(r, size = 1, dash = 0) {
      for (let y = 0; y < r.h; y += 1) for (let x = 0; x < r.w; x += 1) {
        const edge = x < size || y < size || x >= r.w - size || y >= r.h - size;
        if (edge && (!dash || Math.floor((x + y) / dash) % 2 === 0)) dot(r.x + x, r.y + y);
      }
    },
    line(x0, y0, x1, y1, size = 1) {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      const half = Math.floor(size / 2);
      for (let i = 0; i <= steps; i += 1) fill({ x: Math.round(x0 + ((x1 - x0) * i) / steps) - half, y: Math.round(y0 + ((y1 - y0) * i) / steps) - half, w: size, h: size });
    },
    /** Cerchio: pieno, o solo il bordo. */
    circle(cx, cy, r, solid = true) {
      for (let y = -r; y <= r; y += 1) for (let x = -r; x <= r; x += 1) { const d = Math.hypot(x, y); if (d <= r && (solid || d > r - 1.5)) dot(cx + x, cy + y); }
    },
    /** Una scritta con il centro in (cx, cy). */
    text(cx, cy, value, scale, black = true) {
      const [x0, y0] = [Math.round(cx - textWidth(value, scale) / 2), Math.round(cy - textHeight(scale) / 2)];
      glyphs(value).forEach((columns, i) => columns.forEach((column, c) => {
        for (let row = 0; row < 7; row += 1) if (column & (1 << row)) fill({ x: x0 + (i * 6 + c) * scale, y: y0 + row * scale, w: scale, h: scale }, black);
      }));
    },
    /** Girato di 90°: una sala larga si stampa per il lungo della carta. */
    turned() {
      const out = createBitmap(height, width);
      for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (api.isBlack(x, y)) out.fill({ x: height - 1 - y, y: x, w: 1, h: 1 });
      return out;
    },
    image: () => ({ bits, bytesPerRow, height }),
  };
  return api;
}
