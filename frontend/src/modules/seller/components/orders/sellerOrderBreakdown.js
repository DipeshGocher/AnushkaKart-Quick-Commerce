/**
 * The money breakdown of ONE order, as the seller needs to read it.
 *
 * The single source of truth is `order.paymentBreakdown` (what the finance engine froze when the order was
 * placed). `order.pricing` is only a fallback for very old orders that have no breakdown.
 *
 *   Customer pays   = product amount + delivery fee + handling fee (+ COD fee, GST) - discount
 *   Seller earns    = product amount - admin commission            (delivery / handling fee are NOT the seller's)
 */
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

export function buildSellerOrderBreakdown(order = {}) {
  const pb = order.paymentBreakdown || {};
  const p = order.pricing || {};
  const hasBreakdown = num(pb.productSubtotal) > 0 || num(pb.grandTotal) > 0;

  const productAmount = hasBreakdown ? num(pb.productSubtotal) : num(p.subtotal);
  const deliveryFee = hasBreakdown ? num(pb.deliveryFeeCharged) : num(p.deliveryFee);
  const handlingFee = hasBreakdown ? num(pb.handlingFeeCharged) : num(p.platformFee);
  const codFee = hasBreakdown ? num(pb.codFeeCharged) : num(p.codFee);
  const gst = hasBreakdown ? num(pb.taxTotal) : num(p.gst);
  const discount = hasBreakdown ? num(pb.discountTotal) : num(p.discount);

  const computedTotal = round2(productAmount + deliveryFee + handlingFee + codFee + gst - discount);
  const customerTotal = num(pb.grossTotal) > 0 ? num(pb.grossTotal) : computedTotal || num(p.total ?? order.total);

  const commission = num(pb.adminProductCommissionTotal);
  const sellerEarning = num(pb.sellerPayoutTotal);
  const commissionPercent = productAmount > 0 ? round2((commission / productAmount) * 100) : 0;

  const status = String(order.status || "").toLowerCase();
  const cancelled = status === "cancelled" || String(order.workflowStatus || "") === "CANCELLED";
  // the earning card is shown whenever the finance engine produced a payout figure for a live order
  const showEarning = !cancelled && (sellerEarning > 0 || commission > 0);

  const payoutHeld =
    order.settlementStatus?.sellerPayout === "HOLD" || order.financeFlags?.sellerPayoutHeld === true;

  return {
    productAmount,
    deliveryFee,
    handlingFee,
    codFee,
    gst,
    discount,
    customerTotal,
    commission,
    commissionPercent,
    sellerEarning,
    showEarning,
    payoutHeld,
    delivered: status === "delivered",
  };
}

export const formatRupees = (n) =>
  `₹${num(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
