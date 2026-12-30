import Product from "../../models/product.js";
import Category from "../../models/category.js";
import {
  PRODUCT_APPROVAL_STATUS,
  resolveProductApprovalStatus,
} from "../productModerationService.js";
import {
  COMMISSION_FIXED_RULE,
  COMMISSION_TYPE,
  DELIVERY_PRICING_MODE,
  HANDLING_FEE_STRATEGY,
  HANDLING_FEE_TYPE,
  isWalletRedemptionReducesPayableEnabled,
} from "../../constants/finance.js";
import {
  addMoney,
  ceilKm,
  clampMoney,
  percentOf,
  roundCurrency,
} from "../../utils/money.js";
import { getOrCreateFinanceSettings } from "./financeSettingsService.js";
import { calculateCustomerDeliveryCharge } from "./deliveryChargeService.js";
import { calculateRiderEarning } from "./riderEarningService.js";

function toObjectIdString(value) {
  if (!value) return "";
  if (typeof value === "object" && value._id) return String(value._id);
  return String(value);
}

function normalizeLineQuantity(quantity) {
  const q = Number(quantity || 0);
  if (!Number.isFinite(q) || q <= 0) return 1;
  return Math.floor(q);
}

function normalizeLinePrice(value) {
  const amount = Number(value || 0);
  return Number.isFinite(amount) ? clampMoney(amount, 0) : 0;
}

function getItemUnitPrice(item) {
  let unitPrice = normalizeLinePrice(item.price);
  if (item.kitAddons && Array.isArray(item.kitAddons)) {
    const addonsPrice = item.kitAddons.reduce((acc, addon) => acc + (Number(addon.price) * Number(addon.quantity)), 0);
    unitPrice += addonsPrice;
  }
  return unitPrice;
}

function resolveCommissionConfig(category) {
  if (!category) {
    return {
      type: COMMISSION_TYPE.PERCENTAGE,
      value: 0,
      fixedRule: COMMISSION_FIXED_RULE.PER_QTY,
    };
  }

  const type = category.adminCommissionType || COMMISSION_TYPE.PERCENTAGE;

  // Backward-compat: admin UI still writes legacy `adminCommission` while newer
  // pricing reads `adminCommissionValue`. Because `adminCommissionValue` has a
  // schema default of 0 and updates can bypass save hooks, we treat a zero
  // `adminCommissionValue` as "unset" when legacy is non-zero.
  const legacyAdminCommission = Number(category.adminCommission ?? 0);
  const primaryAdminCommission = Number(category.adminCommissionValue);
  const resolvedRaw =
    category.adminCommissionValue == null ||
    (!Number.isFinite(primaryAdminCommission) ||
      (primaryAdminCommission === 0 && legacyAdminCommission > 0))
      ? legacyAdminCommission
      : primaryAdminCommission;
  const value = Number(resolvedRaw ?? 0);
  const fixedRule =
    category.adminCommissionFixedRule || COMMISSION_FIXED_RULE.PER_QTY;

  return {
    type,
    value: Number.isFinite(value) ? Math.max(value, 0) : 0,
    fixedRule,
  };
}

function resolveHandlingConfig(category) {
  if (!category) {
    return { type: HANDLING_FEE_TYPE.NONE, value: 0 };
  }

  const type =
    category.handlingFeeType ||
    (Number(category.handlingFees || 0) > 0
      ? HANDLING_FEE_TYPE.FIXED
      : HANDLING_FEE_TYPE.NONE);

  // Backward-compat: admin UI writes legacy `handlingFees` while pricing reads
  // `handlingFeeValue`. Since `handlingFeeValue` defaults to 0, treat it as
  // unset when legacy is non-zero.
  const legacyHandlingFees = Number(category.handlingFees ?? 0);
  const primaryHandlingValue = Number(category.handlingFeeValue);
  const resolvedRaw =
    category.handlingFeeValue == null ||
    (!Number.isFinite(primaryHandlingValue) ||
      (primaryHandlingValue === 0 && legacyHandlingFees > 0))
      ? legacyHandlingFees
      : primaryHandlingValue;
  const value = Number(resolvedRaw ?? 0);

  return {
    type,
    value: Number.isFinite(value) ? Math.max(value, 0) : 0,
  };
}

export function calculateProductSubtotal(items = []) {
  return roundCurrency(
    items.reduce((sum, item) => {
      const quantity = normalizeLineQuantity(item.quantity);
      let unitPrice = getItemUnitPrice(item);
      
      return sum + unitPrice * quantity;
    }, 0),
  );
}

export function calculateCategoryCommission(item, categoryConfig) {
  const quantity = normalizeLineQuantity(item.quantity);
  const basePrice = getItemUnitPrice(item);
  
  const itemSubtotal = roundCurrency(basePrice * quantity);
  const { type, value, fixedRule } = resolveCommissionConfig(categoryConfig);

  let adminCommission = 0;
  if (type === COMMISSION_TYPE.PERCENTAGE) {
    adminCommission = percentOf(itemSubtotal, value);
  } else {
    const fixedBase =
      fixedRule === COMMISSION_FIXED_RULE.PER_ITEM ? value : value * quantity;
    adminCommission = roundCurrency(fixedBase);
  }

  adminCommission = clampMoney(adminCommission, 0, itemSubtotal);
  const sellerPayout = roundCurrency(itemSubtotal - adminCommission);

  return {
    itemSubtotal,
    adminCommission,
    sellerPayout,
    appliedCommissionType: type,
    appliedCommissionValue: value,
    appliedFixedRule: fixedRule,
  };
}

function calculateHandlingForCategory({ type, value }, categorySubtotal) {
  if (type === HANDLING_FEE_TYPE.NONE) return 0;
  if (type === HANDLING_FEE_TYPE.PERCENTAGE) {
    return percentOf(categorySubtotal, value);
  }
  return roundCurrency(value);
}

export function calculateHandlingFee(cartItems, options = {}) {
  const {
    handlingFeeStrategy = HANDLING_FEE_STRATEGY.HIGHEST_CATEGORY_FEE,
    categoryById = new Map(),
  } = options;

  const categorySubtotalMap = new Map();
  for (const item of cartItems) {
    const headerId = toObjectIdString(item.headerCategoryId);
    const itemSubtotal = roundCurrency(getItemUnitPrice(item) * normalizeLineQuantity(item.quantity));
    categorySubtotalMap.set(headerId, addMoney(categorySubtotalMap.get(headerId) || 0, itemSubtotal));
  }

  const categoryFees = [];
  for (const [headerId, subtotal] of categorySubtotalMap.entries()) {
    const category = categoryById.get(headerId);
    const handling = resolveHandlingConfig(category);
    const fee = calculateHandlingForCategory(handling, subtotal);
    categoryFees.push({
      headerCategoryId: headerId || null,
      categoryName: category?.name || "Unknown",
      subtotal,
      handlingFeeType: handling.type,
      handlingFeeValue: handling.value,
      computedFee: roundCurrency(fee),
    });
  }

  let totalHandlingFee = 0;
  let handlingCategoryUsed = null;

  if (categoryFees.length === 0) {
    totalHandlingFee = 0;
  } else if (handlingFeeStrategy === HANDLING_FEE_STRATEGY.SUM_OF_CATEGORY_FEES) {
    totalHandlingFee = categoryFees.reduce((sum, row) => addMoney(sum, row.computedFee), 0);
  } else if (handlingFeeStrategy === HANDLING_FEE_STRATEGY.PER_ITEM_FEE) {
    totalHandlingFee = cartItems.reduce((sum, item) => {
      const headerId = toObjectIdString(item.headerCategoryId);
      const category = categoryById.get(headerId);
      const handling = resolveHandlingConfig(category);
      const quantity = normalizeLineQuantity(item.quantity);
      const itemSubtotal = roundCurrency(getItemUnitPrice(item) * quantity);
      const perLine =
        handling.type === HANDLING_FEE_TYPE.FIXED
          ? roundCurrency(handling.value * quantity)
          : calculateHandlingForCategory(handling, itemSubtotal);
      return addMoney(sum, perLine);
    }, 0);
  } else {
    const maxCategory = categoryFees.reduce((best, row) =>
      row.computedFee > (best?.computedFee || 0) ? row : best,
    );
    totalHandlingFee = roundCurrency(maxCategory?.computedFee || 0);
    handlingCategoryUsed = maxCategory || null;
  }

  if (!handlingCategoryUsed && categoryFees.length > 0) {
    handlingCategoryUsed = categoryFees
      .slice()
      .sort((a, b) => b.computedFee - a.computedFee)[0];
  }

  return {
    handlingFeeCharged: roundCurrency(totalHandlingFee),
    handlingFeeStrategy,
    handlingCategoryUsed,
    categoryFees,
  };
}

export function calculateCustomerDeliveryFee(distanceKm, deliverySettings = {}) {
  const actualDistance = Number(distanceKm || 0);
  const normalizedDistance = Number.isFinite(actualDistance) ? Math.max(actualDistance, 0) : 0;
  
  const baseDistance = Number(deliverySettings.customerBaseDistance ?? deliverySettings.baseDistanceCapacityKm ?? 0);
  const baseCharge = Number(deliverySettings.customerBaseCharge ?? deliverySettings.customerBaseDeliveryFee ?? 0);
  const extraPerKm = Number(deliverySettings.customerExtraPerKm ?? deliverySettings.incrementalKmSurcharge ?? 0);

  const isFixed = deliverySettings.customerPricingType === "fixed" || deliverySettings.deliveryPricingMode === "fixed_price";
  const roundedExtraKm = isFixed ? 0 : (normalizedDistance > baseDistance ? Math.ceil(normalizedDistance - baseDistance) : 0);
  const extraFee = roundedExtraKm * extraPerKm;
  const charge = calculateCustomerDeliveryCharge({ distanceKm: normalizedDistance, settings: deliverySettings });
  
  return {
    deliveryFeeCharged: charge,
    distanceKmActual: normalizedDistance,
    distanceKmRounded: roundedExtraKm > 0 ? baseDistance + roundedExtraKm : roundCurrency(normalizedDistance),
    roundedExtraKm,
    mode: deliverySettings.customerPricingType || deliverySettings.deliveryPricingMode || "distance",
    baseFee: baseCharge,
    extraFee,
  };
}

export function calculateRiderPayout(distanceKm, deliverySettings = {}) {
  const actualDistance = Number(distanceKm || 0);
  const normalizedDistance = Number.isFinite(actualDistance) ? Math.max(actualDistance, 0) : 0;

  const baseDistance = Number(deliverySettings.riderBaseDistance ?? deliverySettings.baseDistanceCapacityKm ?? 0);
  const basePayout = Number(deliverySettings.riderBaseEarning ?? deliverySettings.riderBasePayout ?? 0);
  const extraPerKm = Number(deliverySettings.riderExtraPerKm ?? deliverySettings.deliveryPartnerRatePerKm ?? 0);

  const isFixed = deliverySettings.riderEarningType === "fixed" || deliverySettings.deliveryPricingMode === "fixed_price";
  const roundedExtraKm = !isFixed && normalizedDistance > baseDistance ? Math.ceil(normalizedDistance - baseDistance) : 0;
  const riderPayoutDistance = roundedExtraKm * extraPerKm;
  const payout = calculateRiderEarning({ distanceKm: normalizedDistance, settings: deliverySettings });

  // Callers rebuild the total from base + distance + bonus, so in fixed mode the
  // whole payout has to sit in the base component.
  return {
    riderPayoutBase: isFixed ? payout : basePayout,
    riderPayoutDistance,
    riderPayoutBonus: 0,
    riderPayoutTotal: payout,
    roundedExtraKm,
  };
}

export async function hydrateOrderItems(
  orderItems = [],
  { session = null, enforceServerPricing = true } = {},
) {
  if (!Array.isArray(orderItems) || orderItems.length === 0) {
    return [];
  }

  const productIds = orderItems
    .map((item) => item.product || item.productId || item._id || item.id)
    .filter(Boolean);

  const productQuery = Product.find({ _id: { $in: productIds } })
    .select("_id name salePrice price mainImage headerId categoryId subcategoryId sellerId status approvalStatus variants variantOptions deliveryMode weight length breadth height")
    .lean();
  if (session) productQuery.session(session);
  const products = await productQuery;

  const productMap = new Map(products.map((product) => [String(product._id), product]));

  return orderItems.map((item) => {
    const productId = String(item.product || item.productId || item._id || item.id);
    const product = productMap.get(productId);
    if (!product) {
      throw new Error(`Product not found for line item: ${productId}`);
    }
    if (product.status !== "active") {
      throw new Error(`Product is not available for purchase: ${product.name}`);
    }
    if (resolveProductApprovalStatus(product) !== PRODUCT_APPROVAL_STATUS.APPROVED) {
      throw new Error(`Product is not approved for purchase: ${product.name}`);
    }

    const rawVariantSku = String(item.variantSku || item.variantSlot || "").trim();
    let resolvedVariant = null;
    if (rawVariantSku) {
      const variants = Array.isArray(product.variants) ? product.variants : [];
      resolvedVariant =
        variants.find((v) => String(v?.sku || "").trim() === rawVariantSku) ||
        variants.find((v) => String(v?.name || "").trim() === rawVariantSku) ||
        null;
      if (!resolvedVariant) {
        const err = new Error(`Invalid variant for product: ${product.name}`);
        err.statusCode = 400;
        throw err;
      }
    }

    if (!resolvedVariant && Array.isArray(product.variantOptions) && product.variantOptions.length > 0) {
      const err = new Error(`Please choose all options (like size and colour) for: ${product.name}`);
      err.statusCode = 400;
      throw err;
    }

    const quantity = normalizeLineQuantity(item.quantity);
    const serverUnitPrice = normalizeLinePrice(
      resolvedVariant
        ? resolvedVariant.salePrice || resolvedVariant.price || product.salePrice || product.price
        : product.salePrice || product.price,
    );
    const inferredUnitPrice = enforceServerPricing
      ? serverUnitPrice
      : normalizeLinePrice(item.price) || serverUnitPrice;

    return {
      productId,
      productName: item.name || product.name,
      quantity,
      price: inferredUnitPrice,
      image: item.image || product.mainImage,
      headerCategoryId: String(product.headerId),
      // only used to find the COD advance rule of this item
      categoryId: product.categoryId ? String(product.categoryId) : "",
      subcategoryId: product.subcategoryId ? String(product.subcategoryId) : "",
      ...(product.sellerId ? { sellerId: String(product.sellerId) } : {}),
      kitAddons: item.kitAddons || [],
      variantSku: rawVariantSku || "",
      variantName: resolvedVariant ? String(resolvedVariant?.name || "").trim() : "",
      deliveryMode: product.deliveryMode || "inherit",
      weight: product.weight || "",
      length: Number(product.length) || 10,
      breadth: Number(product.breadth) || 10,
      height: Number(product.height) || 10,
    };
  });
}

export async function generateOrderPaymentBreakdown({
  items = [],
  preHydratedItems = null,
  distanceKm = 0,
  discountTotal = 0,
  taxTotal = 0,
  tipTotal = 0,
  // Audit Phase 4 (C-1): per-seller proportionate wallet redemption. The
  // checkout-group-level walletAmount is split by subtotal-ratio in
  // `buildCheckoutPricingSnapshot` before reaching this function. When the
  // `WALLET_REDEMPTION_REDUCES_PAYABLE` env flag is on, this amount is
  // subtracted from `grandTotal` so that the customer is asked to pay
  // (online or COD) only the post-wallet amount. When the flag is off the
  // value is still persisted (for visibility) but `grandTotal` keeps the
  // legacy pre-wallet value so existing flows are bit-for-bit unchanged.
  walletAmount = 0,
  deliverySettings,
  handlingFeeStrategy,
  session = null,
  fulfillmentType = "LOCAL",
  courierDeliveryFee: customCourierFee = null,
}) {
  const normalizedItems = Array.isArray(preHydratedItems) && preHydratedItems.length > 0
    ? preHydratedItems
    : await hydrateOrderItems(items, { session, enforceServerPricing: true });
  if (normalizedItems.length === 0) {
    throw new Error("Cart is empty");
  }

  const sellerIds = Array.from(new Set(normalizedItems.map((item) => item.sellerId)));
  if (sellerIds.length > 1) {
    throw new Error("Multi-seller checkout is not supported in current flow");
  }

  const headerIds = Array.from(
    new Set(normalizedItems.map((item) => item.headerCategoryId).filter(Boolean)),
  );

  const categoryQuery = Category.find({ _id: { $in: headerIds } })
    .select(
      "_id name adminCommission adminCommissionType adminCommissionValue adminCommissionFixedRule handlingFees handlingFeeType handlingFeeValue",
    )
    .lean();
  if (session) categoryQuery.session(session);
  const categories = await categoryQuery;
  const categoryById = new Map(categories.map((category) => [String(category._id), category]));

  const effectiveSettings =
    deliverySettings || (await getOrCreateFinanceSettings());
  const effectiveHandlingStrategy =
    handlingFeeStrategy || effectiveSettings.handlingFeeStrategy;

  let productSubtotal = 0;
  let sellerPayoutTotal = 0;
  let adminProductCommissionTotal = 0;

  const lineItems = normalizedItems.map((item) => {
    const category = categoryById.get(String(item.headerCategoryId));
    const commission = calculateCategoryCommission(item, category);
    productSubtotal = addMoney(productSubtotal, commission.itemSubtotal);
    sellerPayoutTotal = addMoney(sellerPayoutTotal, commission.sellerPayout);
    adminProductCommissionTotal = addMoney(
      adminProductCommissionTotal,
      commission.adminCommission,
    );

    return {
      productId: item.productId,
      productName: item.productName,
      quantity: item.quantity,
      unitPrice: item.price,
      itemSubtotal: commission.itemSubtotal,
      sellerPayout: commission.sellerPayout,
      adminProductCommission: commission.adminCommission,
      headerCategoryId: item.headerCategoryId,
      headerCategoryName: category?.name || "Unknown",
      appliedCommissionType: commission.appliedCommissionType,
      appliedCommissionValue: commission.appliedCommissionValue,
      appliedCommissionFixedRule: commission.appliedFixedRule,
    };
  });

  const handling = calculateHandlingFee(normalizedItems, {
    handlingFeeStrategy: effectiveHandlingStrategy,
    categoryById,
  });
  const isShiprocket = fulfillmentType === "SHIPROCKET";
  const standardCourierFee = customCourierFee !== null && Number.isFinite(Number(customCourierFee))
    ? Math.max(0, Number(customCourierFee))
    : Number(process.env.SHIPROCKET_DELIVERY_CHARGE || 99);
  // Auto-free delivery disabled: always charge standard/live courier fee unless overridden by explicit coupon
  const courierDeliveryFee = standardCourierFee;

  const delivery = isShiprocket
    ? {
        deliveryFeeCharged: courierDeliveryFee,
        distanceKmActual: 0,
        distanceKmRounded: 0,
        roundedExtraKm: 0,
        mode: "shiprocket_courier",
        baseFee: courierDeliveryFee,
        extraFee: 0,
      }
    : calculateCustomerDeliveryFee(distanceKm, effectiveSettings);

  const rider = isShiprocket
    ? {
        riderPayoutBase: 0,
        riderPayoutDistance: 0,
        riderPayoutBonus: 0,
        riderPayoutTotal: 0,
        mode: "shiprocket_courier",
      }
    : calculateRiderPayout(distanceKm, effectiveSettings);

  const normalizedDiscount = roundCurrency(discountTotal || 0);
  const normalizedTax = roundCurrency(taxTotal || 0);
  const normalizedTip = 0; // Tip feature disabled
  const normalizedWallet = roundCurrency(walletAmount || 0);

  const grossTotal = roundCurrency(
    productSubtotal +
      delivery.deliveryFeeCharged +
      handling.handlingFeeCharged -
      normalizedDiscount +
      normalizedTax +
      normalizedTip,
  );

  // Audit Phase 4 (C-1): subtract wallet redemption only when the flag is on.
  // The wallet amount is clamped to [0, grossTotal] so a malformed input
  // cannot drive grandTotal negative. We keep `grossTotal` for the new
  // `payableAmount` field below — clients that want the pre-wallet number
  // can still read `grossTotal` while migrating UIs.
  const walletAllocation = isWalletRedemptionReducesPayableEnabled()
    ? Math.min(normalizedWallet, grossTotal)
    : 0;
  const grandTotal = roundCurrency(grossTotal - walletAllocation);

  const riderTipAmount = normalizedTip;
  const riderPayoutTotal = roundCurrency(
    rider.riderPayoutBase +
      rider.riderPayoutDistance +
      rider.riderPayoutBonus +
      riderTipAmount,
  );

  const platformLogisticsMargin = roundCurrency(
    delivery.deliveryFeeCharged +
      handling.handlingFeeCharged -
      (rider.riderPayoutBase + rider.riderPayoutDistance + rider.riderPayoutBonus),
  );
  const platformTotalEarning = roundCurrency(
    adminProductCommissionTotal + platformLogisticsMargin,
  );

  const snapshots = {
    deliverySettings: {
      ...effectiveSettings,
    },
    categoryCommissionSettings: categories.map((category) => ({
      headerCategoryId: String(category._id),
      headerCategoryName: category.name,
      adminCommissionType:
        category.adminCommissionType || COMMISSION_TYPE.PERCENTAGE,
      adminCommissionValue: resolveCommissionConfig(category).value,
      adminCommissionFixedRule:
        category.adminCommissionFixedRule || COMMISSION_FIXED_RULE.PER_QTY,
      handlingFeeType:
        category.handlingFeeType || HANDLING_FEE_TYPE.FIXED,
      handlingFeeValue: resolveHandlingConfig(category).value,
    })),
    handlingFeeStrategy: effectiveHandlingStrategy,
    handlingCategoryUsed: handling.handlingCategoryUsed,
  };

  return {
    sellerId: sellerIds[0],
    lineItems,
    currency: "INR",
    productSubtotal,
    deliveryFeeCharged: delivery.deliveryFeeCharged,
    courierDeliveryFee: isShiprocket ? courierDeliveryFee : null,
    fulfillmentType: isShiprocket ? "SHIPROCKET" : "LOCAL",
    handlingFeeCharged: handling.handlingFeeCharged,
    tipTotal: normalizedTip,
    discountTotal: normalizedDiscount,
    taxTotal: normalizedTax,
    // Audit Phase 4 (C-1):
    //   - `grossTotal`: pre-wallet customer-payable amount. New field —
    //     legacy callers ignore it.
    //   - `grandTotal`: post-wallet amount when the flag is on (the actual
    //     amount PhonePe charges / rider collects); equals `grossTotal`
    //     when the flag is off (legacy behaviour preserved).
    //   - `walletAmount`: per-seller proportionate wallet redemption.
    //   - `payableAmount`: alias of `grandTotal` for the post-C-1 world,
    //     surfaced separately so the frontend can stop subtracting
    //     `walletAmount` from `grandTotal` once the flag is on.
    grossTotal,
    grandTotal,
    walletAmount: walletAllocation,
    payableAmount: grandTotal,
    sellerPayoutTotal,
    adminProductCommissionTotal,
    riderPayoutBase: rider.riderPayoutBase,
    riderPayoutDistance: rider.riderPayoutDistance,
    riderPayoutBonus: rider.riderPayoutBonus,
    riderTipAmount,
    riderPayoutTotal,
    platformLogisticsMargin,
    platformTotalEarning,
    codCollectedAmount: 0,
    codRemittedAmount: 0,
    codPendingAmount: 0,
    distanceKmActual: delivery.distanceKmActual,
    distanceKmRounded: delivery.distanceKmRounded,
    snapshots,
  };
}
