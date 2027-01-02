// Matrice QR per lo scontrino termico (qrcode-generator → bitmap 1-bit).
import qrcode from "qrcode-generator";
import { drawQrMatrixBitmap } from "./core/receiptArt.js";

export function buildReceiptQrBitmap(text, moduleDots = 6) {
  const clean = String(text || "").trim();
  if (!clean) return null;
  try {
    const qr = qrcode(0, "M");
    qr.addData(clean);
    qr.make();
    const n = qr.getModuleCount();
    const matrix = Array.from({ length: n }, (_, y) =>
      Array.from({ length: n }, (__, x) => qr.isDark(y, x)),
    );
    return drawQrMatrixBitmap(matrix, moduleDots);
  } catch (err) {
    console.error("[print] QR scontrino non generato:", err);
    return null;
  }
}
