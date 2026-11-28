// Foto della landing su Cloudinary (lo stesso account del menù, cartella
// "landing"): Cloudinary sceglie formato (f_auto: AVIF/WebP/JPG) e qualità
// (q_auto) e ridimensiona alla larghezza chiesta. Così su Tophost restano
// solo pochi file leggeri (lo spazio del piano è poco).
// Fonte delle foto: fattoriadellapiana.eu.
export const CLOUD = "https://res.cloudinary.com/u1id4ukz/image/upload";

export const PHOTOS = {
  "biogas": { id: "landing/bzj0gpocc6t3qflbd8tn", width: 723, height: 799 },
  "campi": { id: "landing/eojufepa9kablmorjxgl", width: 1000, height: 666 },
  "caseificio": { id: "landing/pfhy4qdldgt81okmbxvj", width: 2000, height: 1333 },
  "formaggi": { id: "landing/dnj3gargu9zx26siczav", width: 1024, height: 682 },
  "mozzarella": { id: "landing/fqybniqe77i08fheru7i", width: 1000, height: 1502 },
  "piatto-carne": { id: "landing/jbiv57aksjd6qomwnmzt", width: 1200, height: 799 },
  "sala-2": { id: "landing/nc0k4zqinyv4521zaeum", width: 1200, height: 799 },
  "sala": { id: "landing/c8mdlumwusm5yacxoiey", width: 1200, height: 799 },
  "stalla": { id: "landing/sfrolopuduwlo3nodv0b", width: 1000, height: 643 },
};
