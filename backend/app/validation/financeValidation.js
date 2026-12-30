import Joi from "joi";

const locationSchema = Joi.object({
  lat: Joi.number().min(-90).max(90).required(),
  lng: Joi.number().min(-180).max(180).required(),
});

const orderItemSchema = Joi.object({
  product: Joi.string().optional(),
  productId: Joi.string().optional(),
  id: Joi.string().optional(),
  name: Joi.string().allow("", null),
  // Variant identifier (preferred: SKU). When present, backend will price the selected variant.
  variantSku: Joi.string().allow("", null).optional(),
  // Legacy/alternate field name used by some clients/services.
  variantSlot: Joi.string().allow("", null).optional(),
  quantity: Joi.number().integer().min(1).required(),
  price: Joi.number().min(0).optional(),
  image: Joi.string().allow("", null),
  kitAddons: Joi.array().items(
    Joi.object({
      addonId: Joi.string().required(),
      name: Joi.string().allow("", null),
      price: Joi.number().min(0).required(),
      quantity: Joi.number().min(0).required(),
      image: Joi.string().allow("", null).optional()
    })
  ).optional(),
}).or("product", "productId", "id");

export const checkoutPreviewSchema = Joi.object({
  items: Joi.array().items(orderItemSchema).min(1).required(),
  address: Joi.object({
    type: Joi.string().allow("", null),
    name: Joi.string().allow("", null),
    address: Joi.string().allow("", null),
    city: Joi.string().allow("", null),
    state: Joi.string().allow("", null),
    pincode: Joi.string().allow("", null),
    phone: Joi.string().allow("", null),
    landmark: Joi.string().allow("", null),
    placeId: Joi.string().allow("", null),
    receiverName: Joi.string().allow("", null),
    receiverPhone: Joi.string().allow("", null),
    location: locationSchema.optional(),
  }).unknown(true).required(),
  distanceKm: Joi.number().min(0).optional(),
  discountTotal: Joi.number().min(0).default(0),
  taxTotal: Joi.number().min(0).default(0),
  tipAmount: Joi.number().min(0).default(0),
  // Audit Phase 4 (C-1): accept optional walletAmount on the preview so
  // the frontend can request a post-wallet `payableAmount` without doing
  // client-side math. Backward-compatible — clients that don't send it
  // get the pre-wallet `grandTotal` exactly as before.
  walletAmount: Joi.number().min(0).default(0),
  paymentMode: Joi.string().valid("ONLINE", "COD", "UPI_QR").default("COD"),
  timeSlot: Joi.string().allow("", null),
  couponId: Joi.string().allow("", null).optional(),
  // Audit Phase 5 (C-2 + H-7): accept the coupon CODE as an alternative
  // to couponId so the server can re-validate the coupon end-to-end
  // even when the frontend doesn't yet know the ObjectId (e.g. the
  // user typed a code instead of selecting from a list). The pricing
  // snapshot ignores client-supplied `discountTotal` when either
  // identifier is provided and SERVER_SIDE_COUPON_ENGINE is on.
  couponCode: Joi.string().trim().allow("", null).optional(),
});

export const createFinanceOrderSchema = checkoutPreviewSchema.keys({
  items: Joi.array().items(orderItemSchema).min(1).optional(),
  paymentMode: Joi.string().valid("ONLINE", "COD", "UPI_QR").required(),
  walletAmount: Joi.number().min(0).default(0),
  // COD advance: the customer saw "pay Rs X now, not refundable" and agreed (see utils/codAdvance.js).
  codAdvanceAccepted: Joi.boolean().optional(),
  // UPI QR: the customer pays first and the order is only created together with
  // the 12-digit UTR / reference number from the payment receipt.
  utrNumber: Joi.string().trim().pattern(/^\d{12}$/).messages({
    "string.pattern.base": "Please enter a valid 12-digit numeric UTR / Reference number",
  }).optional(),
});

export const verifyOnlinePaymentSchema = Joi.object({
  merchantOrderId: Joi.string().trim().required(),
  transactionId: Joi.string().trim().required(),
  razorpayOrderId: Joi.string().trim().required(),
  signature: Joi.string().trim().required(),
  paymentMeta: Joi.object().unknown(true).optional(),
});

export const codMarkCollectedSchema = Joi.object({
  amount: Joi.number().min(0.01).optional(),
  deliveryPartnerId: Joi.string().optional(),
});

export const deliveredSchema = Joi.object({
  deliveryPartnerId: Joi.string().optional(),
});

export const codReconcileSchema = Joi.object({
  amount: Joi.number().min(0.01).required(),
  deliveryPartnerId: Joi.string().optional(),
  metadata: Joi.object().unknown(true).optional(),
});

export const financeSummaryQuerySchema = Joi.object({
  fromDate: Joi.date().optional(),
  toDate: Joi.date().optional(),
});

export const financeLedgerQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(200).default(25),
  type: Joi.string().optional(),
  actorType: Joi.string().optional(),
  actorId: Joi.string().optional(),
  orderId: Joi.string().optional(),
  payoutId: Joi.string().optional(),
  paymentMode: Joi.string().valid("ONLINE", "COD", "UPI_QR").optional(),
  fromDate: Joi.date().optional(),
  toDate: Joi.date().optional(),
});

export const payoutProcessSchema = Joi.object({
  payoutIds: Joi.array().items(Joi.string()).default([]),
  payoutType: Joi.string().valid("SELLER", "DELIVERY_PARTNER").optional(),
  limit: Joi.number().integer().min(1).max(200).default(50),
  remarks: Joi.string().allow("", null).optional(),
});

export const updateDeliverySettingsSchema = Joi.object({
  deliveryPricingMode: Joi.string().valid("fixed_price", "distance_based").optional(),
  pricingMode: Joi.string().valid("fixed_price", "distance_based").optional(),
  customerBaseDeliveryFee: Joi.number().min(0).optional(),
  riderBasePayout: Joi.number().min(0).optional(),
  baseDeliveryCharge: Joi.number().min(0).optional(),
  baseDistanceCapacityKm: Joi.number().min(0).optional(),
  incrementalKmSurcharge: Joi.number().min(0).optional(),
  deliveryPartnerRatePerKm: Joi.number().min(0).optional(),
  fleetCommissionRatePerKm: Joi.number().min(0).optional(),
  fixedDeliveryFee: Joi.number().min(0).optional(),
  handlingFeeStrategy: Joi.string()
    .valid("highest_category_fee", "sum_of_category_fees", "max_single_fee", "per_item_fee")
    .optional(),
  codEnabled: Joi.boolean().optional(),
  onlineEnabled: Joi.boolean().optional(),
  // Customer & Rider Pricing types and rates
  customerPricingType: Joi.string().valid("fixed", "distance").optional(),
  customerFixedCharge: Joi.number().min(0).optional(),
  customerBaseDistance: Joi.number().min(0).optional(),
  customerBaseCharge: Joi.number().min(0).optional(),
  customerExtraPerKm: Joi.number().min(0).optional(),
  riderEarningType: Joi.string().valid("fixed", "distance").optional(),
  riderFixedEarning: Joi.number().min(0).optional(),
  riderBaseDistance: Joi.number().min(0).optional(),
  riderBaseEarning: Joi.number().min(0).optional(),
  riderExtraPerKm: Joi.number().min(0).optional(),
}).or(
  "deliveryPricingMode",
  "pricingMode",
  "customerBaseDeliveryFee",
  "riderBasePayout",
  "baseDeliveryCharge",
  "baseDistanceCapacityKm",
  "incrementalKmSurcharge",
  "deliveryPartnerRatePerKm",
  "fleetCommissionRatePerKm",
  "fixedDeliveryFee",
  "handlingFeeStrategy",
  "codEnabled",
  "onlineEnabled",
  "customerPricingType",
  "customerFixedCharge",
  "customerBaseDistance",
  "customerBaseCharge",
  "customerExtraPerKm",
  "riderEarningType",
  "riderFixedEarning",
  "riderBaseDistance",
  "riderBaseEarning",
  "riderExtraPerKm",
);
