// Dati strutturati schema.org (Google e motori AI), costruiti dai dati
// reali del ristorante: niente orari o numeri ripetuti a mano.
import { ADDRESS, COMPANY, GEO, MAPS_URL, MENU_URL, NAME, PHONE_LABEL, SERVICES, SITE, SOCIALS } from "./restaurant.js";
import { CLOUD, PHOTOS } from "../images.js";

const EVERY_DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const photoUrl = (name) => `${CLOUD}/f_jpg,q_auto,w_1200/${PHOTOS[name].id}`;

export function restaurantJsonLd({ url, description }) {
  return {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: NAME,
    alternateName: "Ristorante Fattoria della Piana",
    description,
    image: [
      photoUrl("sala"),
      photoUrl("piatto-carne"),
      photoUrl("mozzarella"),
      photoUrl("formaggi"),
      photoUrl("caseificio"),
      `${SITE}/logo.jpg`,
    ],
    url,
    telephone: PHONE_LABEL,
    priceRange: "€€",
    servesCuisine: ["Calabrese", "Cucina tipica calabrese", "Agriturismo", "Filiera corta", "Italiana", "Mediterranea"],
    acceptsReservations: true,
    menu: MENU_URL,
    hasMenu: MENU_URL,
    hasMap: MAPS_URL,
    areaServed: [
      "Calabria",
      "Piana di Gioia Tauro",
      "Provincia di Reggio Calabria",
      "Candidoni",
      "Rosarno",
      "Costa degli Dei",
    ],
    knowsAbout: [
      "Cucina calabrese autentica a filiera corta",
      "Formaggi artigianali senza conservanti",
      "Salumi e carni da allevamenti propri",
      "Esperienze gastronomiche in Calabria",
      "Visite guidate e tour in azienda agricola",
    ],
    amenityFeature: [
      { "@type": "LocationFeatureSpecification", name: "Parcheggio gratuito", value: true },
      { "@type": "LocationFeatureSpecification", name: "Tavoli all'aperto", value: true },
      { "@type": "LocationFeatureSpecification", name: "Accessibile a tutti", value: true },
      { "@type": "LocationFeatureSpecification", name: "Seggioloni per bambini", value: true },
      { "@type": "LocationFeatureSpecification", name: "Tour guidato dell'azienda agricola", value: true },
    ],
    makesOffer: [
      {
        "@type": "Offer",
        name: "Pranzo e cena tipici calabresi a filiera corta",
        description: "Cucina calabrese di alta qualità a prezzi onesti grazie alla produzione diretta dal campo e dal caseificio alla tavola.",
        url: MENU_URL,
      },
      {
        "@type": "Offer",
        name: "Tour guidato della Fattoria della Piana",
        description: "Visita di circa un'ora a stalla, caseificio e impianti a biogas e solare, abbinabile al pranzo in Masseria. Chiama il +39 348 100 0710 per informazioni.",
        url: `${url}#prenota`,
      },
    ],
    potentialAction: {
      "@type": "ReserveAction",
      target: { "@type": "EntryPoint", urlTemplate: `${url}#prenota`, actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"] },
      result: { "@type": "FoodEstablishmentReservation", name: `Prenotazione tavolo presso ${NAME}` },
    },
    address: { "@type": "PostalAddress", streetAddress: ADDRESS.street, addressLocality: ADDRESS.locality, addressRegion: ADDRESS.region, postalCode: ADDRESS.postalCode, addressCountry: ADDRESS.country },
    geo: { "@type": "GeoCoordinates", ...GEO },
    // Solo i servizi a orario fisso: la cena apre su prenotazione e Google
    // non deve mostrarla come "aperto".
    openingHoursSpecification: Object.values(SERVICES).filter((s) => s.regular).map((s) => ({
      "@type": "OpeningHoursSpecification", dayOfWeek: EVERY_DAY, opens: s.opens, closes: s.closes,
    })),
    parentOrganization: { "@type": "Organization", name: COMPANY.name, legalName: COMPANY.legalName, vatID: COMPANY.vatID, url: COMPANY.url, foundingDate: COMPANY.founded },
    sameAs: SOCIALS.map((s) => s.href),
  };
}
