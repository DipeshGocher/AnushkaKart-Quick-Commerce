/**
 * Is this order's seller payout still waiting for the return window?
 *
 * `settlementStatus.sellerPayout` is the truth ("HOLD" until released, then "COMPLETED" / "CANCELLED").
 * `financeFlags.sellerPayoutHeld` is only a mirror of it, and older orders kept the mirror switched on after the
 * money had already moved to the seller's balance. So the mirror counts only while the payout is not finished.
 */
export function isSellerPayoutHeld(order) {
  const state = order?.settlementStatus?.sellerPayout;
  if (state === "HOLD") return true;
  if (state === "COMPLETED" || state === "CANCELLED" || state === "NOT_APPLICABLE") return false;
  return order?.financeFlags?.sellerPayoutHeld === true;
}
