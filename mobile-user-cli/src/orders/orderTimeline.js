import { getLegacyStatusFromOrder } from "../utils/orderStatus";

// Builds the "all updates" timeline (Flipkart style) for ONE order from the times the server already keeps:
// placed, seller confirmed, rider assigned, packed, picked up, out for delivery, delivered, cancelled,
// plus the courier's own scans for Shiprocket orders. Nothing is invented: a line shows only when its time exists
// (or when the order status proves the step happened).

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const ordinal = (n) => {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] || "th"}`;
};

const toDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** "Sun, 4th Jan '26" */
export function formatLongDate(value) {
  const d = toDate(value);
  if (!d) return "";
  return `${DAYS[d.getDay()]}, ${ordinal(d.getDate())} ${MONTHS[d.getMonth()]} '${String(d.getFullYear()).slice(-2)}`;
}

/** "1:04pm" */
export function formatClock(value) {
  const d = toDate(value);
  if (!d) return "";
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  const ap = h >= 12 ? "pm" : "am";
  h = h % 12 || 12;
  return `${h}:${m}${ap}`;
}

/** "Sun, 4th Jan '26 - 1:04pm" */
export function formatLongDateTime(value) {
  const date = formatLongDate(value);
  if (!date) return "";
  return `${date} - ${formatClock(value)}`;
}

/** "Jan 05" for the status row ("Delivered, Jan 05") */
export function formatShortDate(value) {
  const d = toDate(value);
  if (!d) return "";
  return `${MONTHS[d.getMonth()]} ${String(d.getDate()).padStart(2, "0")}`;
}

const GREEN = "#16A34A";
const RED = "#DC2626";
const ORANGE = "#F59E0B";

const STAGE_ORDER = ["confirmed", "packed", "shipped", "attempted", "out", "delivered", "cancelled"];
const RANK = { pending: 0, confirmed: 1, packed: 2, out_for_delivery: 3, delivered: 4, cancelled: -1 };

const CANCEL_BY = {
  customer: "You cancelled this order.",
  seller: "The seller could not fulfil this order.",
  admin: "This order was cancelled by Anushka Connect.",
  system: "This order was cancelled automatically.",
};

function courierStage(code) {
  const c = String(code || "").toUpperCase();
  if (c === "DELIVERED") return "delivered";
  if (c === "OUT_FOR_DELIVERY") return "out";
  if (c === "UNDELIVERED") return "attempted";
  if (c === "CANCELLED" || c === "CANCELED") return null; // the order's own cancel line says it
  return "shipped";
}

/**
 * @returns {{ status: string, stages: Array<{ key: string, title: string, at: any, color: string, events: Array<{ text: string, at: any, sub?: string }> }> }}
 */
export function buildOrderTimeline(order) {
  const status = getLegacyStatusFromOrder(order);
  const cancelled = status === "cancelled";
  const rank = RANK[status] ?? 0;
  const isCourier = order?.fulfillmentType === "SHIPROCKET";
  const sr = order?.shiprocket || {};

  const buckets = {};
  const add = (stage, text, at, sub) => {
    if (!buckets[stage]) buckets[stage] = [];
    buckets[stage].push({ text, at: at || null, sub: sub || "" });
  };
  // A step counts when its time exists, or (for a live order) when the status says it is already past.
  const reached = (min, at) => Boolean(at) || (!cancelled && rank >= min);

  // ----- placed + seller confirmed + rider assigned -----
  add("confirmed", "Your order has been placed.", order?.createdAt);
  const confirmedAt = order?.sellerAcceptedAt || order?.acceptedAt;
  if (reached(1, confirmedAt)) add("confirmed", "Seller has confirmed your order.", confirmedAt);
  if (!isCourier && order?.assignedAt) add("confirmed", "A delivery partner has been assigned to your order.", order.assignedAt);

  if (isCourier) {
    const history = Array.isArray(sr.history) ? sr.history.slice() : [];
    history.sort((a, b) => new Date(a?.timestamp || 0) - new Date(b?.timestamp || 0));
    const seen = new Set();
    for (const ev of history) {
      const stage = courierStage(ev?.code || ev?.status);
      if (!stage || !ev?.status) continue;
      const key = `${ev.code || ev.status}|${ev.timestamp}`;
      if (seen.has(key)) continue;
      seen.add(key);
      add(stage, ev.status, ev.timestamp, ev.location ? String(ev.location) : "");
    }
    if (!buckets.shipped?.some((e) => e.at) && reached(2, sr.shippedAt || sr.pickupScheduledAt)) {
      add("shipped", "Your item has been shipped.", sr.shippedAt || sr.pickupScheduledAt);
    }
    if (!buckets.out && status === "out_for_delivery") add("out", "Your item is out for delivery.", order?.outForDeliveryAt);
    if (!buckets.delivered && (status === "delivered" || sr.deliveredAt)) add("delivered", "Your item has been delivered.", sr.deliveredAt || order?.deliveredAt);
  } else {
    if (reached(2, order?.pickupReadyAt)) add("packed", "Your item is packed and ready for pickup.", order?.pickupReadyAt);
    if (order?.pickupConfirmedAt) add("packed", "Your item has been picked up by the delivery partner.", order.pickupConfirmedAt);
    if (reached(3, order?.outForDeliveryAt)) add("out", "Your item is out for delivery.", order?.outForDeliveryAt || order?.pickupConfirmedAt);
    if (status === "delivered" || order?.deliveredAt) add("delivered", "Your item has been delivered.", order?.deliveredAt);
  }

  if (cancelled) {
    const who = CANCEL_BY[order?.cancelledBy] || "This order was cancelled.";
    const at = order?.cancelledAt || order?.upiExpiryCancelledAt || order?.updatedAt;
    add("cancelled", who, at, order?.cancelReason ? `Reason: ${String(order.cancelReason).trim()}` : "");
  }

  // courier name + tracking id go first inside "Shipped", only once the parcel really is on its way
  if (isCourier && buckets.shipped?.length && (sr.awb || sr.courierName)) {
    const parts = [sr.courierName, sr.awb ? `Tracking ID: ${sr.awb}` : ""].filter(Boolean);
    buckets.shipped.unshift({ text: parts.join(" - "), at: null, sub: "", plain: true });
  }

  const TITLES = {
    confirmed: confirmedAt || rank >= 1 ? "Order Confirmed" : "Order Placed",
    packed: "Packed",
    shipped: "Shipped",
    attempted: "Delivery Attempted",
    out: "Out For Delivery",
    delivered: "Delivered",
    cancelled: "Cancelled",
  };
  const COLORS = { attempted: ORANGE, cancelled: RED };

  const stages = STAGE_ORDER.filter((k) => buckets[k]?.length).map((k) => {
    const events = buckets[k];
    const first = events.find((e) => e.at);
    return { key: k, title: TITLES[k], at: first?.at || null, color: COLORS[k] || GREEN, events };
  });

  // courier scans can repeat (attempt today, out for delivery tomorrow): when every step has a time, go by time
  // ("Cancelled" always stays last).
  if (stages.length > 1 && stages.every((st) => st.at)) {
    stages.sort((x, y) => {
      if (x.key === "cancelled") return 1;
      if (y.key === "cancelled") return -1;
      return new Date(x.at) - new Date(y.at) || STAGE_ORDER.indexOf(x.key) - STAGE_ORDER.indexOf(y.key);
    });
  }

  return { status, stages };
}

/** The one-line status shown in the box under the order id. */
export function orderStatusLine(order, { awaitingPayment = false } = {}) {
  const status = getLegacyStatusFromOrder(order);
  if (status === "delivered") {
    const on = formatShortDate(order?.deliveredAt || order?.shiprocket?.deliveredAt);
    return { label: on ? `Delivered, ${on}` : "Delivered", tone: "green", icon: "check" };
  }
  if (status === "cancelled") {
    const at = formatShortDate(order?.cancelledAt || order?.upiExpiryCancelledAt || order?.updatedAt);
    return { label: at ? `Cancelled, ${at}` : "Cancelled", tone: "red", icon: "x" };
  }
  if (awaitingPayment) return { label: "Payment pending", tone: "amber", icon: "clock" };
  if (status === "out_for_delivery") return { label: "Out for delivery", tone: "blue", icon: "truck" };
  if (status === "packed") return { label: order?.fulfillmentType === "SHIPROCKET" ? "Shipment booked" : "Packed", tone: "blue", icon: "package" };
  if (status === "confirmed") return { label: "Order confirmed", tone: "blue", icon: "check" };
  return { label: "Order placed", tone: "amber", icon: "clock" };
}
