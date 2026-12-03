import mongoose from "mongoose";
import Seller from "../models/seller.js";
import Category from "../models/category.js";
import { distanceMeters } from "../utils/geoUtils.js";
import { getCachedRoute } from "./mapsRouteService.js";
import {
  HANDLING_FEE_STRATEGY,
  isWalletRedemptionReducesPayableEnabled,
  isServerSideCouponEngineEnabled,
} from "../constants/finance.js";
import {
  calculateHandlingFee,
  generateOrderPaymentBreakdown,
  hydrateOrderItems,
} from "./finance/pricingService.js";
import { computeOrderDiscount } from "./finance/couponService.js";
import {
  isPincodeLocal,
  getLocalPincodeDetails,
  evaluateDeliveryEligibility,
  resolveProductDeliveryMode,
} from "./shipping/localPincodeService.js";
import { calculateShiprocketLiveRate } from "./shipping/shiprocketService.js";

function normalizeLocation(location = null) {
  const lat = Number(location?.lat);
  const lng = Number(location?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return { lat, lng };
}

export function groupHydratedItemsBySeller(hydratedItems = []) {
  const grouped = new Map();
  for (const item of hydratedItems) {
    const sellerId = String(item?.sellerId || "");
    if (!sellerId) {
      const err = new Error("Unable to resolve seller for one or more checkout items");
      err.statusCode = 400;
      throw err;
    }
    if (!grouped.has(sellerId)) {
      grouped.set(sellerId, []);
    }
    grouped.get(sellerId).push(item);
  }
  return grouped;
}

/**
 * How far is the customer from the store, for the delivery charge and the rider's pay?
 * `source` says how the number was got, so the admin can see whether it is a real road distance or an estimate:
 *   route                  the real road distance
 *   no_customer_location   the address has no map location: no distance, so only the base charge applies
 *   no_store_location      the store has no map pin: 5 km is assumed
 *   route_unavailable      the route could not be measured: 5 km is assumed
 *   too_far_capped         more than 25 km inside a local zone: billed as 5 km
 *   courier                a courier (Shiprocket) order: no distance is used
 */
export async function computeDistanceKmForSeller({ sellerId, addressLocation, session = null, isLocal = true }) {
  const normalizedLocation = normalizeLocation(addressLocation);
  if (!normalizedLocation) {
    return {
      distanceKm: 0,
      route: { distanceMeters: 0, duration: 0, polyline: '' },
      sellerLocation: { lat: 0, lng: 0 },
      source: isLocal ? "no_customer_location" : "courier",
    };
  }

  let query = Seller.findById(sellerId).select("location serviceRadius shopName").lean();
  if (session) query.session(session);
  const seller = await query;

  if (!seller) {
    const err = new Error("Seller not found");
    err.statusCode = 404;
    throw err;
  }
  const coords = seller?.location?.coordinates;
  // [0, 0] is the "never set" default of a store location, not a real place: measuring from it gives a distance of
  // thousands of km. Treat it like a missing location.
  const storePinMissing =
    !Array.isArray(coords) ||
    coords.length < 2 ||
    (Math.abs(Number(coords[0])) < 1e-5 && Math.abs(Number(coords[1])) < 1e-5);
  if (storePinMissing) {
    return {
      distanceKm: isLocal ? 5 : 0,
      route: { distanceMeters: isLocal ? 5000 : 0, duration: 0, polyline: '' },
      sellerLocation: { lat: 0, lng: 0 },
      source: isLocal ? "no_store_location" : "courier",
    };
  }

  const [sellerLng, sellerLat] = coords;
  
  // Get actual road distance
  let distanceKm = isLocal ? 5 : 0;
  let finalRoute = null;
  let source = isLocal ? "route" : "courier";
  try {
    const route = await getCachedRoute(
      { lat: Number(sellerLat), lng: Number(sellerLng) },
      normalizedLocation
    );
    if (route && route.distanceMeters != null) {
      distanceKm = Number((route.distanceMeters / 1000).toFixed(3));
      finalRoute = route;
    } else {
      distanceKm = isLocal ? 5 : 0;
      finalRoute = { distanceMeters: isLocal ? 5000 : 0, duration: 0, polyline: '' };
      if (isLocal) source = "route_unavailable";
    }
  } catch (error) {
    // If route calculation fails or degrades, default gracefully without blocking local checkout
    distanceKm = isLocal ? 5 : 0;
    finalRoute = { distanceMeters: isLocal ? 5000 : 0, duration: 0, polyline: '' };
    if (isLocal) source = "route_unavailable";
  }
  
  // For local orders where customer and seller share approved local pincodes,
  // do not block checkout with seller.serviceRadius (serviceRadius is reserved
  // exclusively for matching nearby delivery riders to the store).
  // If GPS coordinates have a wide disparity (> 25km) within the same local delivery zone,
  // cap local billing distance to a standard local radius (5km) so customer is not overcharged.
  const effectiveDistanceKm = isLocal ? (distanceKm > 25 ? 5 : Math.max(1, distanceKm)) : 0;
  if (isLocal && distanceKm > 25 && source === "route") source = "too_far_capped";

  return {
    distanceKm: effectiveDistanceKm,
    route: finalRoute || { distanceMeters: effectiveDistanceKm * 1000, duration: 0, polyline: '' },
    sellerLocation: { lat: Number(sellerLat), lng: Number(sellerLng) },
    source
  };
}

function sumField(rows, field) {
  return Number(
    rows.reduce((sum, row) => sum + Number(row?.[field] || 0), 0).toFixed(2),
  );
}

function round2(value) {
  return Number((Number(value || 0)).toFixed(2));
}

function buildAggregateBreakdown(sellerBreakdowns = []) {
  const aggregate = {
    currency: sellerBreakdowns[0]?.currency || "INR",
    productSubtotal: sumField(sellerBreakdowns, "productSubtotal"),
    deliveryFeeCharged: sumField(sellerBreakdowns, "deliveryFeeCharged"),
    handlingFeeCharged: sumField(sellerBreakdowns, "handlingFeeCharged"),
    // COD fee: `codFeeQuote` is what Shiprocket would add if the customer pays by COD (shown on the payment
    // page); `codFeeCharged` is what is really in the total (only when the order is placed as COD).
    codFeeQuote: sumField(sellerBreakdowns, "codFeeQuote"),
    codFeeCharged: sumField(sellerBreakdowns, "codFeeCharged"),
    tipTotal: sumField(sellerBreakdowns, "tipTotal"),
    discountTotal: sumField(sellerBreakdowns, "discountTotal"),
    taxTotal: sumField(sellerBreakdowns, "taxTotal"),
    grandTotal: sumField(sellerBreakdowns, "grandTotal"),
    // Audit Phase 4 (C-1): expose pre-wallet `grossTotal`, the per-checkout
    // `walletAmount` redeemed, and the post-wallet `payableAmount` so the
    // frontend can render the customer-payable line without doing client
    // math. `grandTotal` and `payableAmount` are identical when the flag
    // is on; when the flag is off `payableAmount === grossTotal === grandTotal`.
    grossTotal: sumField(sellerBreakdowns, "grossTotal"),
    walletAmount: sumField(sellerBreakdowns, "walletAmount"),
    payableAmount: sumField(sellerBreakdowns, "payableAmount"),
    sellerPayoutTotal: sumField(sellerBreakdowns, "sellerPayoutTotal"),
    adminProductCommissionTotal: sumField(sellerBreakdowns, "adminProductCommissionTotal"),
    riderPayoutBase: sumField(sellerBreakdowns, "riderPayoutBase"),
    riderPayoutDistance: sumField(sellerBreakdowns, "riderPayoutDistance"),
    riderPayoutBonus: sumField(sellerBreakdowns, "riderPayoutBonus"),
    riderTipAmount: sumField(sellerBreakdowns, "riderTipAmount"),
    riderPayoutTotal: sumField(sellerBreakdowns, "riderPayoutTotal"),
    platformLogisticsMargin: sumField(sellerBreakdowns, "platformLogisticsMargin"),
    platformTotalEarning: sumField(sellerBreakdowns, "platformTotalEarning"),
    codCollectedAmount: sumField(sellerBreakdowns, "codCollectedAmount"),
    codRemittedAmount: sumField(sellerBreakdowns, "codRemittedAmount"),
    codPendingAmount: sumField(sellerBreakdowns, "codPendingAmount"),
    distanceKmActual: sumField(sellerBreakdowns, "distanceKmActual"),
    distanceKmRounded: sumField(sellerBreakdowns, "distanceKmRounded"),
    snapshots: {
      perSeller: sellerBreakdowns.map((row, index) => ({
        index,
        sellerId: row.sellerId,
        snapshots: row.snapshots || {},
      })),
    },
    lineItems: sellerBreakdowns.flatMap((row) =>
      (Array.isArray(row.lineItems) ? row.lineItems : []).map((lineItem) => ({
        ...lineItem,
        sellerId: row.sellerId,
      })),
    ),
  };
  return aggregate;
}

function allocateCheckoutTipToSellerBreakdowns(
  sellerBreakdownEntries = [],
  totalTipAmount = 0,
) {
  const normalizedTip = round2(totalTipAmount);
  if (!Number.isFinite(normalizedTip) || normalizedTip <= 0 || sellerBreakdownEntries.length === 0) {
    return;
  }

  const totalBase = sellerBreakdownEntries.reduce(
    (sum, entry) => sum + Number(entry?.breakdown?.grandTotal || 0),
    0,
  );

  let allocatedSoFar = 0;
  sellerBreakdownEntries.forEach((entry, index) => {
    const breakdown = entry?.breakdown;
    if (!breakdown) return;

    let allocatedTip = 0;
    if (index === sellerBreakdownEntries.length - 1) {
      allocatedTip = round2(normalizedTip - allocatedSoFar);
    } else if (totalBase > 0) {
      allocatedTip = round2(
        (Number(breakdown.grandTotal || 0) / totalBase) * normalizedTip,
      );
      allocatedSoFar = round2(allocatedSoFar + allocatedTip);
    }

    breakdown.tipTotal = round2(Number(breakdown.tipTotal || 0) + allocatedTip);
    breakdown.riderTipAmount = round2(
      Number(breakdown.riderTipAmount || 0) + allocatedTip,
    );
    breakdown.riderPayoutTotal = round2(
      Number(breakdown.riderPayoutTotal || 0) + allocatedTip,
    );
    breakdown.grandTotal = round2(Number(breakdown.grandTotal || 0) + allocatedTip);
  });
}

async function computeGlobalHandlingFeeForCheckout(hydratedItems = [], { session = null } = {}) {
  const headerIds = Array.from(
    new Set(hydratedItems.map((item) => String(item?.headerCategoryId || "")).filter(Boolean)),
  );
  if (headerIds.length === 0) {
    return {
      handlingFeeCharged: 0,
      handlingCategoryUsed: null,
    };
  }

  const categoryQuery = Category.find({ _id: { $in: headerIds } })
    .select("_id name handlingFees handlingFeeType handlingFeeValue")
    .lean();
  if (session) categoryQuery.session(session);
  const categories = await categoryQuery;
  const categoryById = new Map(categories.map((category) => [String(category._id), category]));

  const handling = calculateHandlingFee(hydratedItems, {
    handlingFeeStrategy: HANDLING_FEE_STRATEGY.HIGHEST_CATEGORY_FEE,
    categoryById,
  });

  return {
    handlingFeeCharged: Number(handling.handlingFeeCharged || 0),
    handlingCategoryUsed: handling.handlingCategoryUsed || null,
  };
}

function applyGlobalHandlingFeeToSellerBreakdowns(
  sellerBreakdownEntries = [],
  globalHandling = { handlingFeeCharged: 0, handlingCategoryUsed: null },
) {
  const fee = Number(globalHandling?.handlingFeeCharged || 0);
  if (!Number.isFinite(fee) || fee <= 0 || sellerBreakdownEntries.length === 0) return;

  const usedHeaderId = String(globalHandling?.handlingCategoryUsed?.headerCategoryId || "");
  let chosenSellerId = null;
  if (usedHeaderId) {
    for (const entry of sellerBreakdownEntries) {
      const entryItems = Array.isArray(entry?.items) ? entry.items : [];
      if (entryItems.some((item) => String(item?.headerCategoryId || "") === usedHeaderId)) {
        chosenSellerId = entry.sellerId;
        break;
      }
    }
  }
  if (!chosenSellerId) {
    chosenSellerId = sellerBreakdownEntries[0]?.sellerId || null;
  }

  for (const entry of sellerBreakdownEntries) {
    const breakdown = entry?.breakdown;
    if (!breakdown) continue;

    const shouldCharge = chosenSellerId && entry.sellerId === chosenSellerId;
    const handlingFeeCharged = shouldCharge ? fee : 0;

    breakdown.handlingFeeCharged = handlingFeeCharged;
    breakdown.snapshots = breakdown.snapshots && typeof breakdown.snapshots === "object"
      ? breakdown.snapshots
      : {};
    breakdown.snapshots.handlingFeeStrategy = HANDLING_FEE_STRATEGY.HIGHEST_CATEGORY_FEE;
    breakdown.snapshots.handlingCategoryUsed = shouldCharge
      ? globalHandling.handlingCategoryUsed || {}
      : {};

    const productSubtotal = Number(breakdown.productSubtotal || 0);
    const deliveryFeeCharged = Number(breakdown.deliveryFeeCharged || 0);
    const discountTotal = Number(breakdown.discountTotal || 0);
    const taxTotal = Number(breakdown.taxTotal || 0);
    const riderPayoutTotal = Number(breakdown.riderPayoutTotal || 0);
    const adminProductCommissionTotal = Number(breakdown.adminProductCommissionTotal || 0);

    // Audit Phase 4 (C-1): handling-fee re-compute resets grandTotal to the
    // pre-tip, pre-wallet value. Wallet allocation is applied later (after
    // `allocateCheckoutTipToSellerBreakdowns`) by
    // `applyWalletAllocationToSellerBreakdowns` so it can clamp against the
    // full payable (gross + tip), matching the frontend's clamp.
    const grossTotal = round2(
      productSubtotal + deliveryFeeCharged + handlingFeeCharged - discountTotal + taxTotal,
    );

    breakdown.grossTotal = grossTotal;
    breakdown.grandTotal = grossTotal;
    breakdown.payableAmount = grossTotal;
    breakdown.walletAmount = 0;
    breakdown.platformLogisticsMargin = round2(
      deliveryFeeCharged + handlingFeeCharged - riderPayoutTotal,
    );
    breakdown.platformTotalEarning = round2(
      adminProductCommissionTotal + breakdown.platformLogisticsMargin,
    );
  }
}

// Audit Phase 5 (H-6): when the server-side coupon engine returns
// `freeDelivery: true`, zero out the customer-facing delivery fee on
// every seller breakdown. The rider keeps their full payout (the
// platform absorbs the campaign cost), so we only adjust
// `deliveryFeeCharged`, `grossTotal`, `grandTotal`, `payableAmount`,
// and `platformLogisticsMargin`. Runs AFTER handling-fee allocation
// (so `grossTotal` exists) and BEFORE tip/wallet allocation (so they
// allocate against the post-rebate grandTotal).
function applyFreeDeliveryToSellerBreakdowns(sellerBreakdownEntries = []) {
  for (const entry of sellerBreakdownEntries) {
    const breakdown = entry?.breakdown;
    if (!breakdown) continue;
    const oldDeliveryFee = round2(Number(breakdown.deliveryFeeCharged || 0));
    if (oldDeliveryFee <= 0) {
      breakdown.snapshots = breakdown.snapshots && typeof breakdown.snapshots === "object"
        ? breakdown.snapshots
        : {};
      breakdown.snapshots.freeDeliveryRebate = 0;
      continue;
    }
    breakdown.deliveryFeeCharged = 0;
    breakdown.grossTotal = round2(Number(breakdown.grossTotal || 0) - oldDeliveryFee);
    breakdown.grandTotal = round2(Number(breakdown.grandTotal || 0) - oldDeliveryFee);
    breakdown.payableAmount = breakdown.grandTotal;
    const handlingFeeCharged = Number(breakdown.handlingFeeCharged || 0);
    const riderPayoutTotal = Number(breakdown.riderPayoutTotal || 0);
    const adminProductCommissionTotal = Number(breakdown.adminProductCommissionTotal || 0);
    // Platform now collects only the handling fee against the rider
    // payout — typically a loss, which is the campaign cost we want to
    // attribute to the free-delivery coupon for finance reconciliation.
    breakdown.platformLogisticsMargin = round2(handlingFeeCharged - riderPayoutTotal);
    breakdown.platformTotalEarning = round2(
      adminProductCommissionTotal + breakdown.platformLogisticsMargin,
    );
    breakdown.snapshots = breakdown.snapshots && typeof breakdown.snapshots === "object"
      ? breakdown.snapshots
      : {};
    breakdown.snapshots.freeDeliveryRebate = oldDeliveryFee;
  }
}

// COD fee (the "COD charges" line of Flipkart-style checkouts). Shiprocket charges extra for Cash on Delivery;
// the customer who picks COD pays exactly that extra, so the platform is not out of pocket. It is added only
// when the order is really placed as COD (paymentMode === "COD"), on the courier shipment that carries it, and
// it runs before tip / wallet allocation so they clamp against the final payable amount.
function applyCodFeeToSellerBreakdowns(sellerBreakdownEntries = [], paymentMode = null) {
  for (const entry of sellerBreakdownEntries) {
    const breakdown = entry?.breakdown;
    if (!breakdown) continue;
    const quote = round2(Number(breakdown.codFeeQuote || 0));
    const fee = paymentMode === "COD" && entry.fulfillmentType === "SHIPROCKET" ? quote : 0;
    breakdown.codFeeCharged = fee;
    if (fee <= 0) continue;
    breakdown.grossTotal = round2(Number(breakdown.grossTotal || 0) + fee);
    breakdown.grandTotal = round2(Number(breakdown.grandTotal || 0) + fee);
    breakdown.payableAmount = breakdown.grandTotal;
    breakdown.platformLogisticsMargin = round2(Number(breakdown.platformLogisticsMargin || 0) + fee);
    breakdown.platformTotalEarning = round2(Number(breakdown.platformTotalEarning || 0) + fee);
  }
}

// Audit Phase 4 (C-1): allocate the checkout-group-level walletAmount
// across sellers proportionately by their post-tip grandTotal, then
// subtract it from each seller's grandTotal. Runs AFTER tip allocation
// so the clamp ceiling matches the frontend's clamp.
//
// When the flag is off, this is a no-op — `breakdown.walletAmount` stays
// at 0 and `grandTotal` is the legacy pre-wallet amount.
function applyWalletAllocationToSellerBreakdowns(
  sellerBreakdownEntries = [],
  totalWalletAmount = 0,
) {
  if (!isWalletRedemptionReducesPayableEnabled()) return;

  const normalizedWallet = round2(totalWalletAmount);
  if (!Number.isFinite(normalizedWallet) || normalizedWallet <= 0 || sellerBreakdownEntries.length === 0) {
    return;
  }

  const totalBase = sellerBreakdownEntries.reduce(
    (sum, entry) => sum + Number(entry?.breakdown?.grandTotal || 0),
    0,
  );
  const cappedWallet = Math.min(normalizedWallet, round2(totalBase));
  if (cappedWallet <= 0) return;

  let allocatedSoFar = 0;
  sellerBreakdownEntries.forEach((entry, index) => {
    const breakdown = entry?.breakdown;
    if (!breakdown) return;

    const grandTotal = Number(breakdown.grandTotal || 0);
    let allocation;
    if (index === sellerBreakdownEntries.length - 1) {
      allocation = round2(cappedWallet - allocatedSoFar);
    } else if (totalBase > 0) {
      allocation = round2((grandTotal / totalBase) * cappedWallet);
      allocatedSoFar = round2(allocatedSoFar + allocation);
    } else {
      allocation = 0;
    }
    allocation = Math.max(0, Math.min(allocation, grandTotal));

    breakdown.walletAmount = round2(Number(breakdown.walletAmount || 0) + allocation);
    breakdown.grandTotal = round2(grandTotal - allocation);
    breakdown.payableAmount = breakdown.grandTotal;
  });
}

export async function buildCheckoutPricingSnapshot({
  orderItems = [],
  address = {},
  tipAmount = 0,
  discountTotal = 0,
  // Audit Phase 4 (C-1): checkout-group-level wallet redemption. Split
  // proportionately to each seller using the subtotal ratio (same rule
  // already used for discount distribution above). Passed through to
  // `generateOrderPaymentBreakdown` which subtracts it from grandTotal
  // when `WALLET_REDEMPTION_REDUCES_PAYABLE` is on. Defaults to 0 so the
  // preview path (which doesn't know walletAmount yet) and existing
  // callers are unaffected.
  walletAmount = 0,
  // Audit Phase 5 (C-2, H-6, H-7): when `SERVER_SIDE_COUPON_ENGINE` is
  // on and a coupon code/id is provided here, the discount is recomputed
  // server-side from the hydrated cart (the `discountTotal` argument is
  // IGNORED to prevent client tampering). `freeDelivery` coupons zero
  // out each seller's `deliveryFeeCharged`. The `couponSnapshot`
  // produced by `computeOrderDiscount` is returned alongside the
  // aggregate breakdown so the placement service can persist it on
  // every Order document for audit and per-user usage counting.
  couponCode = null,
  couponId = null,
  customerId = null,
  // "COD" adds the courier's COD fee to the total. The preview leaves it out (the customer has not chosen a
  // payment mode yet) and only reports `codFeeQuote`; place-order passes the chosen mode.
  paymentMode = null,
  session = null,
}) {
  const hydratedItems = await hydrateOrderItems(orderItems, {
    session,
    enforceServerPricing: true,
  });
  if (!hydratedItems.length) {
    const err = new Error("Cannot checkout with empty cart");
    err.statusCode = 400;
    throw err;
  }

  // Audit Phase 5 (C-2): when the flag is ON, route discount through
  // the centralized engine. The client-supplied `discountTotal` is
  // discarded in favour of the server-computed amount so customers
  // cannot self-credit themselves a discount by editing the payload.
  // When the flag is OFF, the legacy client-trust path is preserved
  // bit-for-bit so rollback is an env flip.
  let effectiveDiscount = round2(discountTotal);
  let resolvedCouponSnapshot = null;
  let resolvedCoupon = null;
  let applyFreeDelivery = false;
  if (isServerSideCouponEngineEnabled() && (couponCode || couponId)) {
    const couponResult = await computeOrderDiscount({
      couponCode,
      couponId,
      customerId,
      hydratedItems,
      session,
    });
    if (couponResult) {
      effectiveDiscount = round2(couponResult.discountAmount);
      resolvedCouponSnapshot = couponResult.couponSnapshot;
      resolvedCoupon = couponResult.coupon;
      applyFreeDelivery = !!couponResult.freeDelivery;
    }
  }

  const rawPincode = address?.pincode || address?.postalCode || address?.pinCode || "";
  let pincode = String(rawPincode).trim();
  if (!pincode) {
    const match = (address?.address || "").match(/\b\d{6}\b/) || (address?.city || "").match(/\b\d{6}\b/);
    if (match) pincode = match[0];
  }
  if (!/^\d{6}$/.test(pincode)) {
    const err = new Error("A valid 6-digit delivery pincode is required for checkout");
    err.statusCode = 400;
    throw err;
  }

  let isLocal = false;
  let localPincodeRecord = null;
  if (pincode) {
    isLocal = await isPincodeLocal(pincode);
    if (isLocal) {
      localPincodeRecord = await getLocalPincodeDetails(pincode);
    }
  }

  // Phase 4: Validate delivery eligibility for every item in the cart against destination pincode
  if (pincode) {
    for (const item of hydratedItems) {
      const itemDeliveryMode = await resolveProductDeliveryMode(
        { deliveryMode: item.deliveryMode, headerId: item.headerCategoryId },
        null
      );

      const sellerId = String(item?.sellerId || "");
      let sellerPincode = "";
      if (sellerId && mongoose.Types.ObjectId.isValid(sellerId)) {
        const sellerDoc = await Seller.findById(sellerId).select("pincode").lean();
        sellerPincode = sellerDoc?.pincode ? String(sellerDoc.pincode).trim() : "";
      }

      const eligibility = await evaluateDeliveryEligibility({
        customerPincode: pincode,
        sellerPincode,
        deliveryMode: itemDeliveryMode,
      });

      if (!eligibility.isDeliverable) {
        const productName = item.productName || item.name || "This item";
        const err = new Error(
          eligibility.reason ||
          `Quick Delivery is not available for "${productName}" at pincode ${pincode || "your location"}. Fresh perishables can only be delivered within local quick commerce zones. Please remove this item from your cart to proceed.`
        );
        err.statusCode = 400;
        throw err;
      }

      item.itemFulfillmentType = eligibility.fulfillmentType;
      item.itemDeliveryEstimate = eligibility.deliveryEstimate;
    }
  } else {
    for (const item of hydratedItems) {
      item.itemFulfillmentType = "LOCAL_RIDERS";
      item.itemDeliveryEstimate = "20-35 mins";
    }
  }

  const fulfillmentType = isLocal ? "LOCAL" : "SHIPROCKET";
  const deliveryEstimate = isLocal
    ? (localPincodeRecord?.deliveryTimeEstimate || "20-35 mins")
    : "3-5 business days";

  const itemsBySeller = groupHydratedItemsBySeller(hydratedItems);
  const sellerIds = Array.from(itemsBySeller.keys()).sort((a, b) => a.localeCompare(b));
  const sellerBreakdownEntries = [];

  const globalHandling = await computeGlobalHandlingFeeForCheckout(hydratedItems, { session });
  const sellerSubtotals = new Map();
  let totalSubtotal = 0;
  for (const sellerId of sellerIds) {
    const items = itemsBySeller.get(sellerId) || [];
    const subtotal = items.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0), 0);
    sellerSubtotals.set(sellerId, subtotal);
    totalSubtotal += subtotal;
  }

  for (const sellerId of sellerIds) {
    const sellerItems = itemsBySeller.get(sellerId) || [];
    const sellerHasShiprocket = sellerItems.some((i) => i.itemFulfillmentType === "SHIPROCKET") || !isLocal;
    const sellerFulfillmentType = sellerHasShiprocket ? "SHIPROCKET" : "LOCAL";
    const sellerDeliveryEstimate = sellerHasShiprocket
      ? "3-4 business days"
      : (localPincodeRecord?.deliveryTimeEstimate || "20-35 mins");

    const distanceData = await computeDistanceKmForSeller({
      sellerId,
      addressLocation: address?.location,
      session,
      isLocal: !sellerHasShiprocket,
    });
    // Distribute discount proportionally by seller subtotal
    const sellerRatio = totalSubtotal > 0 ? (sellerSubtotals.get(sellerId) || 0) / totalSubtotal : 1 / sellerIds.length;
    const sellerDiscount = round2(effectiveDiscount * sellerRatio);

    const actualSellerId = sellerId;

    let liveCourierFee = null;
    let liveRateMeta = null;
    if (sellerHasShiprocket) {
      let pickupPincode = process.env.SHIPROCKET_DEFAULT_PICKUP_PINCODE || "";
      if (actualSellerId && mongoose.Types.ObjectId.isValid(actualSellerId)) {
        try {
          const sDoc = await Seller.findById(actualSellerId).select("pincode").lean();
          if (sDoc?.pincode) pickupPincode = sDoc.pincode;
        } catch (_) {}
      }
      const defaultWeightKg = Number(process.env.SHIPROCKET_DEFAULT_ITEM_WEIGHT_KG || 0.5);
      let totalWeight = 0;
      let maxLength = 10;
      let maxBreadth = 10;
      let totalHeight = 0;
      for (const it of sellerItems) {
        const rawWeight = String(it.weight || "").toLowerCase();
        const match = rawWeight.match(/^(\d+(?:\.\d+)?)\s*(kg|kgs|kilogram|kilograms|g|gm|grams?)$/);
        let itemW = defaultWeightKg;
        if (match) {
          itemW = match[2].startsWith("k") ? Number(match[1]) : Number(match[1]) / 1000;
        }
        const qty = Number(it.quantity || 1);
        totalWeight += itemW * qty;
        if (Number(it.length) > maxLength) maxLength = Number(it.length);
        if (Number(it.breadth) > maxBreadth) maxBreadth = Number(it.breadth);
        totalHeight += (Number(it.height) || 10) * qty;
      }
      liveRateMeta = await calculateShiprocketLiveRate({
        pickupPincode,
        deliveryPincode: address?.pincode,
        // same 0.5 kg minimum the booking uses, so the quoted fee and the real freight are for the same parcel
        weight: Math.max(0.5, totalWeight || 0.5),
        // rounded UP, exactly like the booking, so the quote and the booking are for the same parcel
        length: Math.max(5, Math.min(100, Math.ceil(maxLength - 1e-9))),
        breadth: Math.max(5, Math.min(100, Math.ceil(maxBreadth - 1e-9))),
        height: Math.max(5, Math.min(100, Math.ceil((totalHeight || 10) - 1e-9))),
        cod: 0,
        includeCodFee: true,
      });
      if (liveRateMeta?.success && Number.isFinite(liveRateMeta.rate)) {
        liveCourierFee = liveRateMeta.rate;
      }
    }

    const breakdown = await generateOrderPaymentBreakdown({
      preHydratedItems: sellerItems,
      distanceKm: distanceData.distanceKm,
      discountTotal: sellerDiscount,
      taxTotal: 0,
      session,
      fulfillmentType: sellerFulfillmentType,
      courierDeliveryFee: liveCourierFee,
    });
    // what Cash on Delivery would add for this courier shipment (0 for local delivery)
    // how the distance behind the delivery charge was worked out (a real road distance, or an estimate)
    breakdown.distanceSource = distanceData.source || null;
    breakdown.codFeeQuote = sellerHasShiprocket ? round2(Number(liveRateMeta?.codFee || 0)) : 0;
    breakdown.codFeeCharged = 0;
    // false = Shiprocket says no courier can take COD to this pincode
    breakdown.codServiceable = sellerHasShiprocket ? (liveRateMeta?.codServiceable ?? null) : null;

    sellerBreakdownEntries.push({
      sellerId,
      actualSellerId,
      items: sellerItems,
      fulfillmentType: sellerFulfillmentType,
      deliveryEstimate: sellerDeliveryEstimate,
      isLocal: !sellerHasShiprocket,
      liveRateMeta,
      deliveryData: {
        pickupLocation: distanceData.sellerLocation,
        customerLocation: normalizeLocation(address?.location),
        routeDistanceKm: distanceData.distanceKm,
        routeDistanceMeters: distanceData.route?.distanceMeters || 0,
        routeDurationMinutes: distanceData.route?.duration ? Math.ceil(distanceData.route.duration / 60) : 0,
        routePolyline: distanceData.route?.polyline || '',
      },
      breakdown: {
        ...breakdown,
        sellerId,
        fulfillmentType: sellerFulfillmentType,
        deliveryEstimate: sellerDeliveryEstimate,
        isLocal: !sellerHasShiprocket,
        liveRateMeta,
      },
    });
  }

  applyGlobalHandlingFeeToSellerBreakdowns(sellerBreakdownEntries, globalHandling);
  // Audit Phase 5 (H-6): free-delivery rebate must run AFTER handling
  // (so `grossTotal` is final on the delivery axis) and BEFORE tip /
  // wallet allocation (so they clamp against the post-rebate grandTotal,
  // matching the frontend math).
  if (applyFreeDelivery) {
    applyFreeDeliveryToSellerBreakdowns(sellerBreakdownEntries);
  }
  applyCodFeeToSellerBreakdowns(sellerBreakdownEntries, paymentMode);
  allocateCheckoutTipToSellerBreakdowns(sellerBreakdownEntries, tipAmount);
  // Audit Phase 4 (C-1): subtract wallet redemption from each seller's
  // grandTotal proportionate to their share. No-op when the flag is off.
  applyWalletAllocationToSellerBreakdowns(sellerBreakdownEntries, walletAmount);

  // Final consistency pass: every breakdown should expose a `payableAmount`
  // that equals its `grandTotal`. The tip-allocation step does not touch
  // `payableAmount`, and the wallet-allocation step is a no-op when the
  // flag is off or walletAmount is 0 — so we normalise here so the field
  // is always reliable for consumers (frontend uses it for the
  // "Slide to Pay" line; admin dashboards use it for reconciliation).
  for (const entry of sellerBreakdownEntries) {
    const breakdown = entry?.breakdown;
    if (!breakdown) continue;
    breakdown.payableAmount = round2(Number(breakdown.grandTotal || 0));
  }

  const aggregateBreakdown = buildAggregateBreakdown(
    sellerBreakdownEntries.map((entry) => entry.breakdown),
  );

  const overallHasShiprocket = sellerBreakdownEntries.some((e) => e.fulfillmentType === "SHIPROCKET");
  const overallHasLocal = sellerBreakdownEntries.some((e) => e.fulfillmentType === "LOCAL");
  const isSplitDelivery = overallHasShiprocket && overallHasLocal;

  const localDeliveryEstimate = localPincodeRecord?.deliveryTimeEstimate || "20-35 mins";
  const shiprocketDeliveryEstimate = "3-4 business days";

  const localItems = sellerBreakdownEntries
    .filter((e) => e.fulfillmentType === "LOCAL")
    .flatMap((e) => e.items || []);
  const shiprocketItems = sellerBreakdownEntries
    .filter((e) => e.fulfillmentType === "SHIPROCKET")
    .flatMap((e) => e.items || []);

  const formatSummary = (items) => {
    if (!items || items.length === 0) return "";
    const names = items.map((it) => it.name || "Item");
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]}, ${names[1]}`;
    return `${names[0]} + ${names.length - 1} more`;
  };

  const splitDetails = isSplitDelivery
    ? {
        isSplit: true,
        shipmentCount: 2,
        shipments: [
          {
            shipmentNumber: 1,
            type: "LOCAL",
            title: "Shipment 1",
            modeLabel: "Quick Delivery",
            deliveryEstimate: localDeliveryEstimate,
            courierNote: "via Local Rider",
            itemsSummary: formatSummary(localItems),
            itemCount: localItems.reduce((sum, it) => sum + Number(it.quantity || 1), 0),
          },
          {
            shipmentNumber: 2,
            type: "SHIPROCKET",
            title: "Shipment 2",
            modeLabel: "Standard Courier",
            deliveryEstimate: shiprocketDeliveryEstimate,
            courierNote: "via Standard Courier",
            itemsSummary: formatSummary(shiprocketItems),
            itemCount: shiprocketItems.reduce((sum, it) => sum + Number(it.quantity || 1), 0),
          },
        ],
      }
    : null;

  const overallFulfillmentType = overallHasShiprocket ? "SHIPROCKET" : "LOCAL";
  const overallDeliveryEstimate = isSplitDelivery
    ? `${localDeliveryEstimate} & ${shiprocketDeliveryEstimate}`
    : overallHasShiprocket
      ? shiprocketDeliveryEstimate
      : localDeliveryEstimate;
  const overallIsLocal = !overallHasShiprocket;

  aggregateBreakdown.fulfillmentType = overallFulfillmentType;
  aggregateBreakdown.deliveryEstimate = overallDeliveryEstimate;
  aggregateBreakdown.isLocal = overallIsLocal;
  aggregateBreakdown.isSplitDelivery = isSplitDelivery;
  aggregateBreakdown.splitDetails = splitDetails;

  return {
    hydratedItems,
    sellerBreakdownEntries,
    aggregateBreakdown,
    sellerCount: sellerBreakdownEntries.length,
    itemCount: hydratedItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    couponSnapshot: resolvedCouponSnapshot,
    coupon: resolvedCoupon,
    freeDeliveryApplied: applyFreeDelivery,
    fulfillmentType: overallFulfillmentType,
    deliveryEstimate: overallDeliveryEstimate,
    localDeliveryEstimate,
    shiprocketDeliveryEstimate,
    isSplitDelivery,
    splitDetails,
    isLocal: overallIsLocal,
  };
}

export default {
  buildCheckoutPricingSnapshot,
  groupHydratedItemsBySeller,
};
