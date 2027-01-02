// Cronologia delle versioni di tutto l'ecosistema (Sala e menù, HACCP,
// Assistente). Un solo file, condiviso fra tutte e tre le app tramite
// coordinamento/copie.mjs: la prima voce di RELEASES definisce la versione
// unica di tutte le app.
//
// Regole di scrittura (controllate dai test):
// - linguaggio chiaro per chi lavora nel locale, senza nomi di file né sigle tecniche;
// - versioni in ordine decrescente (la più recente in cima) in formato X.Y.Z;
// - ogni rilascio ha titolo, sintesi, app coinvolte e cambiamenti raggruppati.
// Puro: niente DOM obbligatorio, React o Firebase.

export const CHANGELOG_APPS = [
  { id: "all", label: "Tutte" },
  { id: "menu", label: "Sala e menù" },
  { id: "haccp", label: "HACCP" },
  { id: "assistente", label: "Assistente" },
];

export const CHANGE_KINDS = {
  novita: "Novità",
  miglioramento: "Miglioramenti",
  correzione: "Correzioni",
};

const APP_IDS = new Set(["menu", "haccp", "assistente"]);
const KIND_IDS = new Set(Object.keys(CHANGE_KINDS));
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS_IT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

export const RELEASES = [
  {
    version: "2.3.0",
    date: "2027-01-02",
    title: "Comandi a voce più precisi e storico del menù",
    summary: "In sala la voce capisce meglio i piatti e passa da sola all'assistente le richieste più lunghe; il menù si può riportare a com'era prima.",
    apps: ["menu", "haccp", "assistente"],
    changes: [
      { kind: "novita", text: "Le richieste a voce che la sala non sa fare da sola passano all'assistente con il tavolo aperto e i piatti già scritti, senza doverle ripetere." },
      { kind: "novita", text: "L'assistente prepara in una sola richiesta la modifica o la disdetta di una prenotazione, sempre da confermare con un tocco." },
      { kind: "novita", text: "Storico del menù: nelle Impostazioni, in Backup, si vedono le ultime 30 versioni e si può tornare a una di prima." },
      { kind: "miglioramento", text: "I comandi a voce riconoscono i piatti anche quando il telefono scrive male il nome, e se il dubbio resta chiedono quale." },
      { kind: "miglioramento", text: "Parlando con l'assistente una breve pausa non chiude più la frase, e se manca un dato lui lo chiede ricordando tutta la richiesta." },
      { kind: "miglioramento", text: "Impostazioni divise in categorie, con la ricerca per trovare subito quella giusta." },
      { kind: "correzione", text: "Le stampe non escono più due volte e una stampa non riuscita si vede sempre." },
      { kind: "correzione", text: "Nell'HACCP la merce o la produzione e il suo lotto si salvano insieme, anche senza rete." },
    ],
  },
  {
    version: "2.2.0",
    date: "2027-01-02",
    title: "Versione unica, novità in app, scontrini e automazioni",
    summary: "Sala, HACCP e Assistente condividono la stessa versione con cronologia dedicata, scontrini personalizzati, studio stampa e automazioni in cassa.",
    apps: ["menu", "haccp", "assistente"],
    changes: [
      { kind: "novita", text: "Nuova sezione «Novità e versioni» in Sala, HACCP e Assistente con tutta la storia degli aggiornamenti in parole semplici." },
      { kind: "novita", text: "Automazioni eseguite direttamente dalla cassa con galleria di ricette pronte e regole personalizzate Quando-Se-Fai." },
      { kind: "novita", text: "Personalizzazione grafica dello scontrino con incisioni, disegni, frasi a sorpresa, codice QR e dedica al tavolo prima della stampa." },
      { kind: "novita", text: "Studio stampa del menù rinnovato con anteprima dei fogli dal vivo prima di stampare o salvare in PDF." },
      { kind: "miglioramento", text: "Sala e menù, HACCP e Assistente sono ora allineati alla stessa versione con filtro rapido per singola app." },
    ],
  },
  {
    version: "2.1.0",
    date: "2027-01-01",
    title: "Tenuta dei dati, comande sicure e affidabilità",
    summary: "Rafforzata la protezione di conti, accessi, stampe e registri anche quando più dispositivi lavorano insieme o senza rete.",
    apps: ["menu", "haccp", "assistente"],
    changes: [
      { kind: "miglioramento", text: "Le modifiche sullo stesso tavolo non si sovrascrivono più quando più persone ordinano insieme." },
      { kind: "miglioramento", text: "In sala i tavoli aperti compaiono subito in cima, sopra le prenotazioni della giornata." },
      { kind: "miglioramento", text: "Pulsante mostra/nascondi password nella schermata di accesso e blocco cassa più resistente ai tentativi errati." },
      { kind: "correzione", text: "Nei report HACCP è sempre incluso anche l'ultimo giorno del periodo scelto e un salvataggio non riuscito mostra un avviso chiaro." },
      { kind: "correzione", text: "Allarmi, promemoria e stampe automatiche non inviano più duplicati e gestiscono meglio i ritardi di rete." },
    ],
  },
  {
    version: "2.0.0",
    date: "2026-12-31",
    title: "Un'app sola, menù offline e panche in sala",
    summary: "Sala, HACCP e Assistente si muovono con la stessa barra e i clienti possono salvare il menù anche senza internet.",
    apps: ["menu", "haccp", "assistente"],
    changes: [
      { kind: "novita", text: "Stessa barra di navigazione tra Sala, HACCP e Assistente: si passa da un'area all'altra e si torna indietro dove si era." },
      { kind: "novita", text: "Menù dei clienti scaricabile in PDF e consultabile sul telefono anche senza connessione." },
      { kind: "novita", text: "Lettura automatica di lotto e scadenza fotografando l'etichetta durante l'accettazione merce." },
      { kind: "novita", text: "Panche agganciabili ai tavoli sulla piantina, tavolo torta e calcolo automatico delle sedie disponibili." },
      { kind: "miglioramento", text: "Riepilogo di ore e costi del lavoro con suddivisione chiara per giornata e mese." },
    ],
  },
  {
    version: "1.5.0",
    date: "2026-12-30",
    title: "Accesso unico, personale e app Android",
    summary: "Si entra una volta sola in tutte le app, con turni del personale, entrata automatica sul Wi-Fi e app Android installabile.",
    apps: ["menu", "haccp", "assistente"],
    changes: [
      { kind: "novita", text: "Un solo accesso tra Sala, HACCP e Assistente, con recupero password tramite email personale e riassunti periodici." },
      { kind: "novita", text: "App Android dedicata del personale con voce, fotocamera, vibrazione e tasto indietro integrati." },
      { kind: "novita", text: "Gestione turni, ore lavorate, permessi personalizzati ed entrata automatica collegandosi al Wi-Fi del locale." },
      { kind: "novita", text: "Sezioni «Segnala» (anche a voce) e «Come va l'app» per raccogliere idee, richieste e problemi reali." },
      { kind: "novita", text: "Video guida disponibili anche alla cassa con voce definitiva." },
      { kind: "miglioramento", text: "Pulizia automatica dei dati dei clienti dopo 30 giorni dalla visita e aggiornamento automatico della giornata dopo mezzanotte in HACCP." },
    ],
  },
  {
    version: "1.4.0",
    date: "2026-12-29",
    title: "Piantina interattiva, più menù e comandi a voce",
    summary: "La sala si gestisce tutta a gesti sulla mappa, con più menù stagionali, stampe programmate e assistente per i clienti.",
    apps: ["menu", "assistente"],
    changes: [
      { kind: "novita", text: "Piantina della sala a gesti: trascinare sposta i tavoli, accostarli li unisce, due tocchi li girano e si segnano sedie, bambini, seggioloni e celiaci." },
      { kind: "novita", text: "Scelta automatica del tavolo per le prenotazioni e funzione «Disponi i tavoli» per organizzare tutto il turno." },
      { kind: "novita", text: "Supporto a più menù (domenica, operai, prezzo fisso) ciascuno con giorni attivi, link e codice QR dedicati." },
      { kind: "novita", text: "Stampe automatiche programmate alla cassa, gestione di più stampanti del locale e comandi a voce in sala." },
      { kind: "novita", text: "Video guida passo-passo sul telefono e assistente automatico per le richieste dei clienti su WhatsApp e telefono." },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-12-13",
    title: "Assistente in ogni schermata e sonde wireless",
    summary: "L'assistente compare direttamente dentro Sala e HACCP, mentre frigo e report diventano ancora più completi.",
    apps: ["menu", "haccp", "assistente"],
    changes: [
      { kind: "novita", text: "Assistente a comparsa in Sala e HACCP: apre tavoli, prende comande, propone abbinamenti, registra controlli e legge le risposte ad alta voce." },
      { kind: "novita", text: "Supporto alle sonde wireless per le temperature dei frigo, con gestione degli allarmi fuori range da parte del personale." },
      { kind: "novita", text: "Report HACCP con riepilogo dei controlli e visto firmato del responsabile su ogni pagina." },
      { kind: "novita", text: "Sezione «Novità sul sito» per pubblicare serate, offerte e avvisi direttamente in evidenza." },
      { kind: "miglioramento", text: "Zoom regolabile su telefono e computer e pulizie ordinate per frequenza giornaliera, settimanale e mensile." },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-11-30",
    title: "Scontrino stato HACCP e allarmi ai responsabili",
    summary: "La cassa stampa lo stato dei registri HACCP e i responsabili ricevono notifiche mirate sui controlli da completare.",
    apps: ["menu", "haccp"],
    changes: [
      { kind: "novita", text: "Stampa dello scontrino con lo stato dei registri HACCP degli ultimi 30 giorni direttamente dalla cassa." },
      { kind: "novita", text: "Notifiche push ai responsabili al mattino e alla sera quando restano controlli o non conformità aperte." },
      { kind: "novita", text: "Modalità installazione e strumenti demo isolati per provare e configurare il locale senza toccare i registri reali." },
    ],
  },
  {
    version: "1.1.0",
    date: "2026-11-28",
    title: "HACCP completo, tracciabilità e primo Assistente",
    summary: "Arrivano tutti i registri del manuale HACCP, la gestione dei lotti e la prima versione dell'Assistente collegato alle app.",
    apps: ["menu", "haccp", "assistente"],
    changes: [
      { kind: "novita", text: "Registri HACCP completi: accettazione merce, cotture, abbattimento, decongelamento, olio, infestanti, non conformità e check-list." },
      { kind: "novita", text: "Gestione lotti, scadenze, ricette, produzioni con stampa etichette e piano HACCP personalizzabile." },
      { kind: "novita", text: "Prima versione dell'Assistente con spazi dedicati per ruolo e conferma sempre guidata prima di salvare." },
      { kind: "miglioramento", text: "Stessi account e stessi temi grafici condivisi tra Sala e HACCP, con sito del locale rinnovato." },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-10-16",
    title: "Programma Cassa e app Sala da telefono",
    summary: "Nascita della cassa dedicata con stampante termica e della prima interfaccia mobile pensata per i camerieri.",
    apps: ["menu"],
    changes: [
      { kind: "novita", text: "Programma Cassa per computer con stampa diretta dei preconti e delle comande in cucina su stampante termica." },
      { kind: "novita", text: "Schermata Sala da telefono ridisegnata con barra in basso, comandi grandi, zoom e gestione del personale dall'app." },
      { kind: "novita", text: "Accesso rapido «Rientra come» con un tocco e blocco cassa protetto da PIN." },
      { kind: "miglioramento", text: "Accesso del personale semplificato tramite nome utente breve invece dell'indirizzo email completo." },
    ],
  },
  {
    version: "0.4.0",
    date: "2026-09-13",
    title: "Statistiche vendite e primi registri HACCP",
    summary: "Arrivano i numeri di vendita con margini, il calendario prenotazioni e il primo prototipo di HACCP Control.",
    apps: ["menu", "haccp"],
    changes: [
      { kind: "novita", text: "Dashboard statistiche con incassi, piatti venduti, storico comande e calcolo del margine sui piatti." },
      { kind: "novita", text: "Calendario panoramico delle prenotazioni con agenda continua." },
      { kind: "novita", text: "Prima versione di HACCP Control per registrare temperature dei frigo e pulizie quotidiane." },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-09-06",
    title: "Prime comande ai tavoli e prenotazioni",
    summary: "Dall'app del menù si iniziano a gestire anche tavoli, preconti e agenda delle prenotazioni.",
    apps: ["menu"],
    changes: [
      { kind: "novita", text: "Apertura tavoli, invio comande e stampa del preconto direttamente dall'area riservata." },
      { kind: "novita", text: "Gestione delle prenotazioni dei tavoli e riordino rapido di categorie e piatti." },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-09-03",
    title: "Traduzioni del menù, PDF e sito pubblico",
    summary: "Il menù diventa multilingua, esportabile in PDF e collegato alla pagina web della Masseria.",
    apps: ["menu"],
    changes: [
      { kind: "novita", text: "Traduzioni automatiche del menù in più lingue, esportazione in PDF e salvataggio di backup." },
      { kind: "novita", text: "Pagina principale pubblica del ristorante con navigazione rapida tra le categorie." },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-08-27",
    title: "Primo menù digitale",
    summary: "Prima pubblicazione del menù digitale della Masseria della Piana.",
    apps: ["menu"],
    changes: [
      { kind: "novita", text: "Consultazione online del menù con categorie, descrizioni, foto dei piatti e collegamenti a recensioni e social." },
    ],
  },
];

export const ECOSYSTEM_VERSION = RELEASES[0].version;

export const latestRelease = () => RELEASES[0];

export function releasesFor(app = "all") {
  if (!app || app === "all") return RELEASES;
  return RELEASES.filter((r) => Array.isArray(r.apps) && r.apps.includes(app));
}

export function appLabel(id) {
  return CHANGELOG_APPS.find((a) => a.id === id)?.label || id;
}

export function formatReleaseDate(iso) {
  if (!DATE_RE.test(iso || "")) return iso || "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS_IT[m - 1] || m} ${y}`;
}

export function compareSemver(a, b) {
  const ma = SEMVER_RE.exec(String(a || ""));
  const mb = SEMVER_RE.exec(String(b || ""));
  if (!ma || !mb) return 0;
  for (let i = 1; i <= 3; i++) {
    const diff = Number(ma[i]) - Number(mb[i]);
    if (diff !== 0) return diff;
  }
  return 0;
}

export const hasUnreadRelease = (seenVersion) => Boolean(ECOSYSTEM_VERSION) && seenVersion !== ECOSYSTEM_VERSION;

export function readSeenVersion(storageKey = "mdp.changelog.seen") {
  try { return typeof localStorage !== "undefined" ? localStorage.getItem(storageKey) || "" : ""; } catch { return ""; }
}

export function markVersionSeen(storageKey = "mdp.changelog.seen", version = ECOSYSTEM_VERSION) {
  try { if (typeof localStorage !== "undefined") localStorage.setItem(storageKey, version); } catch { /* ok */ }
}

/** Verifica forma e leggibilità della cronologia. [] = tutto in ordine. */
export function validateReleases(list = RELEASES) {
  const errors = [];
  if (!Array.isArray(list) || list.length === 0) return ["serve almeno una versione"];
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const tag = r?.version || `#${i}`;
    if (!SEMVER_RE.test(r?.version || "")) errors.push(`${tag}: versione non valida (usa X.Y.Z)`);
    if (seen.has(r?.version)) errors.push(`${tag}: versione duplicata`);
    seen.add(r?.version);
    if (i > 0 && SEMVER_RE.test(r?.version || "") && SEMVER_RE.test(list[i - 1]?.version || "")) {
      if (compareSemver(list[i - 1].version, r.version) <= 0) errors.push(`${tag}: deve stare dopo una versione più alta`);
    }
    if (!DATE_RE.test(r?.date || "")) errors.push(`${tag}: data non valida (usa AAAA-MM-GG)`);
    if (!r?.title || r.title.length > 70) errors.push(`${tag}: titolo obbligatorio (max 70 caratteri)`);
    if (!r?.summary || r.summary.length > 180) errors.push(`${tag}: sintesi obbligatoria (max 180 caratteri)`);
    if (!Array.isArray(r?.apps) || r.apps.length === 0 || r.apps.some((a) => !APP_IDS.has(a))) errors.push(`${tag}: app non valide`);
    if (!Array.isArray(r?.changes) || r.changes.length === 0) errors.push(`${tag}: serve almeno un cambiamento`);
    else {
      for (const c of r.changes) {
        if (!KIND_IDS.has(c?.kind)) errors.push(`${tag}: tipo cambiamento non valido (${c?.kind})`);
        if (!c?.text || c.text.length > 180) errors.push(`${tag}: testo cambiamento mancante o troppo lungo`);
      }
    }
  }
  return errors;
}
