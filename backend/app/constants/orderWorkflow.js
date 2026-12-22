/**
 * Canonical workflow statuses for Quick Commerce orders (v2).
 * Legacy `status` on Order is kept in sync for admin / older UIs.
 */
export const WORKFLOW_STATUS = {
  CREATED: "CREATED",
  SELLER_PENDING: "SELLER_PENDING",
  SELLER_ACCEPTED: "SELLER_ACCEPTED",
  DELIVERY_SEARCH: "DELIVERY_SEARCH",
  DELIVERY_ASSIGNED: "DELIVERY_ASSIGNED",
  PICKUP_READY: "PICKUP_READY",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
  CANCELLED: "CANCELLED",
};

/** Milliseconds — override via env in services (Default: 5 minutes / 300000ms) */
export const DEFAULT_SELLER_TIMEOUT_MS = () =>
  parseInt(process.env.SELLER_TIMEOUT_MS || "300000", 10);
/**
 * The seller's "quick answer" window (5 min): the new-order popup counts down to it, then the order shows as
 * late. The order is NOT cancelled then: it stays Pending so the seller (or admin) can still confirm it from
 * the status dropdown. It is cancelled by the system only after this much longer limit (default 48 hours).
 */
export const DEFAULT_SELLER_AUTO_CANCEL_MS = () =>
  parseInt(process.env.SELLER_AUTO_CANCEL_MS || String(48 * 60 * 60 * 1000), 10);
export const DEFAULT_DELIVERY_TIMEOUT_MS = () =>
  parseInt(process.env.DELIVERY_TIMEOUT_MS || "60000", 10);

/**
 * Return-pickup broadcast assignment knobs — mirror the
 * delivery-search state machine so returns get the same
 * scheduler / radius-expansion / give-up semantics.
 */
export const DEFAULT_RETURN_PICKUP_TIMEOUT_MS = () =>
  parseInt(process.env.RETURN_PICKUP_TIMEOUT_MS || "60000", 10);
export const RETURN_PICKUP_SEARCH_MAX_ATTEMPTS = () =>
  parseInt(process.env.RETURN_PICKUP_MAX_ATTEMPTS || "3", 10);
export const INITIAL_RETURN_PICKUP_RADIUS_M = () =>
  parseInt(process.env.INITIAL_RETURN_PICKUP_RADIUS_METERS || "5000", 10);
export const RETURN_PICKUP_RADIUS_MULTIPLIER = () =>
  parseFloat(process.env.RETURN_PICKUP_RADIUS_MULTIPLIER || "1.5");

/**
 * Is this order still waiting to be confirmed (by the seller, or by the admin for the seller)? A UPI QR order whose
 * payment the admin has not verified yet counts too. Such an order may only be looked at (details, customer, address,
 * price) or cancelled: booking a courier or choosing a rider has to wait until it is confirmed.
 */
export function isAwaitingConfirmation(order) {
  if (!order) return false;
  const status = String(order.status || "").toLowerCase();
  if (status === "cancelled" || status === "delivered") return false;
  if (status === "pending") return true;
  if (order.workflowStatus === WORKFLOW_STATUS.CREATED || order.workflowStatus === WORKFLOW_STATUS.SELLER_PENDING) return true;
  return order.paymentMode === "UPI_QR" && order.paymentStatus === "AWAITING_VERIFICATION";
}

export const CONFIRM_FIRST_MESSAGE =
  "This order is still pending. Confirm the order first; after that you can book the courier or assign a rider.";

/**
 * Map workflow -> legacy `status` string (existing enum on Order schema).
 */
export function legacyStatusFromWorkflow(workflowStatus) {
  switch (workflowStatus) {
    case WORKFLOW_STATUS.CREATED:
      return "pending";
    case WORKFLOW_STATUS.SELLER_PENDING:
      return "pending";
    case WORKFLOW_STATUS.SELLER_ACCEPTED:
      return "confirmed";
    case WORKFLOW_STATUS.DELIVERY_SEARCH:
      return "confirmed";
    case WORKFLOW_STATUS.DELIVERY_ASSIGNED:
      return "confirmed";
    case WORKFLOW_STATUS.PICKUP_READY:
      return "packed";
    case WORKFLOW_STATUS.OUT_FOR_DELIVERY:
      return "out_for_delivery";
    case WORKFLOW_STATUS.DELIVERED:
      return "delivered";
    case WORKFLOW_STATUS.CANCELLED:
      return "cancelled";
    default:
      return "pending";
  }
}

/**
 * Infer workflow from legacy `status` when workflowVersion < 2 or missing workflowStatus.
 */
export function workflowFromLegacyStatus(legacy) {
  const s = (legacy || "").toLowerCase();
  if (s === "pending") return WORKFLOW_STATUS.SELLER_PENDING;
  if (s === "confirmed") return WORKFLOW_STATUS.DELIVERY_SEARCH;
  if (s === "packed") return WORKFLOW_STATUS.DELIVERY_ASSIGNED;
  if (s === "out_for_delivery") return WORKFLOW_STATUS.OUT_FOR_DELIVERY;
  if (s === "delivered") return WORKFLOW_STATUS.DELIVERED;
  if (s === "cancelled") return WORKFLOW_STATUS.CANCELLED;
  return WORKFLOW_STATUS.SELLER_PENDING;
}
