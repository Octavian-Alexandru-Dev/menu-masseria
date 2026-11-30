// Dati strutturati schema.org (risultati locali di Google), costruiti dai
// dati del ristorante: niente orari o numeri ripetuti a mano.
import { ADDRESS, COMPANY, GEO, MAPS_URL, MENU_URL, NAME, PHONE_LABEL, SERVICES, SITE, SOCIALS } from "./restaurant.js";

const EVERY_DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function restaurantJsonLd({ url, description }) {
  return {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: NAME,
    description,
    image: [`${SITE}/logo.jpg`],
    url,
    telephone: PHONE_LABEL,
    servesCuisine: ["Calabrese", "Italiana", "Mediterranea"],
    acceptsReservations: true,
    menu: MENU_URL,
    hasMap: MAPS_URL,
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
