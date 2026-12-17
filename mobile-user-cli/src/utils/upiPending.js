// Port of customer/utils/upiPending.js: what to show for an order paid by UPI QR.
export function paymentPendingView(order) {
  if (!order) return "loading";
  const cancelled = order.status === "cancelled" || order.workflowStatus === "CANCELLED";
  if (cancelled) return "cancelled";
  if (order.paymentStatus === "PAID") return "approved";
  if (order.paymentStatus === "REJECTED") return "rejected";
  return "waiting";
}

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
