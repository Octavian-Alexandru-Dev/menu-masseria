// Tutto ciò che è di QUESTO ristorante e serve prima di leggere il menù:
// indirizzi e dati per i motori di ricerca. Per un altro locale si cambiano
// questo file, il logo e le icone in public/ (con staff.webmanifest, robots.txt
// e sitemap.xml) e le variabili in .env; nome, testi, coperto, orari e sala si
// cambiano dall'app. Nel resto del codice niente nomi né indirizzi del locale.
export default {
  name: "Masseria della Piana",
  logoName: "Fattoria della Piana", // la scritta nel logo; sugli scontrini se il menù non ha un nome
  description: "Menù digitale della Masseria della Piana: piatti, prezzi e categorie sempre aggiornati, consultabili da smartphone senza scaricare app.",
  url: "https://menu.masseria-della-piana.it/",
  address: {
    streetAddress: "Contrada Sovereto",
    addressLocality: "Candidoni",
    addressRegion: "RC",
    postalCode: "89020",
    addressCountry: "IT",
  },
  sameAs: [
    "https://www.instagram.com/fattoriadellapiana/",
    "https://www.facebook.com/FattoriaDellaPiana",
    "https://fattoria-della-piana.myshopify.com/",
  ],

  // L'HACCP sta sul suo sito e, per il personale, anche dentro questo: stesso
  // indirizzo, quindi un accesso solo (src/haccpLink.js). null = solo sul suo sito.
  haccpUrl: "https://haccp.masseria-della-piana.it/",
  haccpPath: "/haccp/",
  assistantUrl: "https://automation-bot.automation-bot.workers.dev/",
  // Da dove si scaricano i video della guida (docs/tutorial.md); "" = da questo sito.
  tutorialVideoUrl: "https://automation-bot.automation-bot.workers.dev/media/menu",
  tillDownloadUrl: "https://www.masseria-della-piana.it/download/cassa/",

  // L'app Android del personale (android/, docs/app-android.md). L'app legge da
  // qui anche gli indirizzi, il titolo e l'icona (public/staff-icon-512.png).
  // applicationId: MAI cambiarlo dopo la prima installazione, per il telefono
  // sarebbe un'altra app.
  androidApp: {
    applicationId: "it.fattoriadellapiana.sala",
    name: "Masseria",
    repo: "Octavian-Alexandru-Dev/menu-masseria", // dove sta l'APK: la release con questo tag
    releaseTag: "app-android",
    fileName: "sala.apk",
  },

  // Dominio finto dietro ai nomi utente del personale (src/staffUsername.js).
  // MAI cambiarlo con account già creati: non riuscirebbero più a entrare.
  usernameDomain: "staff.masseria.local",

  // Interruttori delle funzioni (src/core/features.js): true = accesa per tutti.
  // Per provarne una senza accenderla: VITE_FEATURES=guidePhone npm run dev
  // (più nomi separati da virgole, o "all").
  features: {
    guidePhone: true, // video della guida sul telefono: «Guida» e benvenuto al primo accesso
    googleLogin: false, // «Entra con Google»: prima si attiva Google in Firebase (docs/accesso-unico.md)
    guideTill: true, // video della guida alla cassa: «Guida» nella barra in alto
  },

  // Condizioni d'uso e informativa privacy del personale (src/core/legal.js,
  // decisioni ancora aperte in docs/legale.md). Finché `approvedOn` è null o
  // manca un dato, sul sito vero non viene chiesto niente a nessuno: si vedono
  // solo in locale (emulatore), segnate come bozza.
  legal: {
    approvedOn: null, // "AAAA-MM-GG": il giorno in cui i testi sono stati approvati
    controller: { // titolare del trattamento: chi gestisce il ristorante
      name: "Cooperativa Fattoria della Piana Società Agricola",
      vatID: "01425780804",
      address: "Contrada Sovereto snc, 89020 Candidoni (RC)", // sede legale (registro IVA europeo): da confermare con una visura
      email: "fattoriadellapiana@pec.it", // a chi scrivere per la privacy: la PEC della loro informativa
    },
    provider: { name: null, email: null }, // chi fornisce l'app
    dataRegion: "Stati Uniti", // nam5; dove sta il database (Firebase Console > Firestore > Località)
  },
};
