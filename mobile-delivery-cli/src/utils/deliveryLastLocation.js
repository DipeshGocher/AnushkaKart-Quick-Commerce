import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "../native/location";

// Port of utils/deliveryLastLocation.js: remember the last known rider coordinates and use them when a fresh GPS
// fix is not possible (permission denied, timeout, GPS off). Kept in memory (so screens can read it at once) and in
// AsyncStorage (so it survives a restart).
const STORAGE_KEY = "delivery_last_location";

/** Default: accept cached coords up to this age for API calls (geofencing may reject very stale). */
const DEFAULT_MAX_CACHE_AGE_MS = 20 * 60 * 1000; // 20 minutes

let memory = null; // { lat, lng, savedAt }

const valid = (lat, lng) => typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng);

// Read the stored copy once at start-up.
export async function loadDeliveryPartnerLocation() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const o = raw ? JSON.parse(raw) : null;
    if (o && valid(o.lat, o.lng) && !memory) memory = { lat: o.lat, lng: o.lng, savedAt: Number(o.savedAt) || 0 };
  } catch {
    // ignore
  }
}

export function saveDeliveryPartnerLocation(lat, lng) {
  if (!valid(lat, lng)) return;
  memory = { lat, lng, savedAt: Date.now() };
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(memory)).catch(() => {});
}

/** @returns {{ lat: number, lng: number, savedAt: number } | null} */
export function getCachedDeliveryPartnerLocation(maxAgeMs = DEFAULT_MAX_CACHE_AGE_MS) {
  if (!memory || !valid(memory.lat, memory.lng)) return null;
  if (maxAgeMs > 0 && Date.now() - memory.savedAt > maxAgeMs) return null;
  return { ...memory };
}

export function clearDeliveryPartnerLocation() {
  memory = null;
  AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
}

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error("timeout"), { code: 3 })), ms))]);

// Ask for the foreground location permission the first time it is needed.
export async function ensureLocationPermission() {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Location.requestForegroundPermissionsAsync();
  return asked.granted;
}

/**
 * Live GPS (strict), then a looser/older fix, then the stored copy.
 * Resolves { lat, lng, fromCache }; rejects with { code } (1 blocked, 2 no signal, 3 too slow) when nothing works.
 */
export async function getCurrentPositionWithCache(options = {}) {
  const maxCacheAgeMs = options.maxCacheAgeMs ?? DEFAULT_MAX_CACHE_AGE_MS;
  const strictMs = options.strictTimeoutMs ?? 20000;
  const looseMs = options.looseTimeoutMs ?? 15000;
  let lastError;

  const granted = await ensureLocationPermission().catch(() => false);
  if (!granted) {
    lastError = { code: 1 };
  } else {
    try {
      const pos = await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), strictMs);
      saveDeliveryPartnerLocation(pos.coords.latitude, pos.coords.longitude);
      return { lat: pos.coords.latitude, lng: pos.coords.longitude, fromCache: false };
    } catch (e) {
      lastError = e;
    }
    try {
      const pos = await withTimeout(
        Location.getLastKnownPositionAsync({ maxAge: 120000 }).then((p) => {
          if (!p) throw Object.assign(new Error("none"), { code: 2 });
          return p;
        }),
        looseMs,
      );
      saveDeliveryPartnerLocation(pos.coords.latitude, pos.coords.longitude);
      return { lat: pos.coords.latitude, lng: pos.coords.longitude, fromCache: false };
    } catch (e) {
      lastError = e;
    }
  }

  const cached = getCachedDeliveryPartnerLocation(maxCacheAgeMs);
  if (cached) return { lat: cached.lat, lng: cached.lng, fromCache: true };
  throw lastError || { code: 2 };
}
