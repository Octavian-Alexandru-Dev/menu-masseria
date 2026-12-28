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

  haccpUrl: "https://haccp.masseria-della-piana.it/",
  assistantUrl: "https://automation-bot.automation-bot.workers.dev/",
  tillDownloadUrl: "https://www.masseria-della-piana.it/download/cassa/",

  // Dominio finto dietro ai nomi utente del personale (src/staffUsername.js).
  // MAI cambiarlo con account già creati: non riuscirebbero più a entrare.
  usernameDomain: "staff.masseria.local",
};
