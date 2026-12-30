// I video della guida: quali sono, chi li vede e quali mancano. Logica pura:
// il progresso lo legge e lo scrive src/tutorialsData.js, la schermata è
// src/TutorialGuide.jsx, i video li registra `npm run tutorials`
// (demo/tutorials/, docs/tutorial.md) in public/tutorial/{dispositivo}/{numero}-{id}.*
//
// Ogni video c'è in due versioni, girate sulla schermata vera di quel
// dispositivo: "phone" (telefono e tablet) e "till" (cassa).
//
// Un video nuovo è una voce qui (nell'ordine in cui conviene guardarli) più il
// suo copione in demo/tutorials/scripts.js. `audience`: "staff" tutti, "admin"
// proprietario e amministratori. `screen`: la schermata di cui parla, per
// proporlo a chi apre la guida da lì. `icon`: nome dell'icona, la stessa del
// pulsante dell'app (chi non legge riconosce quella). `version`: si aumenta
// quando il video cambia tanto da doverlo rivedere. `paused`: mostra una strada
// che nell'app non c'è più; non si vede finché non è rifatto.
export const DEVICES = ["phone", "till"];

export const TUTORIALS = [
  { id: "giro", version: 1, audience: "staff", icon: "app", title: "Cosa c'è nell'app", description: "I pulsanti e i colori" },
  { id: "comanda", version: 1, audience: "staff", screen: "floor", icon: "dishes", title: "Aprire un tavolo e ordinare", description: "Tavolo, persone, piatti, invio in cucina" },
  { id: "modifiche", version: 1, audience: "staff", screen: "order", icon: "edit", title: "Cambiare un piatto", description: "Quantità, note e sconti" },
  { id: "conto", version: 1, audience: "staff", icon: "bill", title: "Il conto", description: "Stampare il preconto e chiudere il tavolo" },
  { id: "prenotazioni", version: 1, audience: "staff", screen: "reservations", icon: "calendar", title: "Le prenotazioni", description: "Scriverne una e far sedere chi arriva" },
  { id: "piantina", version: 1, audience: "staff", icon: "move", title: "Spostare e unire i tavoli", description: "Trascinare con il dito, e tornare indietro" },
  { id: "note-sala", version: 1, audience: "staff", icon: "note", title: "Un messaggio ai colleghi", description: "Lo vedono tutti, sui telefoni e alla cassa" },
  { id: "menu", version: 1, audience: "admin", screen: "menu", icon: "menu", title: "Cambiare il menù", description: "Prezzo, e piatti finiti" },
  { id: "personale", version: 1, audience: "admin", icon: "person", title: "Far entrare un collega", description: "Nome utente e password" },
];

export function tutorialsFor({ isAdmin }) {
  return TUTORIALS.filter((v) => !v.paused && (v.audience === "staff" || isAdmin));
}

/** Nome dei file di un video: il numero è il posto in TUTORIALS, così anche in una cartella stanno nell'ordine in cui si guardano ("01-giro"). */
export const tutorialFileName = ({ id }) => `${String(TUTORIALS.findIndex((v) => v.id === id) + 1).padStart(2, "0")}-${id}`;

export function tutorialFiles(video, device) {
  const base = `/tutorial/${device}/${tutorialFileName(video)}`;
  return { video: `${base}.mp4`, captions: `${base}.vtt`, poster: `${base}.jpg` };
}

/** Gli indirizzi del video, dal primo da provare. elsewhere: dove sta la copia da cui si scarica di solito, o vuoto. */
export function videoSources(video, device, elsewhere) {
  const here = tutorialFiles(video, device).video;
  return elsewhere ? [`${elsewhere.replace(/\/$/, "")}${here}`, here] : [here];
}

/** seen: { [id]: versione vista }. */
export const isSeen = (video, seen) => (seen?.[video.id] || 0) >= video.version;

export const nextTutorial = (videos, seen) => videos.find((v) => !isSeen(v, seen)) || null;

/** Il video da proporre: quello della schermata da cui si apre la guida, se no il primo non visto. */
export const suggestedTutorial = (videos, seen, screen = null) => (screen && videos.find((v) => v.screen === screen)) || nextTutorial(videos, seen);

/** La guida si apre da sola una volta, a chi non l'ha mai chiusa. progress null = non ancora letto. */
export const shouldWelcome = (progress) => progress !== null && !progress.welcomed;

/** "seen" | "outdated" (visto prima che cambiasse) | "todo". */
export function videoStatus(video, seen) {
  if (isSeen(video, seen)) return "seen";
  return seen?.[video.id] != null ? "outdated" : "todo";
}

/**
 * Per chi amministra: a che punto è ogni persona con i video del suo ruolo.
 * `informed`: ha confermato l'informativa che lo spiega; prima, il suo
 * progresso non si mostra. `progress`: { [uid]: { seen } }.
 */
export function trainingOverview({ staff, progress, isInformed, isAdmin }) {
  return staff.map((member) => {
    if (!isInformed(member)) return { member, informed: false, videos: [], done: 0 };
    const videos = tutorialsFor({ isAdmin: isAdmin(member) }).map((video) => ({ video, status: videoStatus(video, progress[member.uid]?.seen) }));
    return { member, informed: true, videos, done: videos.filter((v) => v.status === "seen").length };
  });
}
