import * as SecureStore from "../native/secureStore";

// Same key name as the web app (STORAGE_KEYS.AUTH_DELIVERY). The token lives in SecureStore;
// an in-memory copy is used for requests so no request waits on storage.
const KEY = "auth_delivery";
let memoryToken = null;
let loaded = false;
const listeners = new Set();

export async function loadToken() {
  try {
    memoryToken = (await SecureStore.getItemAsync(KEY)) || null;
  } catch {
    memoryToken = null;
  }
  loaded = true;
  return memoryToken;
}

export const isTokenLoaded = () => loaded;
export const getToken = () => memoryToken;

export async function setToken(token) {
  memoryToken = token || null;
  try {
    if (token) await SecureStore.setItemAsync(KEY, token);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    // Storage failure: the in-memory token still works for this session.
  }
  listeners.forEach((fn) => fn(memoryToken));
}

export function subscribeToken(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
