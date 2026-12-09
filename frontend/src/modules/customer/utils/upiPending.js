/** What the customer should see for an order that was paid by UPI QR (waiting page). */
export function paymentPendingView(order) {
  if (!order) return "loading";
  const cancelled = order.status === "cancelled" || order.workflowStatus === "CANCELLED";
  if (cancelled) return "cancelled";
  if (order.paymentStatus === "PAID") return "approved";
  if (order.paymentStatus === "REJECTED") return "rejected";
  return "waiting";
}

/** An order that is only waiting for admin to approve its UPI payment (not a placed order yet). */
export function isAwaitingUpiApproval(order) {
  return Boolean(
    order &&
      order.paymentMode === "UPI_QR" &&
      order.paymentStatus === "AWAITING_VERIFICATION" &&
      order.utrNumber &&
      order.status !== "cancelled" &&
      order.workflowStatus !== "CANCELLED",
  );
}
