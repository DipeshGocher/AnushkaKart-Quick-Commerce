/**
 * COD advance on an order: part of a Cash on Delivery order paid online first (the server decides it).
 * These only read the order, for showing it.
 */

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

/** null when the order has no advance. `cashDue` is what is still to be paid in cash on delivery. */
export function getCodAdvance(order) {
  const advance = order?.codAdvance;
  const amount = round2(advance?.amount);
  if (!advance?.status) return null;
  const total = Number(
    order?.paymentBreakdown?.grandTotal ?? order?.pricing?.total ?? 0,
  );
  return {
    amount,
    status: advance.status,
    cashDue: round2(Math.max(total - amount, 0)),
    pending: advance.status === "PENDING" && String(order?.status || "").toLowerCase() !== "cancelled",
  };
}

export const COD_ADVANCE_STATUS_LABEL = {
  PENDING: "Not paid",
  PAID: "Paid online",
  REFUNDED: "Given back to wallet",
  FORFEITED: "Not refundable (kept)",
};

/**
 * Cancelling an order whose advance is paid: whose side the reason is on decides where the money goes.
 * Returns the extra fields for the status update request.
 */
export function keepAdvanceFlag(order, ask = (message) => window.confirm(message)) {
  const info = getCodAdvance(order);
  if (info?.status !== "PAID" || !(info.amount > 0)) return {};
  const keep = ask(
    `This order has a COD advance of ₹${info.amount}. The order will be cancelled either way.\n\n` +
      "OK = the CUSTOMER's reason (refused, did not take it, or asked to cancel): keep the advance.\n" +
      "Cancel = our side's reason: give the advance back to the customer's wallet.",
  );
  return keep ? { keepCodAdvance: true } : {};
}
