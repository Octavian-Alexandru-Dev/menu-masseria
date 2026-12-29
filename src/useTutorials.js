// I video della guida per chi è entrato, con quelli già visti (tutorialsData.js).
// Spenti per quel dispositivo (site.config.js > features): enabled false, niente
// letture, e progress resta null, quindi nemmeno il benvenuto.
import { useEffect, useState } from "react";
import { tutorialsFor } from "./core/tutorials";
import { GUIDE_FEATURE } from "./core/features";
import { isOn } from "./features";
import { subscribeProgress, markSeen, markWelcomed } from "./tutorialsData";

const report = (err) => console.error("[guida] Progresso non salvato:", err);

export function useTutorials({ uid, isAdmin, device }) {
  const enabled = isOn(GUIDE_FEATURE[device]);
  const [progress, setProgress] = useState(null); // null: non ancora letto
  useEffect(() => {
    setProgress(null);
    if (!enabled) return undefined;
    return subscribeProgress(uid, setProgress, (err) => console.error("[guida] Progresso non letto:", err));
  }, [uid, enabled]);
  return {
    enabled,
    videos: tutorialsFor({ isAdmin }),
    progress,
    seen: progress?.seen || {},
    welcomed: () => markWelcomed(uid).catch(report),
    watched: (video) => markSeen(uid, video).catch(report),
  };
}
