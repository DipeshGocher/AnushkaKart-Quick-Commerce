// The one live-update connection of the app: who wants to hear about changes, and what is dropped first.
import { AppState } from "react-native";
import client from "../api/client";
import { clearApiCache } from "../api/dedupe";
import { createLiveEngine } from "./liveEngine";

const listeners = new Set();
const cleaners = new Set(); // remembered copies that must be forgotten before screens load again

const callAll = (set, value) =>
  set.forEach((fn) => {
    try {
      fn(value);
    } catch {
      // one screen's problem must not stop the others
    }
  });

const engine = createLiveEngine({
  fetchVersion: async () => (await client.get("/live/version", { timeout: 8000 })).data?.result || null,
  onChange: (topics) => {
    clearApiCache();
    callAll(cleaners, topics);
    callAll(listeners, topics);
  },
});

export function subscribeLive(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function onLiveClear(fn) {
  cleaners.add(fn);
  return () => cleaners.delete(fn);
}

export const refreshEverything = () => engine.refreshAll();
export const holdLive = () => engine.hold();

/** Called once by the app. Runs only while the app is in front. */
export function startLive() {
  if (AppState.currentState !== "background") engine.start();
  const sub = AppState.addEventListener("change", (state) => {
    if (state === "active") engine.start();
    else if (state === "background") engine.stop();
  });
  return () => {
    sub.remove();
    engine.stop();
  };
}
