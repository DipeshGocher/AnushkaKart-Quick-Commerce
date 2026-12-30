import crypto from "crypto";
import mongoose from "mongoose";

import Order from "../models/order.js";
import CheckoutGroup from "../models/checkoutGroup.js";
import Payment from "../models/payment.js";
import PaymentWebhookEvent from "../models/paymentWebhookEvent.js";
import { ORDER_PAYMENT_STATUS } from "../constants/finance.js";
import {
  PAYMENT_EVENT_SOURCE,
  PAYMENT_STATUS,
  canTransitionPaymentStatus,
} from "../constants/payment.js";
import { handleCodAdvanceFinance, handleOnlineOrderFinance } from "./finance/orderFinanceService.js";
import { COD_ADVANCE_STATUS, codAdvanceAmount, isCodAdvancePending } from "../utils/codAdvance.js";
import {
  DEFAULT_SELLER_TIMEOUT_MS,
  DEFAULT_SELLER_AUTO_CANCEL_MS,
  WORKFLOW_STATUS,
} from "../constants/orderWorkflow.js";
import { afterPlaceOrderV2 } from "./orderWorkflowService.js";
import { emitNotificationEvent } from "../modules/notifications/notification.emitter.js";
import { NOTIFICATION_EVENTS } from "../modules/notifications/notification.constants.js";
import logger from "./logger.js";
import { getActivePaymentProvider } from "./payment/providerRegistry.js";

const MAX_MERCHANT_ORDER_ID_LENGTH = 40;

function sanitizeGatewayPayload(payload = {}) {
  return {
    merchantOrderId: payload.merchantOrderId,
    transactionId: payload.transactionId,
    amount: payload.amount,
    state: payload.state,
    responseCode: payload.responseCode,
    paymentMode: payload.paymentMode,
    meta: payload.meta || {},
  };
}

function sanitizeMerchantOrderIdPart(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function buildGatewayMerchantOrderId(publicOrderRef, attemptCount = 1) {
  const normalizedBase = sanitizeMerchantOrderIdPart(publicOrderRef) || "ORDER";
  const suffix = `-A${Math.max(1, Number(attemptCount) || 1)}`;
  const maxBaseLength = MAX_MERCHANT_ORDER_ID_LENGTH - suffix.length;
  const truncatedBase = normalizedBase.slice(0, Math.max(1, maxBaseLength));
  return `${truncatedBase}${suffix}`;
}

function toOrderLookup(orderRef) {
  if (!orderRef) return null;
  const trimmed = String(orderRef).trim();
  if (!trimmed) return null;
  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    return {
      $or: [{ _id: new mongoose.Types.ObjectId(trimmed) }, { orderId: trimmed }],
    };
  }
  return { orderId: trimmed };
}

function extractCheckoutGroupId(orderRef) {
  const trimmed = String(orderRef || "").trim().toUpperCase();
  if (!trimmed) return null;
  if (trimmed.startsWith("CHK-") || trimmed.startsWith("CG-")) {
    return trimmed;
  }
  return null;
}

async function resolvePaymentTarget(orderRef) {
  const checkoutGroupId = extractCheckoutGroupId(orderRef);
  if (checkoutGroupId) {
    const checkoutGroup = await CheckoutGroup.findOne({ checkoutGroupId }).lean();
    if (!checkoutGroup) {
      const err = new Error("Checkout group not found");
      err.statusCode = 404;
      throw err;
    }
    let orders = await Order.find({ checkoutGroupId })
      .sort({ checkoutGroupIndex: 1, createdAt: 1 });

    if (orders.length === 0) {
      const fallbackClauses = [];
      if (Array.isArray(checkoutGroup.orderIds) && checkoutGroup.orderIds.length > 0) {
        fallbackClauses.push({ _id: { $in: checkoutGroup.orderIds } });
      }
      if (Array.isArray(checkoutGroup.publicOrderIds) && checkoutGroup.publicOrderIds.length > 0) {
        fallbackClauses.push({ orderId: { $in: checkoutGroup.publicOrderIds } });
      }

      if (fallbackClauses.length > 0) {
        orders = await Order.find({ $or: fallbackClauses })
          .sort({ checkoutGroupIndex: 1, createdAt: 1 });
      }
    }

    if (orders.length === 0) {
      const err = new Error("Checkout group has no orders");
      err.statusCode = 404;
      throw err;
    }
    return {
      checkoutGroupId,
      checkoutGroup,
      orders,
      primaryOrder: orders[0],
      publicOrderRef: checkoutGroupId,
    };
  }

  const query = toOrderLookup(orderRef);
  if (!query) {
    const err = new Error("orderRef is required");
    err.statusCode = 400;
    throw err;
  }

  const order = await Order.findOne(query);
  if (!order) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }

  if (order.checkoutGroupId) {
    const orders = await Order.find({ checkoutGroupId: order.checkoutGroupId })
      .sort({ checkoutGroupIndex: 1, createdAt: 1 });
    const checkoutGroup = await CheckoutGroup.findOne({
      checkoutGroupId: order.checkoutGroupId,
    }).lean();
    return {
      checkoutGroupId: order.checkoutGroupId,
      checkoutGroup,
      orders: orders.length > 0 ? orders : [order],
      primaryOrder: order,
      publicOrderRef: order.checkoutGroupId,
    };
  }

  return {
    checkoutGroupId: null,
    checkoutGroup: null,
    orders: [order],
    primaryOrder: order,
    publicOrderRef: order.orderId,
  };
}

function validatePaymentEligibility(target, userId) {
  if (!target?.orders?.length) {
    const err = new Error("Order not found");
    err.statusCode = 404;
    throw err;
  }

  for (const order of target.orders) {
    if (String(order.customer) !== String(userId)) {
      const err = new Error("You are not allowed to pay for this order");
      err.statusCode = 403;
      throw err;
    }
    // online orders, and COD orders whose advance is still to be paid
    if (order.paymentMode !== "ONLINE" && !(order.paymentMode === "COD" && isCodAdvancePending(order))) {
      const err = new Error("Payment is allowed only for ONLINE orders");
      err.statusCode = 400;
      throw err;
    }
    if (
      order.status === "cancelled" ||
      order.workflowStatus === WORKFLOW_STATUS.CANCELLED ||
      order.status === "delivered" ||
      order.workflowStatus === WORKFLOW_STATUS.DELIVERED
    ) {
      const err = new Error("Payment is not allowed for this checkout state");
      err.statusCode = 409;
      throw err;
    }
    if (order.paymentStatus === ORDER_PAYMENT_STATUS.PAID) {
      const err = new Error("Order is already paid");
      err.statusCode = 409;
      throw err;
    }
    if (order.paymentStatus === ORDER_PAYMENT_STATUS.REFUNDED) {
      const err = new Error("Order payment has already been refunded");
      err.statusCode = 409;
      throw err;
    }
  }
}

function getPayableAmountPaise(target) {
  const amountRupees = target.orders.reduce(
    (sum, order) =>
      sum +
      (order?.paymentMode === "COD"
        ? codAdvanceAmount(order) // only the advance is paid online
        : Number(order?.paymentBreakdown?.grandTotal ?? order?.pricing?.total ?? 0)),
    0,
  );
  if (!Number.isFinite(amountRupees) || amountRupees <= 0) {
    const err = new Error("Unable to determine payable amount for this checkout");
    err.statusCode = 400;
    throw err;
  }
  return Math.round(amountRupees * 100);
}


function paymentStatusToOrderPaymentStatus(status) {
  if (status === PAYMENT_STATUS.CAPTURED) return ORDER_PAYMENT_STATUS.PAID;
  if (status === PAYMENT_STATUS.FAILED) return ORDER_PAYMENT_STATUS.FAILED;
  if (status === PAYMENT_STATUS.REFUNDED) return ORDER_PAYMENT_STATUS.REFUNDED;
  return ORDER_PAYMENT_STATUS.CREATED;
}

async function transitionPaymentState(payment, {
  nextStatus,
  source,
  reason = "",
  gatewayPaymentId = null,
  rawGatewayResponse = null,
}) {
  const currentStatus = payment.status || PAYMENT_STATUS.CREATED;
  if (currentStatus === nextStatus) {
    if (gatewayPaymentId && !payment.gatewayPaymentId) {
      payment.gatewayPaymentId = gatewayPaymentId;
    }
    if (rawGatewayResponse) {
      payment.rawGatewayResponse = {
        ...(payment.rawGatewayResponse || {}),
        ...sanitizeGatewayPayload(rawGatewayResponse),
      };
    }
    await payment.save();
    return payment;
  }

  if (!canTransitionPaymentStatus(currentStatus, nextStatus)) {
    const err = new Error(`Invalid payment transition ${currentStatus} -> ${nextStatus}`);
    err.statusCode = 409;
    throw err;
  }

  payment.status = nextStatus;
  if (gatewayPaymentId) payment.gatewayPaymentId = gatewayPaymentId;
  if (rawGatewayResponse) {
    payment.rawGatewayResponse = {
      ...(payment.rawGatewayResponse || {}),
      ...sanitizeGatewayPayload(rawGatewayResponse),
    };
  }
  payment.statusHistory.push({
    fromStatus: currentStatus,
    toStatus: nextStatus,
    source,
    reason,
    changedAt: new Date(),
  });
  if (nextStatus === PAYMENT_STATUS.CAPTURED) {
    payment.capturedAt = new Date();
  } else if (nextStatus === PAYMENT_STATUS.FAILED) {
    payment.failedAt = new Date();
    payment.failureReason = reason || payment.failureReason;
  } else if (nextStatus === PAYMENT_STATUS.REFUNDED) {
    payment.refundedAt = new Date();
  }
  await payment.save();
  return payment;
}

async function moveOrderToSellerPendingAfterPayment(orderId) {
  const now = new Date();
  const sellerPendingUntil = new Date(now.getTime() + DEFAULT_SELLER_TIMEOUT_MS());
  const sellerAutoCancelAt = new Date(now.getTime() + DEFAULT_SELLER_AUTO_CANCEL_MS());
  const updatedOrder = await Order.findOneAndUpdate(
    {
      _id: orderId,
      workflowVersion: { $gte: 2 },
      workflowStatus: WORKFLOW_STATUS.CREATED,
      $or: [
        { paymentMode: "ONLINE" },
        { paymentMode: "COD", "codAdvance.status": COD_ADVANCE_STATUS.PAID },
      ],
    },
    {
      $set: {
        workflowStatus: WORKFLOW_STATUS.SELLER_PENDING,
        sellerPendingExpiresAt: sellerPendingUntil,
        sellerAutoCancelAt,
        expiresAt: sellerAutoCancelAt,
      },
    },
    { new: true },
  );
  if (updatedOrder) {
    void afterPlaceOrderV2(updatedOrder).catch((error) => {
      logger.warn("afterPlaceOrderV2 failed", {
        scope: "moveOrderToSellerPendingAfterPayment",
        orderId: updatedOrder.orderId,
        orderObjectId: updatedOrder._id?.toString?.(),
        error: error.message,
      });
    });
  }
}

async function getRelatedOrdersForPayment(payment) {
  if (Array.isArray(payment.orderIds) && payment.orderIds.length > 0) {
    return Order.find({ _id: { $in: payment.orderIds } })
      .sort({ checkoutGroupIndex: 1, createdAt: 1 });
  }
  if (payment.checkoutGroupId) {
    return Order.find({ checkoutGroupId: payment.checkoutGroupId })
      .sort({ checkoutGroupIndex: 1, createdAt: 1 });
  }
  if (payment.order) {
    const order = await Order.findById(payment.order);
    return order ? [order] : [];
  }
  return [];
}

async function updateCheckoutGroupPaymentStatus(checkoutGroupId, nextStatus) {
  if (!checkoutGroupId) return;
  if (nextStatus === PAYMENT_STATUS.CAPTURED) {
    await CheckoutGroup.updateOne(
      { checkoutGroupId },
      {
        $set: {
          status: "PAID",
          paymentStatus: ORDER_PAYMENT_STATUS.PAID,
          "stockReservation.status": "COMMITTED",
        },
      },
    );
    return;
  }
  if (nextStatus === PAYMENT_STATUS.FAILED || nextStatus === PAYMENT_STATUS.CANCELLED) {
    await CheckoutGroup.updateOne(
      { checkoutGroupId },
      {
        $set: {
          paymentStatus: ORDER_PAYMENT_STATUS.FAILED,
        },
      },
    );
    return;
  }
  if (nextStatus === PAYMENT_STATUS.REFUNDED) {
    await CheckoutGroup.updateOne(
      { checkoutGroupId },
      {
        $set: {
          paymentStatus: ORDER_PAYMENT_STATUS.REFUNDED,
          status: "CANCELLED",
        },
      },
    );
  }
}

async function handleOrderSideEffectsFromPaymentStatus(payment, nextStatus, reason) {
  const orders = await getRelatedOrdersForPayment(payment);
  if (!orders.length) return;

  const forCodAdvance = orders.some((order) => order.paymentMode === "COD" && order.codAdvance?.status);

  if (nextStatus === PAYMENT_STATUS.CAPTURED) {
    for (const order of orders) {
      const moneyDetails = {
        actorId: null,
        transactionId: payment.gatewayPaymentId || "",
        metadata: {
          paymentId: payment._id.toString(),
          checkoutGroupId: payment.checkoutGroupId || null,
        },
      };
      if (forCodAdvance) {
        const advance = await handleCodAdvanceFinance(order._id, moneyDetails);
        // paid twice, or paid after the order had been cancelled: there is no order to announce
        if (!advance.placed) continue;
      } else {
        await handleOnlineOrderFinance(order._id, moneyDetails);
      }
      await moveOrderToSellerPendingAfterPayment(order._id);
      emitNotificationEvent(NOTIFICATION_EVENTS.ORDER_PLACED, {
        orderId: order.orderId,
        checkoutGroupId: payment.checkoutGroupId,
        customerId: order.customer,
        userId: order.customer,
      });

      emitNotificationEvent(NOTIFICATION_EVENTS.PAYMENT_SUCCESS, {
        orderId: order.orderId,
        checkoutGroupId: payment.checkoutGroupId,
        customerId: order.customer,
        userId: order.customer,
        sellerId: order.seller,
      });

      emitNotificationEvent(NOTIFICATION_EVENTS.NEW_ORDER, {
        orderId: order.orderId,
        sellerId: order.seller || undefined,
      });
    }
    // a COD checkout stays "cash pending": only its advance has been paid
    if (!forCodAdvance) await updateCheckoutGroupPaymentStatus(payment.checkoutGroupId, nextStatus);
    else if (payment.checkoutGroupId) {
      await CheckoutGroup.updateOne(
        { checkoutGroupId: payment.checkoutGroupId, status: "PAYMENT_PENDING" },
        { $set: { status: "CREATED", "stockReservation.status": "COMMITTED" } },
      );
    }
    return;
  }

  // A failed or waiting attempt changes nothing on a COD advance order: it stays unpaid (and hidden) until
  // paid, and is cancelled by the same timeout as an unpaid online order.
  if (forCodAdvance) {
    if (nextStatus === PAYMENT_STATUS.REFUNDED) {
      // refunded by hand in the gateway dashboard: the order still counts the advance as paid
      logger.warn("cod_advance_refunded_at_gateway", { paymentId: payment._id.toString(), publicOrderId: payment.publicOrderId });
    }
    return;
  }

  if (nextStatus === PAYMENT_STATUS.FAILED || nextStatus === PAYMENT_STATUS.CANCELLED) {
    // A failed gateway attempt is retryable while the order is still open.
    // Stock expiry / explicit cancellation remains responsible for release.
    await Order.updateMany(
      { _id: { $in: orders.map((order) => order._id) }, workflowStatus: WORKFLOW_STATUS.CREATED },
      { $set: { paymentStatus: ORDER_PAYMENT_STATUS.FAILED } },
    );
    await updateCheckoutGroupPaymentStatus(payment.checkoutGroupId, nextStatus);
    return;
  }

  if (nextStatus === PAYMENT_STATUS.REFUNDED) {
    await Order.updateMany(
      { _id: { $in: orders.map((order) => order._id) } },
      {
        $set: {
          paymentStatus: ORDER_PAYMENT_STATUS.REFUNDED,
          "payment.status": "refunded",
        },
      },
    );
    await updateCheckoutGroupPaymentStatus(payment.checkoutGroupId, nextStatus);
    for (const order of orders) {
      emitNotificationEvent(NOTIFICATION_EVENTS.REFUND_COMPLETED, {
        orderId: order.orderId,
        checkoutGroupId: payment.checkoutGroupId,
        customerId: order.customer,
        userId: order.customer,
        sellerId: order.seller,
      });
    }
    return;
  }

  await Order.updateMany(
    { _id: { $in: orders.map((order) => order._id) } },
    {
      $set: {
        paymentStatus: paymentStatusToOrderPaymentStatus(nextStatus),
      },
    },
  );
}

export async function createPaymentOrderForOrderRef({
  orderRef,
  userId,
  idempotencyKey = null,
  correlationId = null,
}) {
  const target = await resolvePaymentTarget(orderRef);
  validatePaymentEligibility(target, userId);
  const primaryOrder = target.primaryOrder;
  const paymentScopeQuery = target.checkoutGroupId
    ? { checkoutGroupId: target.checkoutGroupId }
    : { order: primaryOrder._id };

  if (idempotencyKey) {
    const existingForKey = await Payment.findOne({
      ...paymentScopeQuery,
      idempotencyKey,
    });
    if (existingForKey) {
      return {
        payment: existingForKey,
        redirectUrl: existingForKey.rawGatewayResponse?.redirectUrl,
        duplicate: true,
      };
    }
  }

  const existingOpenPayment = await Payment.findOne({
    ...paymentScopeQuery,
    status: {
      $in: [PAYMENT_STATUS.CREATED, PAYMENT_STATUS.PENDING],
    },
  }).sort({ createdAt: -1 });

  if (existingOpenPayment && (existingOpenPayment.rawGatewayResponse?.redirectUrl || existingOpenPayment.rawGatewayResponse?.razorpayOrderId)) {
    return {
      payment: existingOpenPayment,
      redirectUrl: existingOpenPayment.rawGatewayResponse.redirectUrl,
      duplicate: true,
    };
  }

  const amountPaise = getPayableAmountPaise(target);
  const currency = String(primaryOrder?.paymentBreakdown?.currency || "INR").toUpperCase();
  const attemptCount = (await Payment.countDocuments(paymentScopeQuery)) + 1;
  const merchantOrderId = buildGatewayMerchantOrderId(
    target.checkoutGroupId || target.publicOrderRef || crypto.randomUUID(),
    attemptCount,
  );

  const provider = getActivePaymentProvider();
  const redirectUrl = `${process.env.FRONTEND_URL}/payment-status?merchantOrderId=${merchantOrderId}`;

  const initResult = await provider.initiatePayment({
    merchantOrderId,
    amountPaise,
    redirectUrl,
  });

  const paymentData = {
    order: primaryOrder._id,
    orderIds: target.orders.map((order) => order._id),
    checkoutGroupId: target.checkoutGroupId || null,
    publicOrderId: target.publicOrderRef,
    customer: primaryOrder.customer,
    gatewayName: provider.providerName,
    gatewayOrderId: merchantOrderId,
    amount: amountPaise,
    currency,
    status: PAYMENT_STATUS.PENDING,
    attemptCount,
    idempotencyKey: idempotencyKey || undefined,
    correlationId,
    rawGatewayResponse: {
      redirectUrl: initResult.redirectUrl,
      merchantOrderId: merchantOrderId,
      amount: amountPaise,
      ...(initResult.gatewayResponse || {}),
    },
    statusHistory: [
      {
        fromStatus: PAYMENT_STATUS.CREATED,
        toStatus: PAYMENT_STATUS.PENDING,
        source: PAYMENT_EVENT_SOURCE.SYSTEM,
        reason: `${provider.providerName} checkout initiated`,
      },
    ],
  };

  const payment = await Payment.create(paymentData);

  logger.info("payment_order_created", {
    correlationId,
    publicOrderId: payment.publicOrderId,
    paymentId: payment._id.toString(),
    gatewayOrderId: payment.gatewayOrderId,
    amount: payment.amount,
    redirectUrl: initResult.redirectUrl,
    provider: provider.providerName,
  });

  return { payment, redirectUrl: initResult.redirectUrl, duplicate: false };
}

export async function verifyPaymentGatewayStatus({
  merchantOrderId,
  userId,
  correlationId = null,
}) {
  const payment = await Payment.findOne({ gatewayOrderId: merchantOrderId });
  if (!payment) {
    const err = new Error("Payment attempt not found");
    err.statusCode = 404;
    throw err;
  }

  // Security check: only the owner or admin can verify
  if (userId && String(payment.customer) !== String(userId)) {
      const err = new Error("Not authorized to verify this payment");
      err.statusCode = 403;
      throw err;
  }

  const provider = getActivePaymentProvider();
  const statusResp = await provider.getPaymentStatus({ merchantOrderId, payment });
  const nextStatus = provider.mapStatusToInternal(statusResp.state);

  if (payment.status === PAYMENT_STATUS.CAPTURED && nextStatus !== PAYMENT_STATUS.REFUNDED) {
    return { payment, status: PAYMENT_STATUS.CAPTURED };
  }
  if (payment.status === PAYMENT_STATUS.REFUNDED ||
      ((payment.status === PAYMENT_STATUS.FAILED || payment.status === PAYMENT_STATUS.CANCELLED) &&
        nextStatus === PAYMENT_STATUS.PENDING)) {
    return { payment, status: payment.status };
  }

  await transitionPaymentState(payment, {
    nextStatus,
    source: PAYMENT_EVENT_SOURCE.CLIENT_VERIFY,
    reason: `${provider.providerName} status check: ${statusResp.state}`,
    gatewayPaymentId: statusResp.transactionId,
    rawGatewayResponse: statusResp.gatewayResponse,
  });

  await handleOrderSideEffectsFromPaymentStatus(
    payment,
    nextStatus,
    statusResp.responseCode || statusResp.state,
  );

  payment.correlationId = correlationId || payment.correlationId;
  await payment.save();

  logger.info("payment_status_verified", {
    correlationId,
    merchantOrderId,
    status: nextStatus,
    provider: provider.providerName,
  });

  return {
    payment,
    status: nextStatus,
  };
}

export async function processGatewayWebhook({
  rawBody,
  authorization,
  correlationId = null,
}) {
  const provider = getActivePaymentProvider();

  const isValid = await provider.validateWebhook({ rawBody, authorization });
  if (!isValid) {
    const err = new Error("Invalid webhook signature");
    err.statusCode = 401;
    throw err;
  }

  const decoded = await provider.decodeWebhookPayload({ rawBody });

  if ((!decoded.merchantOrderId && !decoded.razorpayOrderId) || decoded.state === "ignored") {
    return { accepted: true, ignored: true, reason: "Unrelated gateway event" };
  }

  const payloadHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(decoded.raw))
    .digest("hex");
  const eventId = decoded.eventId || payloadHash;
  const eventType = decoded.state || "unknown";

  try {
    await PaymentWebhookEvent.create({
      eventId,
      gatewayName: provider.providerName,
      eventType,
      payloadHash,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return { duplicate: true, accepted: true };
    }
    throw error;
  }

  const merchantOrderId = decoded.merchantOrderId;
  const payment = await Payment.findOne(decoded.razorpayOrderId
    ? { "rawGatewayResponse.razorpayOrderId": decoded.razorpayOrderId }
    : { gatewayOrderId: merchantOrderId });
  if (!payment) {
    return { accepted: true, ignored: true, reason: "Payment attempt not found" };
  }
  if (decoded.razorpayOrderId && decoded.razorpayOrderId !== payment.rawGatewayResponse?.razorpayOrderId) {
    const err = new Error("Razorpay order mismatch in webhook");
    err.statusCode = 400;
    throw err;
  }

  const nextStatus = provider.mapStatusToInternal(decoded.state);
  if (payment.status === PAYMENT_STATUS.CAPTURED && nextStatus !== PAYMENT_STATUS.REFUNDED) {
    return { accepted: true, ignored: true, reason: "Payment already captured" };
  }
  await transitionPaymentState(payment, {
    nextStatus,
    source: PAYMENT_EVENT_SOURCE.WEBHOOK,
    reason: `${provider.providerName} webhook: ${decoded.state}`,
    gatewayPaymentId: decoded.transactionId,
    rawGatewayResponse: decoded.raw,
  });

  payment.correlationId = correlationId || payment.correlationId;
  await payment.save();

  await PaymentWebhookEvent.updateOne(
    { eventId },
    {
      $set: {
        payment: payment._id,
        publicOrderId: payment.publicOrderId,
      },
    },
  );

  await handleOrderSideEffectsFromPaymentStatus(
    payment,
    nextStatus,
    decoded.responseCode || decoded.state,
  );

  return {
    accepted: true,
    duplicate: false,
    paymentStatus: nextStatus,
    publicOrderId: payment.publicOrderId,
  };
}

export async function verifyClientPaymentCallback(data) {
  const merchantOrderId = data.gatewayOrderId || data.merchantOrderId;
  const payment = await Payment.findOne({ gatewayOrderId: merchantOrderId });
  if (!payment || String(payment.customer) !== String(data.userId)) {
    const err = new Error("Payment attempt not found");
    err.statusCode = 404;
    throw err;
  }
  const orderId = payment.rawGatewayResponse?.razorpayOrderId;
  const paymentId = data.gatewayPaymentId;
  const signature = data.gatewaySignature;
  if (!orderId || !paymentId || !signature || !process.env.RAZORPAY_KEY_SECRET) {
    const err = new Error("Missing Razorpay payment confirmation details");
    err.statusCode = 400;
    throw err;
  }
  if (data.razorpayOrderId && data.razorpayOrderId !== orderId) {
    const err = new Error("Razorpay order ID mismatch");
    err.statusCode = 400;
    throw err;
  }
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`).digest("hex");
  const actualBuffer = Buffer.from(String(signature), "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) {
    const err = new Error("Invalid Razorpay payment signature");
    err.statusCode = 401;
    throw err;
  }
  return verifyPaymentGatewayStatus({
    merchantOrderId,
    userId: data.userId,
    correlationId: data.correlationId,
  });
}
