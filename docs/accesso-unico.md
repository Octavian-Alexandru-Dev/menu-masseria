# Un solo accesso, password e riassunti

Menù, HACCP e assistente usano gli stessi account ma sono tre siti, e il browser non passa l'accesso da uno all'altro. Lo fa un servizio dell'assistente: come funziona, i codici e **come si accende** sono in `Automation-BOT/docs/account.md`. Qui la parte del menù.

| Cosa | Dove |
|---|---|
| Regole: cosa porta l'indirizzo, quando si chiede «Vuoi entrare come…?» | `src/core/appAccess.js` (l'HACCP ne ha una copia: si cambia qui) |
| Partire, arrivare, uscire da tutte | `src/appAccess.js`, `src/useAppAccess.js`, `src/account/AccessScreens.jsx` |
| Chiamate al servizio | `src/accountData.js` (`VITE_ACCOUNT_URL` lo cambia; in prova `http://localhost:8787`, mai quello vero) |
| Password dimenticata, email personale, «Esci da tutti i dispositivi» | `src/account/`, `src/passwordData.js` |
| Riassunti: testi e consigli | `src/core/emailReports.js`; dati letti da `bot/reports.js` |

- **Dalla cassa niente passaggi**: il suo account è di tutti. Un codice nell'indirizzo lì viene ignorato.
- **Servizio spento o lento** (5 secondi): si apre il collegamento di sempre, con il nome utente già scritto. Nel profilo e in Persone spariscono i pulsanti che non funzionerebbero.
- **Dall'HACCP o dall'assistente aperti per primi**: «Entra con l'account del menù» porta a `?area=staff&collega=haccp`, e si torna di là già dentro.
- **Uscire** da un'app chiude anche le altre aperte così su quel dispositivo.

## Riassunti
Profilo › Riassunti: «La giornata di oggi» (chi vede le prenotazioni) e «Com'è andata la settimana» (chi vede le statistiche). Si leggono subito, si mandano a chi si vuole con «Manda a qualcuno» (WhatsApp compreso) o si ricevono per email all'ora scelta. Ognuno li accende per sé. **Mai nomi, telefoni o note dei clienti.** I consigli sono regole fisse sui numeri (`TIPS`), non previsioni.

WhatsApp automatico non c'è: Meta lo permette solo con modelli approvati e a pagamento. L'email personale si può aggiungere solo quando l'informativa privacy è approvata (`CONTACT_AVAILABLE`, `docs/legale.md`).
