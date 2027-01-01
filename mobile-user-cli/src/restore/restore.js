// Android may close an app that waits in the background (to free memory). When the customer opens it again
// from the recent apps, they get the same page with the same data, and it is then read again quietly.
// An app that the customer swiped away starts on Home as usual.
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { exportCache, hydrateCache } from "../api/dedupe";
import { navigationRef } from "../navigation/router";
import { rememberFullProduct } from "../product/openProduct";
import { isUsable, pickEntries, productIdOfKey, trimNavState } from "./restoreState";

const KEY = "screen_restore_v1";

async function save() {
  if (!navigationRef.isReady()) return;
  const nav = navigationRef.getRootState();
  await AsyncStorage.setItem(KEY, JSON.stringify({ at: Date.now(), nav, cache: pickEntries(exportCache()) }));
}

/** Writes the page and its data whenever the app leaves the screen. Returns the unsubscribe. */
export function saveWhenLeaving() {
  const sub = AppState.addEventListener("change", (state) => {
    if (state === "background") save().catch(() => {});
  });
  return () => sub.remove();
}

/** Call before the first screen is drawn. Returns the navigation state to open with, or undefined. */
export async function loadRestore(restored) {
  try {
    if (!restored) {
      await AsyncStorage.removeItem(KEY);
      return undefined;
    }
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) || "null");
    if (!isUsable(saved)) return undefined;
    const entries = saved.cache || [];
    hydrateCache(entries);
    entries.forEach((e) => {
      const id = productIdOfKey(e.key);
      if (id && e.data?.result) rememberFullProduct(id, e.data.result);
    });
    return trimNavState(saved.nav);
  } catch {
    return undefined; // a damaged copy: start normally
  }
}
