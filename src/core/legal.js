// Condizioni d'uso e informativa privacy del personale: quali documenti ci
// sono, chi deve ancora confermarli e cosa si salva quando lo fa. Logica pura
// (niente Firebase, React o DOM): i testi sono in legalTexts.js, la lettura e
// la scrittura in src/legalData.js, la schermata in src/LegalGate.jsx.
import { LEGAL_DOCUMENTS } from "./legalTexts.js";

// Quello che i testi citano: se manca anche un solo dato non si possono mostrare.
const REQUIRED = ["controller.name", "controller.vatID", "controller.address", "controller.email", "provider.name", "provider.email", "dataRegion"];

const at = (object, path) => path.split(".").reduce((value, key) => value?.[key], object);

export function missingLegalData(config) {
  return REQUIRED.filter((path) => !at(config, path));
}

const PLACEHOLDER = /\[DA DECIDERE/;

/** I documenti con i dati del locale al loro posto: { key, version, title, …, sections: [{ title, text: [] }] }. */
export function legalDocuments(config) {
  return LEGAL_DOCUMENTS.map((d) => ({ ...d, sections: d.sections(config) }));
}

/** Si può chiedere al personale di confermare: testi approvati, dati completi, nessun punto da decidere. */
export function legalReady(config) {
  return Boolean(config?.approvedOn)
    && missingLegalData(config).length === 0
    && !legalDocuments(config).some((d) => PLACEHOLDER.test(legalPlainText(d)));
}

/** Il testo come lo legge la persona: da qui l'impronta salvata con la conferma. */
export function legalPlainText(document) {
  return [document.title, ...document.sections.flatMap((s) => [s.title, ...s.text])].join("\n");
}

export const acceptanceId = (uid, document) => `${uid}_${document.key}_${document.version}`;

/** I documenti che questa persona non ha ancora confermato nella versione di adesso. */
export function pendingDocuments(documents, acceptances) {
  return documents.filter((d) => !acceptances.some((a) => a.document === d.key && a.version === d.version));
}

/** Aveva già confermato una versione precedente: si dice che il testo è cambiato. */
export function isUpdated(document, acceptances) {
  return acceptances.some((a) => a.document === document.key && a.version !== document.version);
}

/** Forma del documento salvato. `serverTime`: l'ora del server di chi scrive. Niente IP né dispositivo: non servono. */
export function buildAcceptance({ uid, name, document, textHash }, serverTime) {
  return { uid, name: name || "", document: document.key, version: document.version, textHash, acceptedAt: serverTime };
}

/** Per l'amministratore: ogni persona con i documenti che le mancano. */
export function acceptanceOverview(staff, documents, acceptances) {
  return staff.map((member) => ({
    member,
    pending: pendingDocuments(documents, acceptances.filter((a) => a.uid === member.uid)),
  }));
}
