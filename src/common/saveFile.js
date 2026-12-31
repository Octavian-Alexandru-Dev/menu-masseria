// Salvare un file fatto dall'app (una copia dei dati, le ore, un QR…): il browser lo
// scarica; nell'app Android, che non scarica, il telefono chiede dove metterlo.
import { inAndroidApp, tellAndroid } from "./androidApp.js";

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

export async function saveFile(name, blob) {
  if (inAndroidApp()) {
    try { tellAndroid("save", { name, mime: blob.type.split(";")[0], data: await toBase64(blob) }); } catch (err) { console.error("[file] Non salvato:", err); }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 40_000); // l'iPhone prima chiede se scaricarlo
}
