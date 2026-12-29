// Il QR di un link: disegno per lo schermo (SVG) e immagine da scaricare.
import qrcode from "qrcode-generator";

const QUIET = 4; // il margine bianco che i lettori richiedono, in quadretti

/** → { size, path }: un quadretto è 1×1 in un disegno di size × size. */
export function qrPath(text) {
  const qr = qrcode(0, "M"); // M: si legge anche con una macchia o una piega
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let path = "";
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (qr.isDark(y, x)) path += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
  return { size: n + QUIET * 2, path };
}

/** Scarica il QR come immagine, grande abbastanza da stamparlo. */
export function downloadQr(text, fileName) {
  const { size, path } = qrPath(text);
  const scale = Math.ceil(1200 / size);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * scale;
  const g = canvas.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "#000";
  g.scale(scale, scale);
  g.fill(new Path2D(path));
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `${fileName}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
