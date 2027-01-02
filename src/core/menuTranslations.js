// I testi del menù che si possono tradurre, e dove sta ogni traduzione.
// Puro: niente Firebase né React.

// Every text of the menu that has a translation, as [path, Italian text]:
// path is "tagline", "categories.<cat>.name", "categories.<cat>.items.<item>.description"…
// translation: la lingua che si sta correggendo. Un suo testo senza più
// l'italiano (es. la descrizione tolta) resta nell'elenco: i clienti lo vedono.
export function translatableTexts(menu, translation = null) {
  const rows = [];
  const add = (group, path, label, source, multiline = false) => {
    const translated = translation ? getPath(translation, path) : "";
    if ((source || "").trim() || String(translated || "").trim()) rows.push({ group, path, label, source: source || "", multiline });
  };
  add("Locale", "restaurantName", "Nome del ristorante", menu.restaurantName);
  add("Locale", "tagline", "Frase di apertura", menu.tagline);
  add("Locale", "footerNote", "Nota a piè di pagina", menu.footerNote);
  add("Menù", "menuName", "Nome del menù", menu.variant?.name);
  add("Menù", "included", "Cosa comprende", menu.variant?.included);
  menu.categories.forEach((c) => {
    const g = c.name || "Senza nome";
    add(g, `categories.${c.id}.name`, "Nome della categoria", c.name);
    add(g, `categories.${c.id}.subtitle`, "Sottotitolo", c.subtitle);
    c.items.forEach((it) => {
      const base = `categories.${c.id}.items.${it.id}`;
      add(g, `${base}.name`, `${it.name} — nome`, it.name);
      add(g, `${base}.description`, `${it.name} — descrizione`, it.description, true);
      add(g, `${base}.tag`, `${it.name} — etichetta`, it.tag);
      add(g, `${base}.searchTags`, `${it.name} — tag di ricerca`, it.searchTags);
    });
  });
  return rows;
}

export const getPath = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);

export function setPath(obj, path, value) {
  const keys = path.split(".");
  let o = obj;
  keys.slice(0, -1).forEach((k) => { o[k] = o[k] || {}; o = o[k]; });
  o[keys[keys.length - 1]] = value;
}
