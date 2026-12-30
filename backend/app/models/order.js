import mongoose from "mongoose";
import { WORKFLOW_STATUS } from "../constants/orderWorkflow.js";
import {
  ALL_ORDER_PAYMENT_STATUSES,
  ALL_ORDER_SETTLEMENT_STATUSES,
  ALL_PAYMENT_MODES,
  CURRENCY,
} from "../constants/finance.js";

const orderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Seller",
    },

    items: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Product",
          required: true,
        },
        name: String,
        quantity: {
          type: Number,
          required: true,
          min: 1,
        },
        price: {
          type: Number,
          required: true,
        },
        variantSlot: String,
        variantName: String, // e.g. "L / Red" so the seller knows which one to pack
        image: String,
        kitAddons: [
          {
            addonId: {
              type: mongoose.Schema.Types.ObjectId,
              ref: "KitAddonItem",
            },
            name: String,
            image: String,
            quantity: Number,
            price: Number,
            unit: String,
            subtotal: Number,
          }
        ]
      },
    ],
    /** Add-on items selected by customer for monthly kit orders (Atta, Oil, Rice etc.) */
    kitAddons: [
      {
        addonId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "KitAddonItem",
        },
        name: String,
        image: String,
        quantity: {
          type: Number,
          min: 1,
          default: 1,
        },
        price: Number,       // Price snapshot at time of order
        unit: String,        // e.g. "1 kg", "1 L"
        subtotal: Number,    // quantity × price
      },
    ],
    address: {
      type: {
        type: String,
        enum: ["Home", "Work", "Other"],
        default: "Home",
      },
      name: String,
      address: String,
      city: String,
      state: String,
      pincode: String,
      phone: String,
      receiverName: String,
      receiverPhone: String,
      landmark: String,
      location: {
        lat: Number,
        lng: Number,
      },
    },
    /**
     * @deprecated Phase 4 (P4-7). Use the canonical `paymentMode` +
     * `paymentStatus` top-level fields and the `paymentBreakdown` nested
     * doc instead. This nested doc remains as a legacy mirror for the
     * frontend; the `pre('save')`/`pre('findOneAndUpdate')` sync hooks
     * keep `payment.method` / `payment.status` aligned with the canonical
     * fields. Will be removed in Phase 7.
     */
    payment: {
      method: {
        type: String,
        enum: ["cash", "online", "wallet", "upi_qr"],
        default: "cash",
      },
      status: {
        type: String,
        enum: ["pending", "completed", "failed", "refunded"],
        default: "pending",
      },
      transactionId: String,
    },
    utrNumber: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },
    utrSubmittedAt: {
      type: Date,
      default: null,
    },
    // UPI QR only: when this order is auto-cancelled if admin has not verified the payment
    // (or the customer has not sent a UTR). Null/absent = never auto-cancelled (older orders).
    upiApprovalExpiresAt: {
      type: Date,
      default: null,
    },
    // When admin verified the UPI payment. The generic stale-order cleanup counts from here, not createdAt.
    upiApprovedAt: { type: Date, default: null },
    // Set when the system cancelled the order because the UPI payment was not verified in time.
    upiExpiryCancelledAt: { type: Date, default: null },
    paymentRejectedReason: {
      type: String,
      default: null,
    },
    /**
     * @deprecated Phase 4 (P4-7). Use the canonical `paymentBreakdown`
     * nested doc (frozen finance snapshot) instead. Kept as a read-only
     * mirror for legacy clients. Writes here propagate via the pre('save')
     * snapshot logic; new flows should write to `paymentBreakdown.*`.
     */
    pricing: {
      subtotal: Number,
      deliveryFee: Number,
      platformFee: Number,
      // Cash on Delivery fee (= Shiprocket's extra COD charge); 0 for prepaid orders
      codFee: { type: Number, default: 0 },
      gst: Number,
      tip: {
        type: Number,
        default: 0,
      },
      discount: {
        type: Number,
        default: 0,
      },
      total: Number,
      walletAmount: {
        type: Number,
        default: 0,
      },
    },
    paymentMode: {
      type: String,
      enum: ALL_PAYMENT_MODES,
      default: "COD",
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ALL_ORDER_PAYMENT_STATUSES,
      default: "CREATED",
      index: true,
    },
    // Cash on Delivery orders of chosen categories: the part paid online first (utils/codAdvance.js).
    // Absent on every other order. The cash to collect is total - amount.
    codAdvance: {
      amount: { type: Number, min: 0 },
      status: { type: String, enum: ["PENDING", "PAID", "REFUNDED", "FORFEITED"] },
      paidAt: { type: Date },
      closedAt: { type: Date },
      transactionId: { type: String },
    },
    stockReservation: {
      status: {
        type: String,
        enum: ["RESERVED", "COMMITTED", "RELEASED"],
        default: "COMMITTED",
        index: true,
      },
      reservedAt: {
        type: Date,
        default: Date.now,
      },
      expiresAt: {
        type: Date,
        default: null,
      },
      releasedAt: {
        type: Date,
        default: null,
      },
    },
    checkoutGroupId: {
      type: String,
      index: true,
      default: null,
    },
    checkoutGroupSize: {
      type: Number,
      default: 1,
    },
    checkoutGroupIndex: {
      type: Number,
      default: 0,
    },
    placement: {
      idempotencyKey: {
        type: String,
        default: undefined,
      },
      idempotencyKeyExpiry: {
        type: Date,
        default: null,
      },
      createdFrom: {
        type: String,
        enum: ["DIRECT_ITEMS", "CART"],
        default: "DIRECT_ITEMS",
      },
    },
    orderStatus: {
      type: String,
      default: "pending",
      index: true,
    },
    settlementStatus: {
      overall: {
        type: String,
        enum: ALL_ORDER_SETTLEMENT_STATUSES,
        default: "PENDING",
      },
      sellerPayout: {
        type: String,
        enum: ["NOT_APPLICABLE", "HOLD", "PENDING", "PROCESSING", "COMPLETED", "FAILED", "CANCELLED"],
        default: "PENDING",
      },
      riderPayout: {
        type: String,
        enum: ["NOT_APPLICABLE", "PENDING", "PROCESSING", "COMPLETED", "FAILED"],
        default: "PENDING",
      },
      adminEarningCredited: {
        type: Boolean,
        default: false,
      },
      reconciledAt: {
        type: Date,
        default: null,
      },
    },
    distanceSnapshot: {
      distanceKmActual: { type: Number, default: 0 },
      distanceKmRounded: { type: Number, default: 0 },
      source: { type: String, default: "haversine" },
    },
    
    // --- NEW Delivery Info (Source of truth for route distance & earnings) ---
    delivery: {
      pickupLocation: {
        lat: Number,
        lng: Number
      },
      customerLocation: {
        lat: Number,
        lng: Number
      },
      routeDistanceKm: Number,
      routeDistanceMeters: Number,
      routeDurationMinutes: Number,
      routePolyline: String,
      routeType: {
        type: String,
        default: "road"
      },
      customerDeliveryCharge: Number,
      riderEarning: Number,
      riderEarningType: {
        type: String,
        enum: ["fixed", "distance"]
      }
    },
    // -------------------------------------------------------------------------

    // Hybrid Delivery: LOCAL (In-House Riders) vs SHIPROCKET (Courier)
    fulfillmentType: {
      type: String,
      enum: ["LOCAL", "SHIPROCKET"],
      default: "LOCAL",
      index: true,
    },
    deliveryEstimate: {
      type: String,
      default: "20-35 mins",
    },
    // Short-lived lock so a double click on "Packed" (or the retry job) cannot book the same
    // parcel on Shiprocket twice. Top-level on purpose: `shiprocket` is rewritten wholesale
    // while booking, which would wipe a lock stored inside it.
    shiprocketFulfillLockUntil: { type: Date, default: null },
    shiprocket: {
      // true when the courier booking was only SIMULATED (test mode, no real courier was booked)
      simulated: { type: Boolean, default: false },
      shipmentId: { type: String, default: null, index: true },
      shiprocketOrderId: { type: String, default: null },
      awb: { type: String, default: null, index: true },
      courierName: { type: String, default: null },
      courierId: { type: String, default: null },
      labelUrl: { type: String, default: null },
      manifestUrl: { type: String, default: null },
      currentStatus: {
        type: String,
        default: "PENDING_DISPATCH",
      },
      currentStatusCode: { type: Number, default: 0 },
      etd: { type: String, default: null },
      trackingUrl: { type: String, default: null },
      reverseShipmentId: { type: String, default: null, index: true },
      reverseAwb: { type: String, default: null, index: true },
      reverseCourierName: { type: String, default: null },
      reverseStatus: { type: String, default: null },
      reverseLabelUrl: { type: String, default: null },
      pickupScheduledAt: { type: Date, default: null },
      shippedAt: { type: Date, default: null },
      deliveredAt: { type: Date, default: null },
      lastEventAt: { type: Date, default: null },
      // "Packed" auto-pipeline (shipment -> AWB -> pickup -> label). COMPLETE when every step
      // worked; otherwise the first step that failed, and the retry job / Retry button resumes there.
      automation: {
        state: {
          type: String,
          enum: ["COMPLETE", "AWB_PENDING", "PICKUP_PENDING", "LABEL_PENDING", null],
          default: null,
        },
        lastError: { type: String, default: null },
        attempts: { type: Number, default: 0 },
        lastAttemptAt: { type: Date, default: null },
      },
      // What the courier really charged for the forward shipment (Shiprocket's figure or one typed in by the admin).
      freightCharge: { type: Number, default: null },
      weightDiscrepancyAmount: { type: Number, default: 0 },
      // How much of that has already been taken from the seller (payout reduced / wallet debited).
      weightDiscrepancyApplied: { type: Number, default: 0 },
      weightDiscrepancyReason: { type: String, default: null },
      chargedWeightKg: { type: Number, default: 0 },
      enteredWeightKg: { type: Number, default: 0 },
      history: [
        {
          status: String,
          location: String,
          timestamp: { type: Date, default: Date.now },
          remarks: String,
          source: { type: String, default: "system" },
        },
      ],
    },

    pricingSnapshot: {
      deliverySettings: {
        type: Object,
        default: {},
      },
      handlingFeeStrategy: {
        type: String,
        default: null,
      },
      handlingCategoryUsed: {
        type: Object,
        default: {},
      },
      categoryCommissionSettings: {
        type: Array,
        default: [],
      },
    },
    paymentBreakdown: {
      currency: { type: String, default: CURRENCY },
      productSubtotal: { type: Number, default: 0 },
      deliveryFeeCharged: { type: Number, default: 0 },
      handlingFeeCharged: { type: Number, default: 0 },
      // Cash on Delivery fee taken from the customer = the extra Shiprocket charges for COD on this order
      codFeeCharged: { type: Number, default: 0 },
      tipTotal: { type: Number, default: 0 },
      discountTotal: { type: Number, default: 0 },
      taxTotal: { type: Number, default: 0 },
      grandTotal: { type: Number, default: 0 },
      sellerPayoutTotal: { type: Number, default: 0 },
      adminProductCommissionTotal: { type: Number, default: 0 },
      riderPayoutBase: { type: Number, default: 0 },
      riderPayoutDistance: { type: Number, default: 0 },
      riderPayoutBonus: { type: Number, default: 0 },
      riderTipAmount: { type: Number, default: 0 },
      riderPayoutTotal: { type: Number, default: 0 },
      platformLogisticsMargin: { type: Number, default: 0 },
      platformTotalEarning: { type: Number, default: 0 },
      codCollectedAmount: { type: Number, default: 0 },
      codRemittedAmount: { type: Number, default: 0 },
      codPendingAmount: { type: Number, default: 0 },
      walletAmount: { type: Number, default: 0 },
      distanceKmActual: { type: Number, default: 0 },
      distanceKmRounded: { type: Number, default: 0 },
      // how the distance behind the delivery charge was worked out:
      // route | no_customer_location | no_store_location | route_unavailable | too_far_capped | courier
      distanceSource: { type: String, default: null },
      snapshots: {
        deliverySettings: { type: Object, default: {} },
        categoryCommissionSettings: { type: Array, default: [] },
        handlingFeeStrategy: { type: String, default: null },
        handlingCategoryUsed: { type: Object, default: {} },
      },
      lineItems: {
        type: Array,
        default: [],
      },
    },
    financeFlags: {
      onlinePaymentCaptured: { type: Boolean, default: false },
      codMarkedCollected: { type: Boolean, default: false },
      deliveredSettlementApplied: { type: Boolean, default: false },
      sellerPayoutQueued: { type: Boolean, default: false },
      riderPayoutQueued: { type: Boolean, default: false },
      adminEarningCredited: { type: Boolean, default: false },
      // true only when the earning was really written to the ledger (online orders, and cash orders from now on)
      adminEarningBooked: { type: Boolean, default: false },
      // Added in Phase 1 (audit-plan ticket P1-3). These flags were
      // already written and read by orderController, orderFinanceService,
      // orderWorkflowController, and returnWindowReleaseJob, but they
      // weren't declared on the schema, so Mongoose silently dropped
      // every write. Declaring them here makes the existing logic
      // actually take effect; no code change is needed elsewhere.
      sellerPayoutHeld: { type: Boolean, default: false },
      returnPickupCommissionPaid: { type: Boolean, default: false },
      // Audit Phase 3 (C-3): set by `reverseOrderFinanceOnCancellation`
      // inside the same transaction that issues the wallet refund and the
      // gateway debit. Acts as the idempotency guard so that every v2
      // cancellation entry point (sellerRejectAtomic, seller/delivery
      // timeout jobs, customerCancelV2, orderAutoCancelJob) can call the
      // reversal through `compensateOrderCancellation` without risk of
      // double-refunding when retries fire. Pre-existing cancelled orders
      // default to `false`; their reversal has never run and they will
      // refund on the next call. If that is undesired for a historical
      // dataset, gate the v2 call with `paymentBreakdown.grandTotal != null`
      // (already enforced) and an operational backfill.
      cancellationReversalApplied: { type: Boolean, default: false },
    },
    // Audit Phase 5 (C-2 + C-4 + H-2 + H-6 + H-7): canonical coupon
    // reference + frozen rule snapshot persisted at place-order so the
    // discount decision can be audited and per-user usage counts can be
    // computed from real data. Both fields are additive and default to
    // null — historical orders are unaffected. Populated only when the
    // `SERVER_SIDE_COUPON_ENGINE` feature flag is on; legacy/off-flag
    // orders keep these fields empty.
    coupon: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Coupon",
      default: null,
      index: true,
    },
    couponSnapshot: {
      couponId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Coupon",
        default: null,
      },
      code: { type: String, default: null },
      title: { type: String, default: null },
      discountType: { type: String, default: null },
      discountValue: { type: Number, default: 0 },
      maxDiscount: { type: Number, default: null },
      couponType: { type: String, default: null },
      minOrderValue: { type: Number, default: 0 },
      minItems: { type: Number, default: 0 },
      perUserLimit: { type: Number, default: null },
      usageLimit: { type: Number, default: null },
      validFrom: { type: Date, default: null },
      validTill: { type: Date, default: null },
      // Resolved at apply time so the snapshot is a self-contained record.
      cartSubtotalAtApply: { type: Number, default: 0 },
      discountAmountApplied: { type: Number, default: 0 },
      freeDeliveryApplied: { type: Boolean, default: false },
      appliedAt: { type: Date, default: null },
    },
    status: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "packed",
        "out_for_delivery",
        "delivered",
        "cancelled",
        "returned",
      ],
      default: "pending",
    },
    workflowStatus: {
      type: String,
      enum: Object.values(WORKFLOW_STATUS),
    },
    workflowVersion: {
      type: Number,
      default: 1,
    },
    sellerPendingExpiresAt: Date,
    // When a still-unconfirmed order is cancelled by the system (48 h by default). sellerPendingExpiresAt above is
    // only the 5-minute "late" mark. Orders created before this field existed have none and keep the old rule.
    sellerAutoCancelAt: Date,
    deliverySearchExpiresAt: Date,
    sellerAcceptedAt: Date,
    assignedAt: Date,
    assignmentVersion: {
      type: Number,
      default: 0,
    },
    deliverySearchMeta: {
      radiusMeters: { type: Number, default: 5000 },
      attempt: { type: Number, default: 1 },
      lastBroadcastAt: Date,
      escalated: { type: Boolean, default: false },
      escalatedAt: Date,
    },
    pickupConfirmedAt: Date,
    pickupReadyAt: Date,
    outForDeliveryAt: Date,
    deliveryRiderStep: {
      type: Number,
      min: 1,
      max: 4,
    },
    timeSlot: {
      type: String,
      default: "now",
    },
    deliveryBoy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Delivery",
    },
    /**
     * @deprecated Phase 4 (P4-9). Use the canonical `deliveryBoy` field.
     * All indexes and the workflow state machine reference `deliveryBoy`.
     * The pre('save') and pre('findOneAndUpdate') hooks mirror writes
     * between the two until Phase 7 drops this field. NEW code should
     * read/write `deliveryBoy` only.
     */
    deliveryPartner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Delivery",
    },
    cancelledBy: {
      type: String,
      enum: ["customer", "seller", "admin", "system"],
    },
    cancelReason: String,
    // When the order became cancelled (shown in the customer's order updates). Older cancelled orders have none: the app falls back to updatedAt.
    cancelledAt: { type: Date, default: null },
    deviceType: {
      type: String,
      enum: ["Mobile", "Desktop", "Tablet"],
      default: "Mobile",
    },
    trafficSource: {
      type: String,
      enum: ["Direct", "Search", "Social", "Referral"],
      default: "Direct",
    },
    expiresAt: {
      type: Date,
    },
    acceptedAt: {
      type: Date,
    },
    deliveredAt: {
      type: Date,
    },
    skippedBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Delivery",
      },
    ],
    returnStatus: {
      type: String,
      enum: [
        "none",
        "return_requested",
        "return_approved",
        "return_rejected",
        "return_pickup_assigned",
        "return_in_transit",
        "return_drop_pending",
        "returned",
        "qc_passed",
        "qc_failed",
        "refund_completed",
      ],
      default: "none",
    },
    returnRequestedAt: {
      type: Date,
    },
    returnEligibleAt: {
      type: Date,
    },
    returnWindowExpiresAt: {
      type: Date,
    },
    returnDeadline: {
      type: Date,
    },
    returnReason: {
      type: String,
    },
    returnReasonDetail: {
      type: String,
    },
    // Structured reason (constants/returnReasons.js) and whose fault it is; decides who pays the
    // return-pickup fee. null on returns made before this existed (treated as "unknown": platform pays).
    // What the return actually did to the money (set once, when the refund is completed). Used by the
    // Returns pages and for audit. All amounts in rupees.
    returnFinance: {
      appliedAt: { type: Date, default: null },
      refundAmount: { type: Number, default: 0 }, // customer's wallet refund (what they paid for the items)
      itemValue: { type: Number, default: 0 }, // price of the returned items before any coupon
      discountShare: { type: Number, default: 0 }, // the returned items' share of the coupon discount (not refunded)
      sellerShare: { type: Number, default: 0 }, // what the seller had earned on the returned items
      adminCommission: { type: Number, default: 0 }, // admin commission on the returned items
      adminCommissionReversed: { type: Number, default: 0 }, // taken back from admin earnings (online orders only)
      pickupFee: { type: Number, default: 0 },
      pickupFeePayer: { type: String, enum: ["seller", "platform", null], default: null },
      sellerCharged: { type: Number, default: 0 }, // sellerShare (+ pickup fee when the seller pays it)
      fromPendingPayout: { type: Number, default: 0 }, // part taken off a not-yet-paid payout
      fromWallet: { type: Number, default: 0 }, // part debited from the seller's wallet
      owedBySeller: { type: Number, default: 0 }, // part the seller could not cover now (recovered later)
      payoutAction: { type: String, enum: ["cancelled", "reduced", "wallet_debited", "none", null], default: null },
    },
    // How many "the seller has not answered this return request" reminders were sent (see returnRequestSlaService).
    returnRequestReminderStage: { type: Number, default: 0 },
    // Approved return whose pickup has not started (see returnPickupRecoveryService).
    // Courier return: what the reverse shipment really cost (Shiprocket's figure or typed in by the admin), and
    // how much of it has already been taken from the seller (when the return was the seller's fault).
    returnFreightCharge: { type: Number, default: null },
    returnFreightApplied: { type: Number, default: 0 },
    returnFreightSource: { type: String, default: null },
    // QC outcome: may the returned items go back into the seller's sellable stock? (null = old orders: yes)
    returnQcRestock: { type: Boolean, default: null },
    // What the platform really earns on this order (see utils/platformEarning.js); the admin report adds these up.
    platformEarning: {
      net: { type: Number, default: null },
      parts: { type: Object, default: null },
      updatedAt: { type: Date, default: null },
    },
    returnPickupStuckAt: { type: Date, default: null },
    returnPickupRecoveryAttempts: { type: Number, default: 0 },
    returnPickupRecoveryAt: { type: Date, default: null },
    returnPickupAlertedAt: { type: Date, default: null },
    returnReasonCode: { type: String, default: null },
    returnFault: { type: String, enum: ["seller", "customer", "unknown", null], default: null },
    returnConditionAssurance: {
      type: Boolean,
      default: false,
    },
    returnImages: [{ type: String }],
    returnItems: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Product",
          required: true,
        },
        name: String,
        quantity: {
          type: Number,
          required: true,
          min: 1,
        },
        price: {
          type: Number,
          required: true,
        },
        variantSlot: String,
        variantName: String, // e.g. "L / Red" so the seller knows which one to pack
        itemIndex: {
          type: Number,
        },
        status: {
          type: String,
          enum: ["requested", "approved", "rejected", "returned"],
          default: "requested",
        },
      },
    ],
    returnRejectedReason: {
      type: String,
    },
    returnDeliveryBoy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Delivery",
    },
    // Return-pickup assignment workflow (mirrors deliverySearch*). Only
    // populated while `returnStatus === "return_pickup_assigned"` and the
    // pickup is in the broadcast / radius-expansion phase.
    returnSearchExpiresAt: Date,
    returnSearchMeta: {
      radiusMeters: { type: Number, default: 5000 },
      attempt: { type: Number, default: 1 },
      lastBroadcastAt: Date,
    },
    returnDeliveryCommission: {
      type: Number,
      default: 0,
    },
    returnRefundAmount: {
      type: Number,
      default: 0,
    },
    returnPickedAt: {
      type: Date,
    },
    returnDeliveredBackAt: {
      type: Date,
    },
    returnQcStatus: {
      type: String,
      enum: ["passed", "failed"],
    },
    returnQcAt: {
      type: Date,
    },
    returnQcBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
    },
    returnQcNote: {
      type: String,
    },
    // Who made the QC decision: "seller" | "admin" | "system" (auto-pass).
    returnQcByRole: {
      type: String,
      enum: ["seller", "admin", "system"],
    },
    // Proof photos the seller must attach when failing a QC.
    returnQcEvidenceImages: [{ type: String }],
    returnQcAutoPassed: { type: Boolean, default: false },
    // Deadline tracking for the QC SLA job:
    // 0 = nothing sent, 1 = 24h reminder, 2 = 40h reminder, 3 = escalated to admin (48h).
    returnQcReminderStage: { type: Number, default: 0 },
    // Customer dispute against a failed QC (one per return).
    returnDispute: {
      status: {
        type: String,
        enum: ["none", "open", "overturned", "upheld"],
        default: "none",
      },
      raisedAt: Date,
      reason: String,
      images: [{ type: String }],
      resolvedAt: Date,
      resolvedBy: { type: mongoose.Schema.Types.ObjectId },
      resolutionNote: String,
    },
    // Seller payout is held until the dispute window closes after a failed QC.
    returnQcPayoutReleasedAt: { type: Date },
    returnQcPayoutAttempts: { type: Number, default: 0 },
    // Customer refund retries (when the refund transaction fails after QC passed).
    returnRefundAttempts: { type: Number, default: 0 },
    returnRefundLastError: { type: String },
    returnPickupImages: [{ type: String }],
    returnPickupCondition: {
      type: String,
      enum: ["good", "damaged", "suspicious"],
    },
    returnPickupConditionNote: { type: String },
    returnDropVerifiedAt: { type: Date },
    returnDropVerifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Delivery",
    },
    refundIssuedAt: { type: Date },
    sellerPayoutReleasedAt: { type: Date },
    deliveryProofImages: [{ type: String }],
    otpValidatedAt: {
      type: Date,
    },
    otpValidationLocation: {
      lat: Number,
      lng: Number,
    },
  },
  { timestamps: true },
);

orderSchema.index({ status: 1, seller: 1, deliveryBoy: 1, createdAt: -1 });
orderSchema.index({ customer: 1, status: 1, createdAt: -1 });
orderSchema.index({ status: 1, expiresAt: 1 });
orderSchema.index({ seller: 1, returnStatus: 1, returnRequestedAt: -1 });
orderSchema.index({ workflowStatus: 1, sellerPendingExpiresAt: 1 });
orderSchema.index({ workflowStatus: 1, sellerAutoCancelAt: 1 });
orderSchema.index({ workflowStatus: 1, deliverySearchExpiresAt: 1 });
orderSchema.index({ returnStatus: 1, returnSearchExpiresAt: 1 });
orderSchema.index({ deliveryBoy: 1, workflowStatus: 1 });
orderSchema.index({ paymentMode: 1, paymentStatus: 1, createdAt: -1 });
orderSchema.index({ orderStatus: 1, "settlementStatus.overall": 1, createdAt: -1 });
orderSchema.index({ seller: 1, "settlementStatus.sellerPayout": 1, status: 1 });
orderSchema.index({ deliveryBoy: 1, "settlementStatus.riderPayout": 1, status: 1 });
orderSchema.index(
  { customer: 1, "placement.idempotencyKey": 1, createdAt: -1 },
  {
    partialFilterExpression: {
      "placement.idempotencyKey": { $type: "string" },
    },
  },
);
orderSchema.index({ "stockReservation.status": 1, "stockReservation.expiresAt": 1 });
orderSchema.index({ checkoutGroupId: 1, createdAt: -1 });
orderSchema.index({ checkoutGroupId: 1, checkoutGroupIndex: 1 });
orderSchema.index(
  { "placement.idempotencyKeyExpiry": 1 },
  { 
    expireAfterSeconds: 0,
    partialFilterExpression: { "placement.idempotencyKeyExpiry": { $type: "date" } }
  }
);
orderSchema.index({ customer: 1, createdAt: -1, _id: -1 });
orderSchema.index({ seller: 1, createdAt: -1, _id: -1 });

// ─── Additional performance-critical indexes ──────────────────────────────

// Admin dashboard: all orders sorted by date (most expensive query)
orderSchema.index({ status: 1, createdAt: -1, _id: -1 });
orderSchema.index({ createdAt: -1, _id: -1 });

// Delivery partner: active orders assigned to them
orderSchema.index({ deliveryBoy: 1, status: 1, createdAt: -1 });
orderSchema.index({ deliveryPartner: 1, status: 1, createdAt: -1 });

// Payment/settlement queue
orderSchema.index({ paymentStatus: 1, createdAt: -1 });
orderSchema.index({ "settlementStatus.overall": 1, createdAt: -1 });

// Return/refund workflow
orderSchema.index({ returnStatus: 1, returnRequestedAt: -1 });
orderSchema.index({ customer: 1, returnStatus: 1, createdAt: -1 });

// UPI QR auto-cancel sweep
orderSchema.index(
  { upiApprovalExpiresAt: 1 },
  { partialFilterExpression: { upiApprovalExpiresAt: { $type: "date" } } },
);

// Seller dashboard with status filter
orderSchema.index({ seller: 1, status: 1, createdAt: -1 });

// Core lifecycle states that `orderStatus` mirrors. "returned" is deliberately
// excluded: delivered orders keep orderStatus "delivered" (review eligibility,
// settlement) while `status` can become "returned".
const MIRRORED_CORE_STATUSES = new Set([
  "pending",
  "confirmed",
  "packed",
  "out_for_delivery",
  "delivered",
  "cancelled",
]);

orderSchema.pre('save', function(next) {
  if (this.status === "cancelled" && !this.cancelledAt) {
    this.cancelledAt = new Date();
  }
  if (!this.orderStatus) {
    this.orderStatus = this.status || "pending";
  }
  // A document save that changes `status` but forgets `orderStatus` would drift
  // (update-queries are already mirrored by the findOneAndUpdate hook below).
  if (
    !this.isNew &&
    this.isModified("status") &&
    !this.isModified("orderStatus") &&
    MIRRORED_CORE_STATUSES.has(this.status)
  ) {
    this.orderStatus = this.status;
  }
  if (!this.status && this.orderStatus) {
    this.status = this.orderStatus;
  }
  if (!this.paymentMode) {
    const method = String(this.payment?.method || "").toLowerCase();
    this.paymentMode = method === "online" ? "ONLINE" : method === "upi_qr" ? "UPI_QR" : "COD";
  }
  if (!this.paymentStatus) {
    const paymentStatusLegacy = String(this.payment?.status || "").toLowerCase();
    if (this.paymentMode === "ONLINE") {
      this.paymentStatus = paymentStatusLegacy === "completed" ? "PAID" : "CREATED";
    } else if (this.paymentMode === "UPI_QR") {
      this.paymentStatus = paymentStatusLegacy === "completed" ? "PAID" : "AWAITING_VERIFICATION";
    } else {
      this.paymentStatus = paymentStatusLegacy === "completed" ? "CASH_COLLECTED" : "PENDING_CASH_COLLECTION";
    }
  }
  if (!this.settlementStatus?.overall) {
    this.settlementStatus = {
      ...(this.settlementStatus || {}),
      overall: this.settlementStatus?.overall || "PENDING",
      sellerPayout: this.settlementStatus?.sellerPayout || "PENDING",
      riderPayout: this.settlementStatus?.riderPayout || "PENDING",
      adminEarningCredited: Boolean(this.settlementStatus?.adminEarningCredited),
      reconciledAt: this.settlementStatus?.reconciledAt || null,
    };
  }
  if (!this.deliveryPartner && this.deliveryBoy) {
    this.deliveryPartner = this.deliveryBoy;
  }
  if (!this.deliveryBoy && this.deliveryPartner) {
    this.deliveryBoy = this.deliveryPartner;
  }
  if (!this.customer) {
    const error = new Error('Order must have a valid customer reference');
    error.name = 'ValidationError';
    return next(error);
  }
  next();
});

// Phase 4 P4-1: keep legacy mirror fields in sync on every findOneAndUpdate.
//
// The Order document has two parallel representations:
//   - Canonical: `paymentStatus`, `orderStatus`, `paymentMode`
//   - Legacy:    `payment.status`, `payment.method`, `status`
//
// The `pre('save')` hook below handles document-style saves, but a direct
// `Order.findOneAndUpdate({_id}, { $set: { paymentStatus: "PAID" }})` would
// previously leave `payment.status: "pending"` — drift accumulates.
//
// This hook normalises ANY findOneAndUpdate / updateOne / updateMany that
// hits the schema with a $set on a canonical field. It NEVER overrides an
// explicit legacy-field write — if the caller already supplied both, we
// respect their intent.
const PAYMENT_STATUS_TO_LEGACY = {
  PAID: "completed",
  CASH_COLLECTED: "completed",
  COD_RECONCILED: "completed",
  REFUNDED: "refunded",
  FAILED: "failed",
  REJECTED: "failed",
  AWAITING_VERIFICATION: "pending",
};

function deriveLegacyPaymentStatus(canonical) {
  return PAYMENT_STATUS_TO_LEGACY[canonical] || "pending";
}

function mirrorCanonicalToLegacy(update) {
  if (!update || typeof update !== "object") return;
  const set = update.$set || update;
  if (!set || typeof set !== "object") return;

  // status ↔ orderStatus mirror (both are user-facing).
  if (set.status && set.orderStatus == null) {
    set.orderStatus = set.status;
  }
  if (set.orderStatus && set.status == null) {
    set.status = set.orderStatus;
  }

  // paymentStatus → payment.status (legacy nested doc).
  if (set.paymentStatus && set["payment.status"] == null) {
    set["payment.status"] = deriveLegacyPaymentStatus(set.paymentStatus);
  }

  // paymentMode → payment.method (legacy nested doc). The legacy enum
  // values are "cash" / "online" / "wallet"; we never derive "wallet"
  // automatically (it is set explicitly by the wallet-payment flow).
  if (set.paymentMode && set["payment.method"] == null) {
    set["payment.method"] = set.paymentMode === "ONLINE" ? "online" : set.paymentMode === "UPI_QR" ? "upi_qr" : "cash";
  }

  // deliveryBoy ↔ deliveryPartner mirror (Phase 4 P4-9 prep).
  if (set.deliveryBoy && set.deliveryPartner == null) {
    set.deliveryPartner = set.deliveryBoy;
  }
  if (set.deliveryPartner && set.deliveryBoy == null) {
    set.deliveryBoy = set.deliveryPartner;
  }

  // Re-attach if we were mutating a $set wrapper.
  if (update.$set) update.$set = set;
}

orderSchema.pre('findOneAndUpdate', function(next) {
  const update = this.getUpdate() || {};
  if (update.$unset && update.$unset.customer) {
    const error = new Error('Cannot unset customer field from order');
    error.name = 'ValidationError';
    return next(error);
  }
  if (update.$set && update.$set.customer === null) {
    const error = new Error('Cannot set customer field to null');
    error.name = 'ValidationError';
    return next(error);
  }
  mirrorCanonicalToLegacy(update);
  next();
});

// Phase 4 P4-1: same mirror for updateOne / updateMany.
function preUpdateMirror(next) {
  const update = this.getUpdate() || {};
  mirrorCanonicalToLegacy(update);
  next();
}
orderSchema.pre('updateOne', preUpdateMirror);
orderSchema.pre('updateMany', preUpdateMirror);

export default mongoose.model("Order", orderSchema);
