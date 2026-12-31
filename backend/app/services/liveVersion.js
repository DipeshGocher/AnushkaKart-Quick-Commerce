/**
 * "Something changed" for the mobile apps.
 *
 * Every successful save by an admin or a seller, and every order step by a rider, raises a counter in
 * the database. The apps ask
 * GET /api/live/version every few seconds and load their screen again when a counter moved.
 *
 * Why a counter and not a socket message: the API runs as several processes (PM2 cluster) without a
 * shared socket adapter, so a message sent from one process reaches only the phones connected to it.
 * The database is the one thing all processes share.
 *
 * The same counter keeps the processes' own memory caches honest: a process that sees a new number
 * drops its cache, so it cannot answer with data from before the change.
 */
import LiveVersion from "../models/liveVersion.js";
import { clearLocalCache } from "./cacheService.js";
import { invalidatePlatformRulesCache } from "./platformRulesService.js";

const DOC_ID = "app";
export const LIVE_TOPICS = ["catalog", "content", "activity"];

// How old this process's knowledge of the counters may be. The apps wait longer than this after they
// notice a change, so the process that answers their reload has looked again by then.
const checkMs = () => Number(process.env.LIVE_VERSION_CHECK_MS ?? 1000);

let known = null;
let checkedAt = 0;
let reading = null;

const pick = (doc) => Object.fromEntries(LIVE_TOPICS.map((t) => [t, Number(doc?.[t] || 0)]));

function dropLocalCaches() {
  clearLocalCache();
  invalidatePlatformRulesCache();
}

export async function syncLiveVersion() {
  if (known && Date.now() - checkedAt < checkMs()) return known;
  if (!reading) {
    reading = (async () => {
      const next = pick(await LiveVersion.findById(DOC_ID).lean());
      // orders and payments ("activity") are never cached here, so they need no clean-up
      if (known && (next.catalog !== known.catalog || next.content !== known.content)) dropLocalCaches();
      known = next;
      checkedAt = Date.now();
      return next;
    })().finally(() => {
      reading = null;
    });
  }
  return reading;
}

export async function bumpLiveVersion(topic) {
  if (!LIVE_TOPICS.includes(topic)) return;
  await LiveVersion.updateOne({ _id: DOC_ID }, { $inc: { [topic]: 1 } }, { upsert: true });
  if (topic !== "activity") dropLocalCaches();
  checkedAt = 0; // read the new numbers at the next request
}

// Saves that change nothing a screen shows: signing in, reading a notification, checking a file,
// chat messages (they have their own live feed).
const IGNORE =
  /\/(?:notifications?|push|maps|translate|tickets|media|sos|sos-alerts|auth|login|logout|otp|send-otp|verify-otp|preview|validate|check-exists|read|read-all)(?:\/|$)/i;
const CONTENT =
  /^\/api\/(?:settings|experience|admin\/experience|offers|admin\/offers|admin-offers|coupons|admin\/coupons|legal|admin\/faqs|public\/faqs)(?:\/|$)|\/banners(?:\/|$)/i;
const CATALOG =
  /^\/api\/(?:products|categories|brands|attributes|reviews|admin\/categories|admin\/brands|admin\/products|admin\/reviews|admin\/sellers|seller\/products|seller\/profile)(?:\/|$)|\/(?:adjust-stock|products)(?:\/|$)/i;

/** Which counter a saved request belongs to; null = it does not change what the apps show. */
export function liveTopicOf(url) {
  const path = String(url || "").split("?")[0];
  // the rider typing the customer's code is what marks the order delivered
  if (/^\/api\/orders\/.+\/otp\/verify$/i.test(path)) return "activity";
  if (IGNORE.test(path)) return null;
  if (CONTENT.test(path)) return "content";
  if (CATALOG.test(path)) return "catalog";
  return "activity";
}

export async function liveVersionHandler(req, res) {
  res.set("Cache-Control", "no-store");
  try {
    const result = await syncLiveVersion();
    return res.status(200).json({ success: true, error: false, result });
  } catch {
    return res.status(503).json({ success: false, error: true, message: "Not available" });
  }
}

export function liveVersionMiddleware(req, res, next) {
  if (req.method === "GET") {
    if (!req.path.startsWith("/api/") || req.path.startsWith("/api/health")) return next();
    return syncLiveVersion()
      .catch(() => {})
      .then(() => next());
  }
  if (req.method === "POST" || req.method === "PUT" || req.method === "PATCH" || req.method === "DELETE") {
    res.on("finish", () => {
      // req.user is filled in by the route's own login check, so it is known by now
      const role = req.user?.role;
      // a rider moving an order on: the seller's and the customer's lists follow. Their other saves
      // (above all the location, sent all the time) change nothing anyone else's screen lists.
      const riderStep = role === "delivery" && req.originalUrl.startsWith("/api/orders/");
      if (res.statusCode >= 400 || (role !== "admin" && role !== "seller" && !riderStep)) return;
      const topic = liveTopicOf(req.originalUrl);
      if (topic) bumpLiveVersion(topic).catch(() => {});
    });
  }
  return next();
}

/** Must run before the rate limiter: the apps ask often, and many phones can share one IP address. */
export function mountLiveVersion(app) {
  app.get("/api/live/version", liveVersionHandler);
  app.use(liveVersionMiddleware);
}
