// Registrare un messaggio a voce: un tocco inizia, un tocco finisce. Il
// microfono si accende solo dopo il tocco e si spegne sempre alla fine.
import { useEffect, useRef, useState } from "react";
import { AUDIO_BITS_PER_SECOND, AUDIO_MAX_BYTES, AUDIO_MAX_SECONDS } from "./core/feedback.js";
import { microphoneBlockedText } from "./common/androidApp";

export const recorderSupported = () => typeof window !== "undefined" && Boolean(window.MediaRecorder && navigator.mediaDevices?.getUserMedia);
const ERRORS = {
  NotFoundError: "Nessun microfono trovato.",
};
// Android e computer: Opus; iPhone: AAC. Il primo che il dispositivo sa fare.
const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"];

/** → { asking, recording, seconds, audio: { blob, url, seconds } | null, error, start, stop, discard } */
export function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [asking, setAsking] = useState(false); // il telefono sta chiedendo il permesso
  const [seconds, setSeconds] = useState(0);
  const [audio, setAudio] = useState(null);
  const [error, setError] = useState("");
  const session = useRef(null);

  const stop = () => { if (session.current?.recorder?.state === "recording") session.current.recorder.stop(); };
  const discard = () => { setAudio((a) => { if (a) URL.revokeObjectURL(a.url); return null; }); setSeconds(0); };

  const start = async () => {
    if (session.current) return;
    const me = { chunks: [], size: 0, recorder: null, stream: null, timer: null };
    session.current = me;
    setError("");
    discard();
    setAsking(true);
    try {
      me.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (session.current !== me) { me.stream.getTracks().forEach((track) => track.stop()); return; }
      const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
      me.recorder = new MediaRecorder(me.stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: AUDIO_BITS_PER_SECOND });
    } catch (err) {
      me.stream?.getTracks().forEach((track) => track.stop());
      if (session.current === me) { session.current = null; setAsking(false); setError((err?.name === "NotAllowedError" && microphoneBlockedText()) || ERRORS[err?.name] || "La registrazione non è partita. Puoi scrivere qui sotto."); }
      return;
    }
    setAsking(false);
    const begun = Date.now();
    const elapsed = () => (Date.now() - begun) / 1000;
    me.recorder.ondataavailable = (e) => {
      // Alcuni telefoni non rispettano la qualità chiesta: ci si ferma prima del limite.
      if (me.size + e.data.size > AUDIO_MAX_BYTES) { stop(); return; }
      me.size += e.data.size;
      me.chunks.push(e.data);
    };
    me.recorder.onstop = () => {
      clearInterval(me.timer);
      me.stream.getTracks().forEach((track) => track.stop());
      if (session.current !== me) return;
      session.current = null;
      setRecording(false);
      const blob = new Blob(me.chunks, { type: me.recorder.mimeType });
      if (blob.size > 0) setAudio({ blob, url: URL.createObjectURL(blob), seconds: Math.min(elapsed(), AUDIO_MAX_SECONDS) });
      else setError("Non si è sentito niente: riprova.");
    };
    me.recorder.start(1000);
    me.timer = setInterval(() => { setSeconds(Math.floor(elapsed())); if (elapsed() >= AUDIO_MAX_SECONDS) stop(); }, 250);
    setSeconds(0);
    setRecording(true);
  };

  // Uscendo dalla pagina il microfono si spegne e la registrazione si butta.
  useEffect(() => () => {
    const me = session.current;
    session.current = null;
    clearInterval(me?.timer);
    if (me?.recorder?.state === "recording") me.recorder.stop();
    me?.stream?.getTracks().forEach((track) => track.stop());
  }, []);

  return { asking, recording, seconds, audio, error, start, stop, discard };
}
