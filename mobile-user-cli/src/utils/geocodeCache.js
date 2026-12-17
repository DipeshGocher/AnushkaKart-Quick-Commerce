// Small in-memory cache for address -> coordinates lookups (web core/utils/geocodeCache.js).
const cache = new Map();
const TTL_MS = 30 * 60 * 1000;
export const getCachedGeocode = (key) => {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.value;
};
export const setCachedGeocode = (key, value) => {
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), value });
};
