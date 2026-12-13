// Dati del ristorante in un posto solo: pagina, dati per Google (seo.js) e
// modulo di prenotazione leggono da qui. Cambiare un orario o un numero qui
// lo cambia ovunque.

export const SITE = "https://www.masseria-della-piana.it"; // l'hosting reindirizza qui
export const pathOf = (lang) => (lang === "it" ? "/" : `/${lang}.html`);

export const NAME = "Masseria della Piana";
// Ragione sociale e P.IVA dal manuale HACCP (Rev. 2, 19.12.2024): obbligo
// di legge nel sito di un'attività con partita IVA.
export const COMPANY = {
  name: "Fattoria della Piana Coop. Soc. Agricola",
  legalName: "Cooperativa Fattoria della Piana Società Agricola",
  vatID: "01425780804",
  url: "https://fattoriadellapiana.eu/",
  founded: "1930",
};

export const MENU_URL = "https://menu.masseria-della-piana.it/";
export const SHOP_URL = "https://fattoria-della-piana.myshopify.com/";
export const MAPS_URL = "https://www.google.com/maps?cid=4443957360310348267";
export const MAP_EMBED_URL = "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3121.6341358834625!2d15.971639476741545!3d38.51914807180725!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x131513d1c27ef3d9%3A0x3dac1bac9247e9eb!2sMasseria%20della%20Piana!5e0!3m2!1sit!2sit!4v1788370237457!5m2!1sit!2sit";

export const PHONE = "+393481000710";
export const PHONE_LABEL = "+39 348 100 0710";
export const WHATSAPP_NUMBER = "393481000710";
export const whatsappUrl = (text) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

export const ADDRESS = { street: "Contrada Sovereto", postalCode: "89020", locality: "Candidoni", region: "RC", country: "IT" };
export const ADDRESS_LABEL = `${ADDRESS.street}, ${ADDRESS.postalCode} ${ADDRESS.locality} (${ADDRESS.region})`;
export const GEO = { latitude: 38.51934113911269, longitude: 15.974246583930857 };

export const MAX_PEOPLE = 70;
export const QUICK_PEOPLE = [2, 4, 6, 8];

// Servizi: orario di apertura e ultimo orario prenotabile (ogni 15 minuti).
// La cena apre solo se ci sono abbastanza prenotazioni: per questo nei dati
// per Google (seo.js) compare solo il pranzo come orario fisso.
export const SERVICES = {
  lunch: { opens: "12:30", closes: "15:00", lastBooking: "14:30", regular: true },
  dinner: { opens: "20:00", closes: "23:00", lastBooking: "22:30", regular: false },
};

const toMinutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const toHhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export const bookingSlots = ({ opens, lastBooking }) => {
  const out = [];
  for (let m = toMinutes(opens); m <= toMinutes(lastBooking); m += 15) out.push(toHhmm(m));
  return out;
};
export const hoursLabel = ({ opens, closes }) => `${opens} - ${closes}`;

// Lingua della richiesta, scritta per lo staff (il messaggio resta in italiano).
export const STAFF_LANG_NAME = { it: "italiano", en: "inglese", es: "spagnolo", de: "tedesco", fr: "francese" };

export const SOCIALS = [
  { key: "Google", href: "https://share.google/jSPlEA4RyoXxJrFNq", label: "Google", icon: "google-logo" },
  { key: "Tripadvisor", href: "https://www.tripadvisor.com/Restaurant_Review-g2282898-d4770660-Reviews-Masseria_della_Piana-Rosarno_Province_of_Reggio_Calabria_Calabria.html", label: "Tripadvisor", icon: "star" },
  { key: "Instagram", href: "https://www.instagram.com/fattoriadellapiana/", label: "Instagram", icon: "instagram-logo" },
  { key: "Facebook", href: "https://www.facebook.com/FattoriaDellaPiana", label: "Facebook", icon: "facebook-logo" },
];

// Novità in evidenza (serate, offerte, avvisi): le pubblica lo staff dall'app
// del menù (Impostazioni > Novità sul sito) o dall'assistente; la pagina le
// legge all'apertura (src/scripts/news.js) dal Worker dell'assistente, che
// le prende da Firestore e le tiene in cache 5 minuti. Così il browser di chi
// visita non contatta Google (vedi il test "nessuna richiesta a Google").
export const NEWS_URL = "https://automation-bot.automation-bot.workers.dev/api/pubblico/menu/novita";
