// Il testo di un PDF fatto da src/menuPdf.js, pagina per pagina: righe nell'ordine in cui sono scritte.
import { inflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";

export async function readPdf(bytes) {
  const pdf = await PDFDocument.load(bytes);
  const pages = pdf.getPages().map((page) => {
    const { Contents } = page.node.normalizedEntries();
    return Contents.asArray().map((ref) => pdf.context.lookup(ref)).flatMap((stream) => {
      const code = inflateSync(stream.getContents()).toString("latin1");
      return [...code.matchAll(/<([0-9A-F]+)> Tj/g)].map((m) => new TextDecoder("windows-1252").decode(Buffer.from(m[1], "hex")));
    });
  });
  return { title: pdf.getTitle(), pages, lines: pages.flat() };
}
