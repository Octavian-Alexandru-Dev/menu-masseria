// Le cose da fare (roadmap.json): arrivano con l'app, a ogni pubblicazione.
import data from "../roadmap.json";
export const ROADMAP = data.items;
export const roadmapItem = (id) => ROADMAP.find((item) => item.id === id) || null;
