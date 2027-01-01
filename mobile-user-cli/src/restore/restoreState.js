// What may be kept on the phone so the app can come back where the customer left it. Plain JavaScript
// (no React Native) so it can be tested.

export const MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const MAX_CHARS = 1_500_000; // one AsyncStorage row on Android must stay well under 2 MB

// Pages that must start fresh: money, sign-in and the location sheet. The page below them is shown instead.
const FRESH_ONLY = ["checkout", "payment", "payment-status", "payment-pending/[orderId]", "login", "signup", "verify-otp", "location"];

export function trimNavState(state) {
  if (!state || !Array.isArray(state.routes) || !state.routes.length) return undefined;
  const stop = state.routes.findIndex((r) => FRESH_ONLY.includes(r.name));
  if (stop === 0) return undefined;
  if (stop < 0) return state;
  return { ...state, routes: state.routes.slice(0, stop), index: stop - 1 };
}

// Only what every visitor can see. Never the profile, cart, orders, addresses or wallet.
const PUBLIC = /^\/(products|categories|brands|experience|settings|offers|coupons|reviews\/product|shipping\/local-pincodes)(\/|\?)/;

/** [{key, ts, data}] -> the newest public answers that fit */
export function pickEntries(entries, maxChars = MAX_CHARS) {
  const picked = [];
  let used = 0;
  for (const e of [...entries].sort((a, b) => b.ts - a.ts)) {
    if (!PUBLIC.test(e.key)) continue;
    const size = e.key.length + (JSON.stringify(e.data) || "").length;
    if (used + size > maxChars) continue;
    used += size;
    picked.push(e);
  }
  return picked;
}

export const isUsable = (saved, now = Date.now()) => Boolean(saved && Number.isFinite(saved.at) && now - saved.at >= 0 && now - saved.at < MAX_AGE_MS);

/** "/products/abc?[...]" -> "abc" (a single product answer), otherwise null */
export const productIdOfKey = (key) => /^\/products\/([^/?]+)\?/.exec(key)?.[1] || null;
