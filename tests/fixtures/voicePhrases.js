// Frasi di sala per misurare i comandi a voce: cosa si è detto, cosa scrive il
// telefono (spesso storpiato) e cosa deve succedere. Le usano
// tests/voice-understanding.spec.js e scripts/misura-voce.js (prima e dopo).
//   expect: le righe da aggiungere · "chiede" = mostra i piatti simili ·
//   "assistant" = passa la frase intera all'assistente · altrimenti il tipo di comando.
export const MENU_NAMES = [
  "Antipasto della Masseria", "Bruschetta", "'Nduja e crostini", "Caprese", "Orecchiette alle cime di rapa", "Tonnarelli cacio e pepe",
  "Paccheri allo scoglio", "Carbonara", "Amatriciana", "Fileja alla silana", "Tagliata di manzo", "Bistecca alla griglia", "Grigliata mista",
  "Margherita", "Diavola", "Quattro Stagioni", "4 Formaggi", "Patatine fritte", "Insalata mista", "Tiramisù", "Cannolo siciliano", "Tartufo di Pizzo",
  "Coca Cola", "Acqua naturale", "Acqua frizzante", "Birra media", "Gaglioppo", "Greco di Bianco", "Cirò rosso", "Vino rosso della casa", "Caffè", "Amaro del Capo",
];
export const OPEN_TABLES = [{ id: "o5", tableNumber: 5 }, { id: "o7", tableNumber: 7 }];

export const PHRASES = [
  // Semplici, capite bene dal telefono
  { said: "due margherite e una coca cola", expect: "2 Margherita, 1 Coca Cola" },
  { said: "tre quattro stagioni senza funghi", expect: "3 Quattro Stagioni (senza funghi)" },
  { said: "una tagliata al sangue al tavolo cinque", expect: "1 Tagliata di manzo (al sangue)", table: "o5" },
  { said: "apri il tavolo sette", expect: "open" },
  { said: "invia la comanda", expect: "send" },
  // Parole storpiate dal telefono
  { said: "due cacio e pepe", heard: "due caccio e pepe", expect: "2 Tonnarelli cacio e pepe" },
  { said: "tre paccheri allo scoglio", heard: "tre pacheri allo scoglio", expect: "3 Paccheri allo scoglio" },
  { said: "un'amatriciana", heard: "una matriciana", expect: "1 Amatriciana" },
  { said: "due tiramisù", heard: "due tira mi su", expect: "2 Tiramisù" },
  { said: "una 'nduja e crostini", heard: "una induia e crostini", expect: "1 'Nduja e crostini" },
  { said: "due gaglioppo", heard: "due galioppo", expect: "2 Gaglioppo" },
  { said: "un Cirò rosso", heard: "un ciro rosso", expect: "1 Cirò rosso" },
  { said: "due fileja alla silana", heard: "due filea alla silana", expect: "2 Fileja alla silana" },
  { said: "un cannolo siciliano", heard: "un canolo siciliano", expect: "1 Cannolo siciliano" },
  { said: "due orecchiette", heard: "due orecchietti", expect: "2 Orecchiette alle cime di rapa" },
  { said: "una bruschetta", heard: "una brusketta", expect: "1 Bruschetta" },
  { said: "due gaglioppo", heard: "due galoppo", expect: "2 Gaglioppo" },
  // La prima ipotesi è sbagliata, una delle altre è giusta
  { said: "due diavola", heard: "due di avola", others: ["due diavola", "due di aiuola"], expect: "2 Diavola" },
  { said: "una carbonara e due caffè", heard: "una carbon ara e due che fé", others: ["una carbonara e due caffè"], expect: "1 Carbonara, 2 Caffè" },
  // In due tempi: il telefono ripete ciò che ha già scritto
  { said: "due margherite, e una birra media", repeated: ["due", "due margherite", "due margherite e una birra media"], expect: "2 Margherita, 1 Birra media" },
  // Complesse: serve l'assistente, e niente deve finire nella comanda per sbaglio
  { said: "sposta i Rossi alle ventuno e aggiungi due persone", expect: "assistant" },
  { said: "prenota Bianchi domani alle venti per quattro persone", expect: "assistant" },
  { said: "togli una margherita dal tavolo cinque", expect: "assistant" },
  { said: "due margherite al tavolo cinque e tre birre medie al tavolo sette", expect: "assistant" },
  { said: "quanto abbiamo incassato ieri sera", expect: "assistant" },
  { said: "apri un tavolo Verdi per sei con due acque frizzanti e tre margherite", expect: "assistant" },
  { said: "la tagliata è finita e il cannolo è tornato", expect: "assistant" },
  { said: "fai il dieci per cento di sconto sulla tagliata del tavolo cinque", expect: "assistant" },
  { said: "chi ha prenotato stasera e a che tavolo li metto", expect: "assistant" },
  { said: "frigo bibite tre gradi e cella carni due", expect: "assistant" },
  { said: "una carbonara per il signore che è allergico alle uova cosa gli propongo", expect: "assistant" },
  // Rumore: meglio dire che non si è capito
  { said: "ehm", expect: "unknown" },
];

// Seconda serie, scritta dopo e mai usata per regolare le soglie.
export const CONTROL = [
  { heard: "tre tonarelli caco e pepe", expect: "3 Tonnarelli cacio e pepe" },
  { heard: "una tagliata di manso", expect: "1 Tagliata di manzo" },
  { heard: "due grigliate miste e una insalata mista", expect: "2 Grigliata mista, 1 Insalata mista" },
  { heard: "un tar tufo di pizzo", expect: "1 Tartufo di Pizzo" },
  { heard: "due antipasti della masseria", expect: "2 Antipasto della Masseria" },
  { heard: "due ma rgherite", expect: "2 Margherita" },
  { heard: "un amaro del capo e due caffe", expect: "1 Amaro del Capo, 2 Caffè" },
  { heard: "una bistecca senza sale", expect: "1 Bistecca alla griglia (senza sale)" },
  { heard: "due acque", expect: "chiede" },
  { heard: "metti i Rossi al tavolo sette invece che al cinque", expect: "assistant" },
  { heard: "cambia il gaglioppo con un greco di bianco", expect: "assistant" },
  { heard: "che vino mi consigli con la bistecca", expect: "assistant" },
  { heard: "ho pulito l'affettatrice e buttato il lotto di mozzarella", expect: "assistant" },
  { heard: "disdici la prenotazione dei Verdi", expect: "assistant" },
];
// Cose che non sono nel menù: mai aggiunte al loro posto un piatto simile.
export const NOT_ON_MENU = [
  "lasagne", "spaghetti", "gnocchi", "sprite", "fanta", "limoncello", "prosecco", "parmigiana", "risotto", "calamari", "panna cotta", "birra piccola",
  "vino bianco della casa", "acqua tonica", "crocchette", "melanzane", "focaccia", "pennette", "cannelloni", "tagliatelle", "capricciosa", "marinara", "salsiccia", "gelato",
];
