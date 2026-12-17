// Pure helpers of OrderDetailPage (rider position, route phase, ETA text). Same rules as the web page.
export const coordsToLatLng = (coords) => {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const [lng, lat] = coords;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
};

export const hasValidLatLng = (location) => location && typeof location.lat === "number" && typeof location.lng === "number" && Number.isFinite(location.lat) && Number.isFinite(location.lng);

export const DEFAULT_CITY_SPEED_KMPH = 24;
export const ROUTE_REFRESH_THRESHOLD_M = 150;
export const ROUTE_REFRESH_INTERVAL_MS = 10 * 60 * 1000;

const toRadians = (value) => (value * Math.PI) / 180;

export const distanceMeters = (from, to) => {
  if (!hasValidLatLng(from) || !hasValidLatLng(to)) return null;
  const r = 6371000;
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const formatArrivalTime = (arrivalMs) => new Date(arrivalMs).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export const formatArrivingIn = (minutes) => {
  if (!Number.isFinite(minutes) || minutes < 0) return "Soon";
  const rounded = Math.max(1, Math.round(minutes));
  return `${rounded} min${rounded === 1 ? "" : "s"}`;
};

export const formatDistance = (meters) => {
  if (!Number.isFinite(meters) || meters <= 0) return "—";
  if (meters < 1000) return `${Math.max(50, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(meters >= 10000 ? 1 : 2)} km`;
};

export const estimateMinutesFromDistance = (meters) => {
  if (!Number.isFinite(meters) || meters <= 0) return null;
  return (meters * 60) / (DEFAULT_CITY_SPEED_KMPH * 1000);
};

export const getTrackingRoutePhase = (order) => {
  if (!order) return "pickup";
  const workflowStatus = String(order.workflowStatus || "").toUpperCase();
  const legacyStatus = String(order.status || "").toLowerCase();
  const riderStep = Number(order.deliveryRiderStep) || 0;
  const isDeliveryPhase = workflowStatus === "OUT_FOR_DELIVERY" || workflowStatus === "DELIVERED" || legacyStatus === "out_for_delivery" || legacyStatus === "delivered" || riderStep >= 3 || Boolean(order.pickupConfirmedAt);
  return isDeliveryPhase ? "delivery" : "pickup";
};

export const matchesOrderIdentifier = (payloadOrderId, identifiers = []) => {
  const p = String(payloadOrderId || "").trim().toUpperCase();
  if (!p) return false;
  return identifiers
    .map((v) => String(v || "").trim().toUpperCase())
    .filter(Boolean)
    .some((id) => id === p || p.endsWith(id) || id.endsWith(p));
};
