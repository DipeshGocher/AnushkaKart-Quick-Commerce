import client from "./client";

// Same behaviour as the web app's getWithDedupe: identical GETs in flight share one request,
// and stable data is cached for a short time.
export const TTL = { SHORT: 30 * 1000, MEDIUM: 2 * 60 * 1000, LONG: 5 * 60 * 1000 };
const MAX_CACHE_ENTRIES = 80;
const apiCache = new Map();
const inFlight = new Map();
let generation = 0;

const keyOf = (url, params = {}) => {
  const entries = Object.entries(params || {}).sort(([a], [b]) => a.localeCompare(b));
  return `${url}?${JSON.stringify(entries)}`;
};

export async function getWithDedupe(url, params = {}, options = {}) {
  const ttl = options.ttl ?? TTL.MEDIUM;
  const key = keyOf(url, params);
  if (!options.forceRefresh) {
    const cached = apiCache.get(key);
    if (cached && Date.now() - cached.ts < ttl) return cached.response;
    const pending = inFlight.get(key);
    if (pending) return pending;
  }
  const asked = generation;
  const request = client
    .get(url, { params })
    .then((response) => {
      // asked before the cache was cleared: the answer may be old, do not remember it
      if (asked !== generation) return response;
      if (apiCache.size > MAX_CACHE_ENTRIES) apiCache.delete(apiCache.keys().next().value);
      apiCache.set(key, { ts: Date.now(), response });
      return response;
    })
    .finally(() => {
      if (inFlight.get(key) === request) inFlight.delete(key);
    });
  inFlight.set(key, request);
  return request;
}

export function invalidateCache(prefix) {
  for (const key of Array.from(apiCache.keys())) if (key.startsWith(prefix)) apiCache.delete(key);
}

// For src/restore: the remembered answers, and putting them back after Android closed the app.
export const exportCache = () => Array.from(apiCache, ([key, v]) => ({ key, ts: v.ts, data: v.response?.data }));
export function hydrateCache(entries) {
  for (const e of entries) apiCache.set(e.key, { ts: Date.now(), response: { data: e.data } });
}

export function clearApiCache() {
  generation += 1;
  apiCache.clear();
  inFlight.clear(); // a request from before the change must not answer the reload
}
