// Pure helpers for the Order Details screen (port of the functions at the top of the web OrderDetails.jsx).
export const getPublicStatusStage = (internalStep) => {
  if (internalStep <= 0) return 0;
  if (internalStep >= 4) return 3;
  if (internalStep >= 3) return 2;
  return 1;
};

export const PUBLIC_STATUS_STEPS = [
  { id: 1, label: "Confirmed" },
  { id: 2, label: "Out for Delivery" },
  { id: 3, label: "Delivered" },
];

// Where the rider is in the job, from what the server says (1 pickup, 2 at store, 3 delivery, 4 delivered, 0 cancelled;
// returns use 1-5).
export const getPersistedRiderStep = (order) => {
  if (!order) return 1;
  const workflowStatus = String(order.workflowStatus || "").toUpperCase();
  const legacyStatus = String(order.status || "").toLowerCase();
  if (workflowStatus === "CANCELLED" || legacyStatus === "cancelled") return 0;

  if (order.returnStatus && order.returnStatus !== "none") {
    const rs = order.returnStatus.toLowerCase();
    if (["returned", "qc_passed", "qc_failed", "refund_completed"].includes(rs)) return 5;
    if (rs === "return_drop_pending") return 4;
    if (rs === "return_in_transit") return 3;
    if (rs === "return_pickup_assigned" || rs === "return_approved") return 1;
  }

  const riderStep = Number(order.deliveryRiderStep) || 0;
  if (riderStep >= 4 || workflowStatus === "DELIVERED" || legacyStatus === "delivered") return 4;
  if (riderStep >= 3 || workflowStatus === "OUT_FOR_DELIVERY" || legacyStatus === "out_for_delivery" || order.outForDeliveryAt) return 3;
  if (riderStep >= 2 || workflowStatus === "PICKUP_READY" || legacyStatus === "packed" || order.pickupReadyAt) return 2;
  return 1;
};

const DEFAULT_CITY_SPEED_KMPH = 24;

export const hasValidLatLng = (l) => l && typeof l.lat === "number" && typeof l.lng === "number" && Number.isFinite(l.lat) && Number.isFinite(l.lng);
const rad = (v) => (v * Math.PI) / 180;

export const distanceMeters = (from, to) => {
  if (!hasValidLatLng(from) || !hasValidLatLng(to)) return null;
  const r = 6371000;
  const dLat = rad(to.lat - from.lat);
  const dLng = rad(to.lng - from.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const formatArrivalTime = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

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

export const isCashPayment = (order) => {
  const m = String(order?.payment?.method || "").toLowerCase();
  return m === "cash" || m === "cod";
};

// The text in the "Estimated Time" card
export function buildSummary({ order, isReturn, publicStatusStage, routeStats, cachedRider, destinationLocation, sellerLocation, step, clockTick }) {
  if (!order) return { arrivalTimeText: "--", arrivingInText: "--", totalDistanceText: "—" };
  if (publicStatusStage === 3) {
    const d = order?.delivery;
    const done =
      d?.routeDistanceKm != null && d.routeDistanceKm > 0
        ? `${d.routeDistanceKm} km`
        : d?.routeDistanceMeters != null && d.routeDistanceMeters > 0
          ? formatDistance(d.routeDistanceMeters)
          : routeStats?.routeDistanceMeters
            ? formatDistance(routeStats.routeDistanceMeters)
            : "Completed";
    return { arrivalTimeText: "Arrived", arrivingInText: isReturn ? "Return Complete" : "Delivered", totalDistanceText: done };
  }
  const routeDistanceMeters = Number(routeStats?.routeDistanceMeters ?? routeStats?.distanceMeters);
  const routeDurationSeconds = Number(routeStats?.routeDurationSeconds);
  const riderLocation = routeStats?.rider || cachedRider;
  const target = isReturn ? (step <= 2 ? destinationLocation : sellerLocation) : step <= 2 ? sellerLocation : destinationLocation;
  let minutes = null;
  if (Number.isFinite(routeDurationSeconds) && routeDurationSeconds > 0) minutes = routeDurationSeconds / 60;
  else minutes = estimateMinutesFromDistance(routeDistanceMeters) ?? estimateMinutesFromDistance(distanceMeters(riderLocation, target));
  if (!Number.isFinite(minutes) || minutes <= 0) minutes = step <= 2 ? 10 : 8;
  const totalMeters = routeDistanceMeters || distanceMeters(riderLocation, target);
  return {
    arrivalTimeText: formatArrivalTime(clockTick + minutes * 60 * 1000),
    arrivingInText: formatArrivingIn(minutes),
    totalDistanceText: formatDistance(totalMeters),
  };
}

// The big button at the bottom: label + colour for the current step.
export const NORMAL_STEPS = [
  { id: 1, action: "ARRIVED AT STORE", color: "#000000" },
  { id: 2, action: "PICKED UP ORDER", color: "#6666FF" },
  { id: 3, action: "START DELIVERY", color: "#000000" },
  { id: 4, action: "DELIVERED", color: "#4F4FDD" },
];
export const RETURN_STEPS = [
  { id: 1, action: "NAVIGATE TO CUSTOMER", color: "#6666FF" },
  { id: 2, action: "UPLOAD PROOF & OTP", color: "#6666FF" },
  { id: 3, action: "NAVIGATE TO SELLER", color: "#9333EA" },
  { id: 4, action: "SELLER OTP VERIFY", color: "#16A34A" },
  { id: 5, action: "DONE", color: "#4F4FDD" },
];
