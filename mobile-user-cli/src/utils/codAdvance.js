/**
 * COD advance on an order: part of a Cash on Delivery order paid online first (the server decides it).
 * Same as frontend/src/shared/utils/codAdvance.js (only for showing it).
 */

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

/** null when the order has no advance. `cashDue` is what is still to be paid in cash on delivery. */
export function getCodAdvance(order) {
  const advance = order?.codAdvance;
  if (!advance?.status) return null;
  const amount = round2(advance.amount);
  const total = Number(order?.paymentBreakdown?.grandTotal ?? order?.pricing?.total ?? 0);
  return {
    amount,
    status: advance.status,
    cashDue: round2(Math.max(total - amount, 0)),
    pending: advance.status === "PENDING" && String(order?.status || "").toLowerCase() !== "cancelled",
  };
}

export const COD_ADVANCE_LABEL = {
  PENDING: "Advance to pay",
  PAID: "Advance paid",
  REFUNDED: "Advance given back to your wallet",
  FORFEITED: "Advance (not refundable)",
};
