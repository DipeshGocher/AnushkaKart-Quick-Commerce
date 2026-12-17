import { onValue, ref } from "firebase/database";
import { getRealtimeDb } from "./firebase";

// Port of core/services/trackingClient.js: the rider's live position and cached route for an order.
const parseTime = (value) => {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
};

const normalizeLocation = (raw, source) => {
  if (!raw || typeof raw !== "object") return null;
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const accuracy = Number(raw.accuracy);
  return {
    lat,
    lng,
    accuracy: Number.isFinite(accuracy) ? accuracy : null,
    lastUpdatedAt: raw.lastUpdatedAt || raw.timestamp || raw.updatedAt || new Date().toISOString(),
    source,
  };
};

const score = (loc) => parseTime(loc?.lastUpdatedAt) * 1000 + (Number.isFinite(loc?.accuracy) ? Math.max(0, 1000 - loc.accuracy) : 0);

export const subscribeToOrderLocation = (orderId, handler) => {
  if (!orderId || typeof handler !== "function") return () => {};
  const db = getRealtimeDb();
  if (!db) return () => {};
  const state = { best: null };
  const publishIfBetter = (candidate) => {
    if (!candidate) return;
    if (!state.best || score(candidate) > score(state.best)) {
      state.best = candidate;
      handler(candidate);
    }
  };
  const off1 = onValue(ref(db, `/deliveryLocations/${orderId}`), (snap) => {
    const val = snap.val();
    if (!val || typeof val !== "object") return;
    let best = null;
    for (const k of Object.keys(val)) {
      const c = normalizeLocation(val[k], "deliveryLocations");
      if (c && (!best || score(c) > score(best))) best = c;
    }
    publishIfBetter(best);
  });
  const off2 = onValue(ref(db, `/orders/${orderId}/rider`), (snap) => publishIfBetter(normalizeLocation(snap.val(), "orders/rider")));
  return () => {
    off1();
    off2();
  };
};

export const subscribeToOrderRoute = (orderId, handler) => {
  if (!orderId || typeof handler !== "function") return () => {};
  const db = getRealtimeDb();
  if (!db) return () => {};
  const off = onValue(ref(db, `/orders/${orderId}/route`), (snap) => {
    const routeData = snap.val();
    if (routeData && routeData.polyline) handler(routeData);
  });
  return () => off();
};
