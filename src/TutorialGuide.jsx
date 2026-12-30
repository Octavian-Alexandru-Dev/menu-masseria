// La video guida: brevi video con voce, sottotitoli e tocchi in evidenza
// (core/tutorials.js), con il pulsante «Guida» sempre in vista: sul telefono in
// alto e dentro ogni tavolo, alla cassa nella barra in alto. Si apre sopra
// quello che si sta facendo e chiudendola si torna lì. Sul telefono si apre da
// sola al primo accesso (`welcome`).
//
// Si deve poter usare senza leggere: riquadri grandi con il numero e la stessa
// icona dei pulsanti dell'app, il video adatto a quella schermata per primo.
import React, { useEffect, useRef, useState } from "react";
import { Play, Check, ArrowRight, List, RotateCcw, CirclePlay, LayoutGrid, Utensils, Pencil, Receipt, CalendarDays, Move, StickyNote, BookOpen, UserPlus } from "lucide-react";
import { FONT, STATUS, TOUCH, TillButton, SidePanel, Notice } from "./TillUi";
import { PanelHeader } from "./settings/SettingsUi";
import { isSeen, suggestedTutorial, tutorialFiles } from "./core/tutorials";
import { tutorialVideoSources } from "./tutorialVideos";
import { DOCUMENTS } from "./legalData";

const SEEN_AT = 0.9; // quasi alla fine vale come visto
const ICONS = { app: LayoutGrid, dishes: Utensils, edit: Pencil, bill: Receipt, calendar: CalendarDays, move: Move, note: StickyNote, menu: BookOpen, person: UserPlus };

/** «Guida», dello stesso aspetto degli altri pulsanti con icona ed etichetta sotto. */
export function GuideButton({ t, onClick, height = 52 }) {
  return (
    <button type="button" className="mdp-btn" onClick={onClick} style={{
      minWidth: 56, height, borderRadius: 12, border: `1.5px solid ${t.line}`, background: t.card, color: t.ink, display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", gap: 2, fontSize: 12, fontWeight: 700, fontFamily: FONT, cursor: "pointer", flexShrink: 0,
    }}>
      <CirclePlay size={22} aria-hidden="true" />Guida
    </button>
  );
}

function VideoTile({ t, video, number, seen, suggested, onClick }) {
  const Icon = ICONS[video.icon] || Play;
  return (
    <button type="button" onClick={onClick} className="mdp-btn" style={{
      display: "flex", flexDirection: "column", minWidth: 0, padding: 10, borderRadius: 16, textAlign: "left", cursor: "pointer", fontFamily: FONT,
      border: `${suggested ? 3 : 1.5}px solid ${suggested ? t.primary : t.line}`, background: t.card, color: t.ink,
    }}>
      <span style={{ position: "relative", height: 116, width: "100%", borderRadius: 12, background: `${t.primary}14`, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Icon size={58} strokeWidth={1.7} color={t.primary} aria-hidden="true" />
        <span aria-hidden="true" style={{ position: "absolute", top: 8, left: 10, fontSize: 22, fontWeight: 800 }}>{number}</span>
        <span aria-hidden="true" style={{ position: "absolute", right: 8, bottom: 8, width: 36, height: 36, borderRadius: 18, background: t.primary, color: t.bg, display: "flex", alignItems: "center", justifyContent: "center" }}><Play size={18} fill="currentColor" /></span>
      </span>
      <span style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.25, marginTop: 10 }}>{video.title}</span>
      <span style={{ fontSize: 14, color: t.inkSoft, marginTop: 3, lineHeight: 1.35 }}>{video.description}</span>
      {seen && <span style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: "auto", paddingTop: 6, fontSize: 14, fontWeight: 700, color: STATUS.ok }}><Check size={18} /> Visto</span>}
    </button>
  );
}

function Player({ t, device, video, next, onSeen, onNext, onBack }) {
  const files = tutorialFiles(video, device);
  const sources = tutorialVideoSources(video, device);
  const [attempt, setAttempt] = useState(0); // quale indirizzo si sta provando
  const failed = attempt >= sources.length;
  const reached = useRef(0); // cambiando indirizzo si riprende da qui
  const [caption, setCaption] = useState("");
  const ref = useRef(null);
  const progress = (e) => {
    const { currentTime, duration } = e.currentTarget;
    reached.current = currentTime;
    if (duration && currentTime / duration >= SEEN_AT) onSeen(video);
  };
  // I sottotitoli stanno sotto il video: sopra coprirebbero i pulsanti di cui si parla.
  useEffect(() => {
    const track = ref.current.textTracks[0];
    track.mode = "hidden"; // si leggono da qui, non li disegna il browser
    const show = () => setCaption(track.activeCues?.[0]?.text || "");
    track.addEventListener("cuechange", show);
    return () => track.removeEventListener("cuechange", show);
  }, []);
  const again = () => { ref.current.currentTime = 0; ref.current.play(); };
  return (
    <SidePanel t={t} sheet label={video.title}
      header={<PanelHeader t={t} title={video.title} onBack={onBack} backLabel="Video" />}
      footer={(
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr", gap: 10, width: "100%", maxWidth: 640, margin: "0 auto" }}>
          <TillButton t={t} size={64} icon={RotateCcw} disabled={failed} onClick={again}>Rivedi</TillButton>
          {next
            ? <TillButton t={t} variant="primary" size={64} icon={ArrowRight} onClick={() => onNext(next)}>Prossimo</TillButton>
            : <TillButton t={t} variant="primary" size={64} icon={List} onClick={onBack}>Tutti i video</TillButton>}
        </div>
      )}>
      <div style={{ display: "grid", gap: 8, justifyItems: "center" }}>
        {failed && <Notice notice={{ tone: "error", text: "Video non disponibile. Controlla la connessione e riprova." }} />}
        <video ref={ref} src={sources[Math.min(attempt, sources.length - 1)]} poster={files.poster} controls autoPlay playsInline preload="auto" aria-label={video.title}
          onTimeUpdate={progress} onError={() => setAttempt((n) => n + 1)}
          onLoadedMetadata={(e) => { if (attempt > 0 && reached.current > 0) e.currentTarget.currentTime = reached.current; }}
          style={{ display: "block", maxWidth: "100%", height: "calc(100dvh - 262px)", minHeight: 260, borderRadius: 14, background: "#fff", border: `1px solid ${t.line}` }}>
          <track kind="captions" src={files.captions} srcLang="it" label="Italiano" default />
        </video>
        <div aria-live="off" data-testid="tutorial-caption" style={{ minHeight: 46, display: "flex", alignItems: "center", fontSize: 17, fontWeight: 600, lineHeight: 1.35, textAlign: "center", textWrap: "balance" }}>{caption}</div>
        <div style={{ fontSize: 13, color: t.inkSoft, textAlign: "center" }}>Voce generata al computer. Persone e tavoli di esempio.</div>
      </div>
    </SidePanel>
  );
}

/** guide: useTutorials · device: "phone" | "till" · screen: la schermata da cui si apre (core/tutorials.js). */
export function TutorialGuide({ t, guide, device, screen = null, welcomeName = null, onBack, backLabel = "Indietro" }) {
  const [playing, setPlaying] = useState(null);
  const { videos, seen } = guide;
  const suggested = suggestedTutorial(videos, seen, screen);
  const welcome = welcomeName !== null;
  const play = (video) => { if (welcome) guide.welcomed(); setPlaying(video); };
  const markOnce = (video) => { if (!isSeen(video, seen)) guide.watched(video); };

  if (playing) {
    const next = videos[videos.findIndex((v) => v.id === playing.id) + 1];
    return <Player key={playing.id} t={t} device={device} video={playing} next={next} onSeen={markOnce} onNext={setPlaying} onBack={() => setPlaying(null)} />;
  }
  const seenCount = videos.filter((v) => isSeen(v, seen)).length;
  return (
    <SidePanel t={t} sheet label="Video guida"
      header={welcome
        ? <div style={{ minHeight: TOUCH, display: "flex", alignItems: "center", fontSize: 24, fontWeight: 700 }}>Ciao, {welcomeName}</div>
        : <PanelHeader t={t} title="Video guida" subtitle={`${seenCount} di ${videos.length} visti`} onBack={onBack} backLabel={backLabel} />}
      footer={(welcome || suggested) && (
        <div style={{ display: "grid", gap: 10, width: "100%", maxWidth: 640, margin: "0 auto" }}>
          {suggested && <TillButton t={t} variant="primary" size={64} icon={Play} onClick={() => play(suggested)}>Guarda: {suggested.title}</TillButton>}
          {welcome && <TillButton t={t} variant="ghost" onClick={onBack}>Più tardi</TillButton>}
        </div>
      )}>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        {welcome && (
          <p style={{ margin: "0 0 14px", fontSize: 17, lineHeight: 1.5 }}>
            Uno o due minuti a video, per vedere con calma come si usa l'app. Li ritrovi quando vuoi: tocca «Guida» <CirclePlay size={20} aria-hidden="true" style={{ verticalAlign: "-4px" }} /> in alto.
          </p>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(150px, 100%), 1fr))", gap: 12 }}>
          {videos.map((v, i) => <VideoTile key={v.id} t={t} video={v} number={i + 1} seen={isSeen(v, seen)} suggested={v.id === suggested?.id} onClick={() => play(v)} />)}
        </div>
        {/* Alla cassa no: l'account è condiviso, quello che si guarda lì non è di nessuno. */}
        {device === "phone" && DOCUMENTS.length > 0 && <p style={{ margin: "14px 0 0", fontSize: 14, color: t.inkSoft, lineHeight: 1.45 }}>Gli amministratori vedono quali video hai completato.</p>}
      </div>
    </SidePanel>
  );
}
