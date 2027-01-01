// Novità sul sito (src/core/siteNews.js).
import { normalizeNews, buildNewsDoc, newsStatus, newsOnSite, newsForStaff, newsKindLabel, NEWS_STATUS_LABEL } from "../../src/core/siteNews.js";
import { normalize, dmy } from "../text.js";

// Novità del sito: nomi italiani dello strumento ↔ campi del documento news.
const NEWS_KIND_IN = { serata: "event", offerta: "offer", avviso: "news" };

const NEWS_KIND_OUT = { event: "serata", offer: "offerta", news: "avviso" };

const newsRow = (n, today) => ({
  id: n.id, tipo: NEWS_KIND_OUT[n.kind] || "avviso", titolo: n.title, testo: n.text || "", dataSerata: n.eventDate || null,
  prezzo: n.price || "", dal: n.showFrom || null, al: n.showUntil || null, pubblicata: n.published !== false,
  stato: NEWS_STATUS_LABEL[newsStatus(n, today)],
});

// Solo i campi da mostrare ai clienti (niente autori, niente bozze).
export const newsPublic = (n) => ({
  id: n.id, kind: n.kind, title: n.title, text: n.text || "", eventDate: n.eventDate || null,
  price: n.price || "", showFrom: n.showFrom || null, showUntil: n.showUntil || null, published: true,
});

export const newsTools = {
  async menu_novita_cerca({ testo }, ctx) {
    const all = await ctx.db.query("news");
    const n = normalize(testo);
    const found = n ? all.filter((x) => normalize(`${x.title} ${x.text || ""}`).includes(n)) : all;
    const rows = newsForStaff(found, ctx.clock.today).map((x) => newsRow(x, ctx.clock.today));
    return ctx.ok({ totale: rows.length, sulSitoOra: newsOnSite(all, ctx.clock.today).map((x) => x.title), novita: rows.slice(0, 30) });
  },

  // Una novità per la sezione "In evidenza" della landing: nuova, o (con id)
  // cambiata / tolta dal sito. Stessi controlli e stesso documento di
  // Impostazioni > Novità sul sito (src/core/siteNews.js).
  async menu_novita_prepara({ id, tipo, titolo, testo, data_serata, prezzo, dal, al, pubblicata }, ctx) {
    const today = ctx.clock.today;
    let existing = null;
    let updateTime = null;
    if (id) {
      const got = await ctx.db.get(`news/${id}`, { meta: true });
      existing = got?.doc || null;
      updateTime = got?.updateTime || null;
      if (!existing) throw new ctx.ToolError("NOT_FOUND", "Questa novità non c'è più: cercala di nuovo con menu_novita_cerca.");
    }
    if (tipo != null && !NEWS_KIND_IN[tipo]) throw new ctx.ToolError("INVALID_INPUT", "tipo: serata, offerta o avviso.");
    const pick = (v, old) => (v === undefined ? old : v);
    const input = {
      kind: tipo ? NEWS_KIND_IN[tipo] : existing?.kind || (data_serata ? "event" : "news"),
      title: pick(titolo, existing?.title),
      text: pick(testo, existing?.text),
      eventDate: pick(data_serata, existing?.eventDate),
      price: pick(prezzo, existing?.price),
      showFrom: pick(dal, existing ? existing.showFrom : today),
      showUntil: pick(al, existing?.showUntil),
      published: pick(pubblicata, existing ? existing.published !== false : true),
    };
    const { values, errors } = normalizeNews(input);
    if (errors.length) throw new ctx.ToolError("INVALID_INPUT", errors.join(" "));

    const warnings = [];
    if (values.eventDate && values.eventDate < today) warnings.push(`La data della serata (${dmy(values.eventDate)}) è già passata.`);
    if (values.showUntil && values.showUntil < today) warnings.push("La data di fine è già passata: sul sito non si vedrà.");
    const status = newsStatus(values, today);
    const where = { live: "sul sito da subito", scheduled: `sul sito dal ${dmy(values.showFrom)}`, draft: "non pubblicata (tolta dal sito)", expired: "finita, non si vedrà" }[status];
    const doc = buildNewsDoc(values, { uid: ctx.user.uid, name: ctx.user.name, via: ctx.via, conversationId: ctx.conversationId }, ctx.db.SERVER_TIME);
    const path = existing ? `news/${existing.id}` : `news/${ctx.db.newId()}`;
    // In modifica si riscrivono i campi della novità; chi e quando l'ha
    // creata restano (createdAt fuori dai dati: sarebbe di nuovo l'ora del server).
    const changes = Object.fromEntries(Object.entries(doc).filter(([k]) => k !== "createdAt" && k !== "createdBy"));
    const write = existing
      ? { op: "update", path, fields: Object.keys(changes), data: changes, ifUpdateTime: updateTime }
      : { op: "create", path, data: doc };
    const when = values.eventDate ? ` · ${dmy(values.eventDate)}` : "";
    return ctx.draft({
      summary: `${existing ? "Novità sul sito, modifica" : "Novità sul sito"}: ${newsKindLabel(values.kind)} «${values.title}»${when}${values.price ? ` · ${values.price}` : ""} · ${where}`,
      preview: {
        chiave: existing ? `novita:${existing.id}` : undefined,
        tipo: NEWS_KIND_OUT[values.kind], titolo: values.title, testo: values.text, dataSerata: values.eventDate, prezzo: values.price,
        dal: values.showFrom, al: values.showUntil, pubblicata: values.published,
      },
      warnings,
      writes: [write],
      result: { id: path.split("/")[1] },
    });
  },
};
