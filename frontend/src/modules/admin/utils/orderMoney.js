/**
 * Order money, for the admin: who gets what from ONE order.
 *
 *   customer pays   = product + delivery fee + handling fee (+ COD fee, GST) - discount
 *   seller earns    = product - admin commission
 *   platform keeps  = commission + delivery fee + handling fee (+ COD fee) - rider / courier cost - coupon
 *
 * The source is `order.paymentBreakdown` (frozen when the order was placed). When the platform's real net has
 * already been booked (`order.platformEarning.net`, set at delivery) that exact figure is used; before that the
 * same formula gives an estimate and `estimated` says so.
 */
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** "12 MG Road, Indore, Madhya Pradesh 452001" without saying the same city / state / pincode twice. */
export function joinAddressParts(address = {}) {
  const a = address && typeof address === "object" ? address : {};
  const text = (v) => (v == null ? "" : String(v).trim());
  const parts = [];
  const add = (v) => {
    const t = text(v);
    if (!t) return;
    // already written inside a longer part we kept? then it is a repeat
    if (parts.some((p) => p.toLowerCase().includes(t.toLowerCase()))) return;
    parts.push(t);
  };
  add(a.address);
  add(a.landmark);
  add(a.city);
  add(a.state);
  add(a.pincode);
  return parts.join(", ");
}

const SELLER_PAYOUT_LABEL = {
  HOLD: "On hold until the return window closes",
  PENDING: "Released, moves to the seller's balance",
  PROCESSING: "Being paid to the seller's balance",
  COMPLETED: "In the seller's balance",
  FAILED: "Payout failed, needs attention",
  CANCELLED: "No payout (cancelled)",
  NOT_APPLICABLE: "No payout",
};

const DISTANCE_SOURCE_NOTE = {
  route: { text: "measured on the road", estimated: false },
  no_customer_location: { text: "the customer's address had no map location, so only the base charge was applied", estimated: true },
  no_store_location: { text: "the store has no map pin, so 5 km was assumed", estimated: true },
  route_unavailable: { text: "the road distance could not be measured, so 5 km was assumed", estimated: true },
  too_far_capped: { text: "the address was more than 25 km away, so it was billed as 5 km", estimated: true },
};

/** The distance behind the delivery charge and the rider's pay, and whether it is a real measurement. */
export function describeDistance(order = {}) {
  if (order.fulfillmentType === "SHIPROCKET") return null; // a courier order has no rider distance
  const pb = order.paymentBreakdown || {};
  const source = pb.distanceSource || null;
  const km = num(pb.distanceKmActual);
  const known = source ? DISTANCE_SOURCE_NOTE[source] : null;
  if (!source) {
    return { km, text: "distance was not recorded for this (older) order", estimated: false, recorded: false };
  }
  return { km, text: known?.text || source, estimated: Boolean(known?.estimated), recorded: true };
}

export function buildOrderMoneySplit(order = {}) {
  const pb = order.paymentBreakdown || {};
  const p = order.pricing || {};
  const hasBreakdown = num(pb.productSubtotal) > 0 || num(pb.grandTotal) > 0;

  const productAmount = hasBreakdown ? num(pb.productSubtotal) : num(p.subtotal);
  const deliveryFee = hasBreakdown ? num(pb.deliveryFeeCharged) : num(p.deliveryFee);
  const handlingFee = hasBreakdown ? num(pb.handlingFeeCharged) : num(p.platformFee);
  const codFee = hasBreakdown ? num(pb.codFeeCharged) : num(p.codFee);
  const gst = hasBreakdown ? num(pb.taxTotal) : num(p.gst);
  const discount = hasBreakdown ? num(pb.discountTotal) : num(p.discount);
  const customerTotal =
    num(pb.grossTotal) > 0
      ? num(pb.grossTotal)
      : round2(productAmount + deliveryFee + handlingFee + codFee + gst - discount) || num(p.total);

  const commission = num(pb.adminProductCommissionTotal);
  const commissionPercent = productAmount > 0 ? round2((commission / productAmount) * 100) : 0;
  const status = String(order.status || "").toLowerCase();
  const cancelled = status === "cancelled" || String(order.workflowStatus || "") === "CANCELLED";
  const delivered = status === "delivered";
  const sellerEarning = cancelled ? 0 : num(pb.sellerPayoutTotal);
  const isCourier = order.fulfillmentType === "SHIPROCKET";

  // what the delivery cost the platform: the local rider's pay, or the courier's freight
  let deliveryCost = 0;
  let deliveryCostLabel = "Rider earns";
  let deliveryCostEstimated = false;
  if (isCourier) {
    deliveryCostLabel = "Courier freight";
    const known = order.shiprocket?.freightCharge;
    if (known !== null && known !== undefined && Number.isFinite(Number(known))) {
      deliveryCost = num(known);
    } else {
      deliveryCost = num(pb.courierDeliveryFee ?? deliveryFee) + codFee;
      deliveryCostEstimated = true;
    }
  } else {
    deliveryCost = num(pb.riderPayoutTotal);
  }

  const computedNet = round2(commission + deliveryFee + handlingFee + codFee - deliveryCost - Math.max(0, discount));
  const bookedNet = order.platformEarning?.net;
  const hasBooked = bookedNet !== null && bookedNet !== undefined && Number.isFinite(Number(bookedNet));
  // a cancelled order is refunded in full: nobody keeps or earns anything from it
  const platformNet = cancelled ? 0 : hasBooked ? num(bookedNet) : computedNet;

  let sellerPayoutNote = "";
  if (cancelled) sellerPayoutNote = "No payout, the order was cancelled";
  else if (!delivered) sellerPayoutNote = "Paid after the order is delivered";
  else {
    const held = order.settlementStatus?.sellerPayout === "HOLD" || order.financeFlags?.sellerPayoutHeld === true;
    const key = held ? "HOLD" : order.settlementStatus?.sellerPayout || "PENDING";
    sellerPayoutNote = SELLER_PAYOUT_LABEL[key] || "Payout pending";
  }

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
    sellerPayoutNote,
    deliveryCost,
    deliveryCostLabel,
    deliveryCostEstimated,
    platformNet,
    platformNetEstimated: !hasBooked || deliveryCostEstimated,
    cancelled,
    delivered,
    isCod: String(order.paymentMode || "").toUpperCase() === "COD",
    distance: describeDistance(order),
    hasBreakdown,
  };
}
