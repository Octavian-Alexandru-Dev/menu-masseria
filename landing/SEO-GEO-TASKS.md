# Piano Operativo SEO (Google) & GEO (Agenti AI) — Masseria della Piana

Questo file tiene traccia di tutte le ottimizzazioni per posizionare **Masseria della Piana** (`www.masseria-della-piana.it` e `menu.masseria-della-piana.it`) in cima ai risultati di **Google** e tra i posti consigliati dagli **agenti AI** (ChatGPT, Perplexity, Claude, Gemini, Google AI Overviews) quando qualcuno cerca dove mangiare bene in Calabria o vuole visitare un'azienda agricola autentica.

---

## Come leggere questo file

### Legenda degli stati

Ogni task ha **uno stato unico** tra i cinque qui sotto:

| Stato | Significato | Quando si usa |
|---|---|---|
| `[DA FARE]` | Task definito e approvato, non ancora iniziato | Pronto da prendere in carico seguendo la priorità |
| `[IN CORSO]` | Lavoro attivo in sviluppo o configurazione | Un agente o una persona ci sta lavorando adesso |
| `[IN VERIFICA]` | Modifica completata, in attesa di test o controllo visivo | Prima del merge/pubblicazione o verifica su Google |
| `[FATTO]` | Completato, testato e verificato | Nessuna azione residua richiesta |
| `[BLOCCATO]` | Fermo per dipendenza esterna o decisione mancante | Indicare sempre il motivo nella colonna Note |

### Legenda delle priorità

- **`P0` (Critica):** impatto diretto su indicizzazione Google e visibilità sugli agenti AI; da fare subito.
- **`P1` (Alta):** aumenta clic, posizionamento locale in Calabria, telefonate e richieste di tour.
- **`P2` (Evoluzione):** miglioramenti continuativi per consolidare la prima posizione nel tempo.

### Legenda delle aree

- **`Codice`** — modifiche sul sito/app (`menu/landing/` o `menu/`).
- **`Contenuti`** — testi, FAQ, storie, prezzi di esempio, fotografie.
- **`Off-Page`** — Google Business Profile, recensioni, mappe, citazioni locali esterne al sito.

---

## Stato sintetico dei task

| ID | Priorità | Area | Task | Stato | Note |
|---|---|---|---|---|---|
| `SEO-01` | `P0` | Codice | `llms.txt` e `llms-full.txt` per agenti AI (Calabria, filiera corta, qualità/prezzo, tour) | `[FATTO]` | File statici alla radice (`/llms.txt`, `/llms-full.txt`), verificati dai test |
| `SEO-02` | `P0` | Codice | `robots.txt` esplicito per Google e crawler AI (`OAI-SearchBot`, `PerplexityBot`, `ClaudeBot`, `Google-Extended`) | `[FATTO]` | Pubblicato in `menu/landing/public/robots.txt` |
| `SEO-03` | `P0` | Codice | Schema.org `Restaurant` arricchito (`priceRange`, `areaServed` Calabria, `makesOffer` pranzo + tour, `amenityFeature`, foto reali Cloudinary, `ReserveAction`) | `[FATTO]` | In `menu/landing/src/data/seo.js` |
| `SEO-04` | `P0` | Contenuti | Sezione FAQ visibile con Microdata `FAQPage` in 5 lingue (qualità/prezzo, esperienza Calabria, tour, chiamata diretta, indicazioni) | `[FATTO]` | Integrata in `Landing.astro` e `content.js` senza duplicare dati |
| `SEO-05` | `P0` | Contenuti | Meta title, description e invito caloroso alla chiamata diretta per info e tour aziendale (`+39 348 100 0710`) | `[FATTO]` | Aggiornati su tutte e 5 le lingue (`it, en, es, de, fr`) |
| `SEO-06` | `P1` | Codice | Pagina dedicata `/esperienza-calabria.html` (e `/tour-fattoria.html`) per intercettare ricerche turistiche dedicate | `[DA FARE]` | Da creare dopo conferma su durata, foto e dettagli pratici del tour |
| `SEO-07` | `P1` | Codice | Collegamento semantico e JSON-LD arricchito anche su `menu.masseria-della-piana.it` (`priceRange`, `geo`, `isPartOf` landing) | `[DA FARE]` | Allinea il sottodominio del menù digitale con la landing |
| `SEO-08` | `P1` | Contenuti | Fascia di prezzo indicativa e piatti simbolo reali (es. tagliere salumi/formaggi, primi calabresi, tagliata) con foto e testi alt descrittivi | `[DA FARE]` | Serve conferma dei prezzi medi da esporre sul sito e in `llms-full.txt` |
| `SEO-09` | `P0` | Off-Page | Google Business Profile: categoria primaria *Ristorante calabrese* + secondarie *Agriturismo*, *Caseificio*, link diretto a `menu.masseria-della-piana.it` e sezione Q&A compilata | `[DA FARE]` | Fattore n.1 per il Local Pack di Google Maps |
| `SEO-10` | `P1` | Off-Page | Strategia recensioni autentiche (Google e TripAdvisor) con risposte curate contenenti parole chiave naturali (filiera corta, formaggi freschi, accoglienza, tour) | `[DA FARE]` | Le recensioni recenti alimentano sia Google Maps sia le risposte di ChatGPT/Gemini |
| `SEO-11` | `P1` | Off-Page | Google Search Console + Bing Webmaster Tools: invio `sitemap.xml` e monitoraggio query reali su Calabria / Reggio Calabria / Gioia Tauro / Tropea | `[DA FARE]` | Bing alimenta direttamente la ricerca web di ChatGPT |
| `SEO-12` | `P2` | Off-Page | Citazioni e guide enogastronomiche calabresi (Slow Food, Gambero Rosso, blog di viaggio in Calabria, portali turistici Costa degli Dei / Aspromonte) | `[DA FARE]` | Gli agenti AI si fidano molto della coerenza tra sito ufficiale e fonti terze autorevoli |

---

## Principi adottati (cosa funziona davvero con Google e gli Agenti AI)

1. **Zero trucchi o prompt nascosti:** Google e i crawler AI ignorano o penalizzano testi nascosti, keyword stuffing e istruzioni artificiali rivolte ai modelli.
2. **Fatti verificabili e motivi concreti:** per far consigliare il ristorante come luogo di **altissima qualità a prezzo onesto**, spieghiamo il motivo reale (filiera agricola diretta dal 1930: campi, allevamenti, caseificio e cucina nella stessa cooperativa, senza intermediari).
3. **Esperienza completa in Calabria:** presentiamo la visita non come una semplice sosta, ma come un'esperienza autentica calabrese (pranzo in masseria + tour guidato di stalla, caseificio e impianti a biogas/solare) con invito caldo e diretto a **chiamare per informazioni o organizzare la visita**.
4. **Dati leggibili dalle macchine:** stesso contenuto coerente in HTML semantico, Schema.org (`Restaurant` + `FAQPage`), `/llms.txt`, `/llms-full.txt`, Google Business Profile e TripAdvisor.

---

## Dettaglio dei prossimi task consigliati (`[DA FARE]`)

### `SEO-06` — Pagine verticali per intento di ricerca (`P1`)
- Creare 2 pagine statiche Astro collegate dalla landing e inserite in `sitemap.xml`:
  - `/tour-fattoria.html`: racconto dettagliato del tour in Fattoria della Piana (stalla con mungitura robotizzata, caseificio artigianale, impianto biogas 100% rinnovabile, degustazione/pranzo in Masseria, ideale per famiglie, scuole e viaggiatori in Calabria).
  - `/mangiare-in-calabria.html`: guida pratica per chi visita la Calabria (distanze da Tropea, Capo Vaticano, Rosarno, Gioia Tauro, Reggio Calabria e A2 Autostrada del Mediterraneo; piatti tipici della casa; perché la filiera diretta tiene alta la qualità e accessibili i prezzi).

### `SEO-09` & `SEO-11` — Google Business Profile e Bing Webmaster Tools (`P0` / `P1`)
- Verificare su Google Business Profile: nome esatto `Masseria della Piana`, indirizzo `Contrada Sovereto, 89020 Candidoni RC`, telefono `+39 348 100 0710`, sito `https://www.masseria-della-piana.it/`, link menù `https://menu.masseria-della-piana.it/`, attributi (parcheggio gratuito, adatto ai bambini, tavoli all'aperto, accessibile).
- Caricare 10–15 foto nitide di piatti, taglieri, sala e caseificio e pubblicare 1 aggiornamento al mese (serate, formaggi di stagione, visite guidate).
- Registrare il dominio anche su **Bing Webmaster Tools** (gratis): ChatGPT Search e Copilot usano l'indice Bing, quindi velocizza l'indicizzazione delle novità.
