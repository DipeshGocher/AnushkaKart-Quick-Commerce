import {
  NOTIFICATION_EVENTS,
  NOTIFICATION_ROLES,
  ROLE_TO_RECIPIENT_MODEL,
} from "./notification.constants.js";

function normalizeId(value) {
  if (!value) return null;
  if (typeof value === "object" && value._id) {
    return String(value._id);
  }
  return String(value);
}

function normalizeIdList(value) {
  if (Array.isArray(value)) {
    return value.map(normalizeId).filter(Boolean);
  }
  const single = normalizeId(value);
  return single ? [single] : [];
}

function truncateText(text, maxLen = 140) {
  const value = String(text || "").trim();
  if (!value) return "";
  if (value.length <= maxLen) return value;
  return `${value.slice(0, Math.max(0, maxLen - 3))}...`;
}

// "Order #ORD-123: ..." so a person with several orders knows which one the message is about
function withOrder(payload, text) {
  const id = String(payload?.orderId || "").trim();
  return id && !text.includes(id) ? `Order #${id}: ${text}` : text;
}

// which app a seller / rider money message is for, from the account type of the withdrawal
const partnerRole = (payload) => (payload.userModel === "Delivery" ? NOTIFICATION_ROLES.DELIVERY : NOTIFICATION_ROLES.SELLER);

function getFrontendBaseUrl() {
  const explicit =
    process.env.FRONTEND_URL ||
    process.env.WEB_APP_URL ||
    "http://localhost:5173";
  return String(explicit).trim().replace(/\/+$/, "");
}

function buildOrderLink(orderId) {
  const id = String(orderId || "").trim();
  const baseUrl = getFrontendBaseUrl();
  if (!id) return `${baseUrl}/orders`;
  return `${baseUrl}/orders/${encodeURIComponent(id)}`;
}

function buildCustomerSupportLink(ticketId) {
  const baseUrl = getFrontendBaseUrl();
  const id = String(ticketId || "").trim();
  return id ? `${baseUrl}/chat?ticketId=${encodeURIComponent(id)}` : `${baseUrl}/chat`;
}

function buildAdminSupportLink(ticketId) {
  const baseUrl = getFrontendBaseUrl();
  const id = String(ticketId || "").trim();
  return id
    ? `${baseUrl}/admin/support-tickets?ticketId=${encodeURIComponent(id)}`
    : `${baseUrl}/admin/support-tickets`;
}

function buildSellerInventoryLink(productId) {
  const baseUrl = getFrontendBaseUrl();
  const id = String(productId || "").trim();
  return id
    ? `${baseUrl}/seller/inventory?productId=${encodeURIComponent(id)}`
    : `${baseUrl}/seller/inventory`;
}

function eventDefinition(eventType, payload = {}) {
  switch (eventType) {
    case NOTIFICATION_EVENTS.NEW_PRODUCT:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.customerIds),
        title: () => "New product added 🛍️",
        body: (payload) => `${truncateText(payload.productName, 80)} is added in ${payload.appName || "Anushka Connect"}. Please visit.`,
      };
    case NOTIFICATION_EVENTS.ORDER_PLACED:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
        title: () => "Order Placed Successfully",
        body: (payload) => withOrder(payload, "Your order has been placed and received by the store."),
      };
    case NOTIFICATION_EVENTS.PAYMENT_SUCCESS:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
        title: () => "Payment Successful",
        body: (payload) => withOrder(payload, "Payment received for your order."),
      };
    case NOTIFICATION_EVENTS.ORDER_CONFIRMED:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
        title: () => "Order Accepted",
        body: (payload) => withOrder(payload, "The store has accepted your order and is preparing the items."),
      };
    case NOTIFICATION_EVENTS.ORDER_PACKED:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
        title: () => "Order Packed",
        body: (payload) => withOrder(payload, "Your order is packed and ready."),
      };
    case NOTIFICATION_EVENTS.OUT_FOR_DELIVERY:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
        title: () => "Out For Delivery",
        body: (payload) => withOrder(payload, "Your order is on the way."),
      };
    case NOTIFICATION_EVENTS.ORDER_DELIVERED:
      return {
        multi: true,
        definitions: [
          {
            role: NOTIFICATION_ROLES.CUSTOMER,
            recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
            title: () => "Order Delivered",
            body: (payload) => withOrder(payload, "Your order has been delivered."),
          },
          {
            role: NOTIFICATION_ROLES.SELLER,
            recipientIds: (payload) => normalizeIdList(payload.sellerId),
            title: () => "Order Delivered ✅",
            body: (payload) =>
              payload.orderId
                ? `Order #${payload.orderId} has been delivered to the customer.`
                : "Your order has been delivered to the customer.",
          },
          {
            role: NOTIFICATION_ROLES.DELIVERY,
            recipientIds: (payload) => normalizeIdList(payload.deliveryId),
            title: () => "Delivery Completed! 🏁",
            body: (payload) =>
              payload.orderId
                ? `You have successfully delivered order #${payload.orderId}.`
                : "Delivery completed successfully.",
          },
        ],
      };
    case NOTIFICATION_EVENTS.ORDER_CANCELLED:
      return {
        multi: true,
        definitions: [
          {
            role: NOTIFICATION_ROLES.CUSTOMER,
            recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
            title: () => "Order Cancelled",
            body: (payload) => withOrder(payload, payload.customerMessage || "Your order has been cancelled."),
          },
          {
            role: NOTIFICATION_ROLES.SELLER,
            recipientIds: (payload) => normalizeIdList(payload.sellerId || payload.sellerIds),
            title: () => "Order Cancelled",
            body: (payload) =>
              payload.sellerMessage ||
              (payload.orderId
                ? `Order #${payload.orderId} has been cancelled.`
                : "An order has been cancelled."),
          },
          {
            // only when a rider was already on this order
            role: NOTIFICATION_ROLES.DELIVERY,
            recipientIds: (payload) => normalizeIdList(payload.deliveryId),
            title: () => "Order Cancelled",
            body: (payload) => withOrder(payload, "This order was cancelled. Please do not continue with it."),
          },
        ],
      };
    case NOTIFICATION_EVENTS.REFUND_INITIATED:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
        title: () => "Refund Initiated",
        body: (payload) => withOrder(payload, "Refund has been initiated for your order."),
      };
    case NOTIFICATION_EVENTS.REFUND_COMPLETED:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
        title: () => "Refund Completed",
        body: (payload) => withOrder(payload, "Refund has been completed."),
      };
    case NOTIFICATION_EVENTS.NEW_ORDER:
      return {
        role: NOTIFICATION_ROLES.SELLER,
        recipientIds: (payload) =>
          normalizeIdList(payload.sellerId || payload.sellerIds),
        title: () => "New Order",
        body: (payload) =>
          payload.orderId
            ? `New order #${payload.orderId} received.`
            : "You have received a new order.",
      };
    case NOTIFICATION_EVENTS.DELIVERY_ASSIGNED:
      return {
        role: NOTIFICATION_ROLES.DELIVERY,
        recipientIds: (payload) => normalizeIdList(payload.deliveryId),
        title: () => "Delivery Assigned",
        body: (payload) =>
          payload.orderId
            ? `You have been assigned order #${payload.orderId}.`
            : "A new delivery has been assigned to you.",
      };
    case NOTIFICATION_EVENTS.NEW_DELIVERY_BROADCAST:
      return {
        role: NOTIFICATION_ROLES.DELIVERY,
        type: "order", // the rider app reads offers from the list by this type, and removes them by it
        recipientIds: (payload) => normalizeIdList(payload.deliveryIds),
        title: () => "New Delivery Request 🛍️",
        body: (payload) =>
          payload.orderId
            ? `New order #${payload.orderId} is available nearby.`
            : "A new delivery request is available nearby.",
      };
    case NOTIFICATION_EVENTS.ORDER_READY:
      return {
        role: NOTIFICATION_ROLES.DELIVERY,
        recipientIds: (payload) => normalizeIdList(payload.deliveryId),
        title: () => "Order Ready",
        body: (payload) =>
          payload.orderId
            ? `Order #${payload.orderId} is ready for pickup.`
            : "An order is ready for pickup.",
      };
    case NOTIFICATION_EVENTS.RIDER_AT_STORE:
      return {
        role: NOTIFICATION_ROLES.SELLER,
        recipientIds: (payload) => normalizeIdList(payload.sellerId),
        title: () => "Delivery Partner at Your Shop 🛵",
        body: (payload) => withOrder(payload, "The delivery partner has arrived to pick up this order."),
      };
    case NOTIFICATION_EVENTS.RIDER_ARRIVED_DOORSTEP:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
        title: () => "Delivery Partner at Your Doorstep 🛵",
        // the code itself is not put on the lock screen
        body: (payload) => withOrder(payload, "Your delivery partner has arrived at your doorstep. Open the app to see your delivery OTP."),
      };
    case NOTIFICATION_EVENTS.CASH_HANDOVER_APPROVED:
      return {
        role: NOTIFICATION_ROLES.DELIVERY,
        recipientIds: (payload) => normalizeIdList(payload.deliveryId),
        title: () => "Cash Settled at Hub",
        body: (payload) => `Admin has collected and verified ₹${Number(payload.data?.amount || 0).toLocaleString("en-IN")} cash from you. Your balance is updated.`,
      };
    case NOTIFICATION_EVENTS.CASH_HANDOVER_REJECTED:
      return {
        role: NOTIFICATION_ROLES.DELIVERY,
        recipientIds: (payload) => normalizeIdList(payload.deliveryId),
        title: () => "Cash handover not accepted",
        body: (payload) => `Your cash handover ${payload.data?.reference || ""} was not accepted: ${truncateText(payload.data?.reason, 100)}. Please submit it again.`,
      };
    case NOTIFICATION_EVENTS.PARTNER_WITHDRAWAL_PAID:
      return {
        role: partnerRole(payload),
        recipientIds: (p) => normalizeIdList(p.partnerId),
        title: () => "Withdrawal Paid",
        body: (p) => `Your withdrawal of ₹${Number(p.data?.amount || 0).toLocaleString("en-IN")} has been paid.`,
      };
    case NOTIFICATION_EVENTS.PARTNER_WITHDRAWAL_REJECTED:
      return {
        role: partnerRole(payload),
        recipientIds: (p) => normalizeIdList(p.partnerId),
        title: () => "Withdrawal Not Paid",
        body: (p) =>
          `Your withdrawal of ₹${Number(p.data?.amount || 0).toLocaleString("en-IN")} was not paid; the money is back in your wallet.${
            p.data?.reason ? " Reason: " + truncateText(p.data.reason, 100) : ""
          }`,
      };
    // ── Return Workflow Events ──────────────────────────────────────────────
    case NOTIFICATION_EVENTS.RETURN_REQUESTED:
      return {
        role: NOTIFICATION_ROLES.SELLER,
        recipientIds: (payload) => normalizeIdList(payload.sellerId),
        title: () => "Return Request Received",
        body: (payload) =>
          payload.orderId
            ? `Customer has requested a return for order #${payload.orderId}.`
            : "A new return request has been received.",
      };
    case NOTIFICATION_EVENTS.RETURN_APPROVED:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) =>
          normalizeIdList(payload.customerId || payload.userId),
        title: () => "Return Approved ✅",
        body: (payload) =>
          payload.orderId
            ? `Your return request for order #${payload.orderId} has been approved. A delivery partner will collect the product.`
            : "Your return request has been approved.",
      };
    case NOTIFICATION_EVENTS.RETURN_REJECTED:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) =>
          normalizeIdList(payload.customerId || payload.userId),
        title: () => "Return Request Rejected",
        body: (payload) =>
          `Your return request for order #${payload.orderId || ""} was rejected.${
            payload.data?.reason ? " Reason: " + payload.data.reason : ""
          }`,
      };
    case NOTIFICATION_EVENTS.NEW_RETURN_BROADCAST:
      return {
        role: NOTIFICATION_ROLES.DELIVERY,
        type: "order",
        recipientIds: (payload) => normalizeIdList(payload.deliveryIds),
        title: () => "New Return Pickup Task 📦",
        body: (payload) =>
          payload.orderId
            ? `Return pickup for order #${payload.orderId} is available nearby.`
            : "A new return pickup task is available nearby.",
      };
    case NOTIFICATION_EVENTS.RETURN_PICKUP_ASSIGNED:
      return {
        role: NOTIFICATION_ROLES.DELIVERY,
        recipientIds: (payload) => normalizeIdList(payload.deliveryId),
        title: () => "Return Pickup Assigned",
        body: (payload) =>
          `Return pickup for order #${payload.orderId || ""}.${
            payload.data?.commission
              ? " Commission: ₹" + payload.data.commission + "."
              : ""
          } Check app for details.`,
      };
    case NOTIFICATION_EVENTS.RETURN_PICKUP_OTP:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) =>
          normalizeIdList(payload.customerId || payload.userId),
        title: () => "Your Return Pickup OTP 🔐",
        body: (payload) =>
          payload.data?.otp
            ? `Your return pickup OTP is ${payload.data.otp}. Share this with the delivery partner. Valid for 10 mins.`
            : withOrder(payload, "Your return pickup OTP has been sent."),
      };
    case NOTIFICATION_EVENTS.RETURN_DROP_OTP:
      return {
        role: NOTIFICATION_ROLES.SELLER,
        recipientIds: (payload) => normalizeIdList(payload.sellerId),
        title: () => "Return Drop OTP 🔐",
        body: (payload) =>
          payload.data?.otp
            ? `Return drop OTP for order #${payload.orderId}: ${payload.data.otp}. Share with delivery partner.`
            : withOrder(payload, "A return drop OTP has been generated."),
      };
    case NOTIFICATION_EVENTS.RETURN_COMPLETED:
      return {
        role: NOTIFICATION_ROLES.SELLER,
        recipientIds: (payload) => normalizeIdList(payload.sellerId),
        title: () => "Product Returned to Store",
        body: (payload) =>
          `Product for order #${payload.orderId || ""} has been returned. Please complete the quality check within 48 hours, otherwise the customer is refunded automatically.`,
      };
    case NOTIFICATION_EVENTS.RETURN_QC_PASSED:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) =>
          normalizeIdList(payload.customerId || payload.userId),
        title: () => "QC Passed — Refund Initiated 💸",
        body: (payload) =>
          `Quality check passed for order #${payload.orderId || ""}. Refund of ₹${
            payload.data?.refundAmount || 0
          } credited to your wallet.`,
      };
    case NOTIFICATION_EVENTS.RETURN_QC_FAILED:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) =>
          normalizeIdList(payload.customerId || payload.userId),
        title: () => "Quality check failed",
        body: (payload) =>
          `Quality check failed for order #${payload.orderId || ""}.${
            payload.data?.note ? " Reason: " + truncateText(payload.data.note, 120) + "." : ""
          } If you disagree, you can raise a dispute within ${
            payload.data?.disputeWindowHours || 48
          } hours from the order page.`,
      };
    case NOTIFICATION_EVENTS.RETURN_QC_REMINDER:
      return {
        role: NOTIFICATION_ROLES.SELLER,
        recipientIds: (payload) => normalizeIdList(payload.sellerId),
        title: () => "Quality check pending ⏰",
        body: (payload) =>
          `Please complete the quality check for returned order #${payload.orderId || ""}. ${
            payload.data?.hoursToDue
              ? `Due in ${payload.data.hoursToDue}h.`
              : "It is due now."
          } If it is not done in time, the customer is refunded automatically.`,
      };
    case NOTIFICATION_EVENTS.RETURN_QC_ESCALATED:
      return {
        multi: true,
        definitions: [
          {
            role: NOTIFICATION_ROLES.ADMIN,
            recipientIds: (payload) => normalizeIdList(payload.adminIds),
            title: () => "Return QC overdue",
            body: (payload) =>
              `Seller has not completed QC for order #${payload.orderId || ""}. It will be auto-approved (customer refunded) in ${
                payload.data?.hoursToAutoPass ?? 24
              }h unless someone acts.`,
          },
          {
            role: NOTIFICATION_ROLES.SELLER,
            recipientIds: (payload) => normalizeIdList(payload.sellerId),
            title: () => "QC overdue — action needed",
            body: (payload) =>
              `QC for order #${payload.orderId || ""} is overdue. It will be auto-approved in ${
                payload.data?.hoursToAutoPass ?? 24
              }h and the customer refunded.`,
          },
        ],
      };
    case NOTIFICATION_EVENTS.RETURN_QC_AUTO_PASSED:
      return {
        multi: true,
        definitions: [
          {
            role: NOTIFICATION_ROLES.CUSTOMER,
            recipientIds: (payload) => normalizeIdList(payload.customerId || payload.userId),
            title: () => "Return approved 💸",
            body: (payload) =>
              `Your return for order #${payload.orderId || ""} was approved and your refund is on its way.`,
          },
          {
            role: NOTIFICATION_ROLES.SELLER,
            recipientIds: (payload) => normalizeIdList(payload.sellerId),
            title: () => "Return auto-approved",
            body: (payload) =>
              `QC for order #${payload.orderId || ""} was not completed in time, so the return was auto-approved and the customer refunded.`,
          },
        ],
      };
    case NOTIFICATION_EVENTS.RETURN_DISPUTE_RAISED:
      return {
        multi: true,
        definitions: [
          {
            role: NOTIFICATION_ROLES.ADMIN,
            recipientIds: (payload) => normalizeIdList(payload.adminIds),
            title: () => "Return dispute raised",
            body: (payload) =>
              `Customer disputed the failed QC on order #${payload.orderId || ""}: ${truncateText(
                payload.data?.reason,
                100,
              )}`,
          },
          {
            role: NOTIFICATION_ROLES.SELLER,
            recipientIds: (payload) => normalizeIdList(payload.sellerId),
            title: () => "Customer disputed your QC",
            body: (payload) =>
              `The customer disputed the failed QC on order #${payload.orderId || ""}. Admin will review. Your payout stays on hold until then.`,
          },
        ],
      };
    case NOTIFICATION_EVENTS.RETURN_DISPUTE_RESOLVED:
      return {
        multi: true,
        definitions: [
          {
            role: NOTIFICATION_ROLES.CUSTOMER,
            recipientIds: (payload) => normalizeIdList(payload.customerId || payload.userId),
            title: () => "Dispute reviewed",
            body: (payload) =>
              payload.data?.decision === "customer"
                ? `Your dispute for order #${payload.orderId || ""} was accepted. Your refund is being processed.`
                : `Your dispute for order #${payload.orderId || ""} was reviewed and the quality check result stands.${
                    payload.data?.note ? " Note: " + truncateText(payload.data.note, 120) : ""
                  }`,
          },
          {
            role: NOTIFICATION_ROLES.SELLER,
            recipientIds: (payload) => normalizeIdList(payload.sellerId),
            title: () => "Dispute decided",
            body: (payload) =>
              payload.data?.decision === "customer"
                ? `Admin ruled for the customer on order #${payload.orderId || ""}. The return was approved and refunded.`
                : `Admin ruled in your favour on order #${payload.orderId || ""}. Your payout is released.`,
          },
        ],
      };
    case NOTIFICATION_EVENTS.RETURN_PICKUP_DELAYED:
      return {
        multi: true,
        definitions: [
          {
            role: NOTIFICATION_ROLES.CUSTOMER,
            recipientIds: (payload) => normalizeIdList(payload.customerId || payload.userId),
            title: () => "Return pickup is delayed",
            body: (payload) =>
              `Your return for order #${payload.orderId || ""} is still approved. We could not start the pickup yet and are working on it. You do not need to do anything.`,
          },
          {
            role: NOTIFICATION_ROLES.SELLER,
            recipientIds: (payload) => normalizeIdList(payload.sellerId),
            title: () => "Return pickup needs attention",
            body: (payload) =>
              `The pickup for the return of order #${payload.orderId || ""} has not started. ${truncateText(payload.data?.reason, 140)}`,
          },
          {
            role: NOTIFICATION_ROLES.ADMIN,
            recipientIds: (payload) => normalizeIdList(payload.adminIds),
            title: () => "Return pickup not started",
            body: (payload) =>
              `Order #${payload.orderId || ""}: ${truncateText(payload.data?.reason, 160)}`,
          },
        ],
      };
    case NOTIFICATION_EVENTS.WEIGHT_DISCREPANCY_APPLIED:
      return {
        role: NOTIFICATION_ROLES.SELLER,
        recipientIds: (payload) => normalizeIdList(payload.sellerId),
        title: () => "Courier weight charge",
        body: (payload) =>
          `The courier charged ₹${payload.data?.amount ?? ""} extra for the parcel weight of order #${payload.orderId || ""}; it was taken from your payout. ${payload.data?.reason ? "Reason: " + truncateText(payload.data.reason, 100) : ""}`.trim(),
      };
    case NOTIFICATION_EVENTS.RETURN_REQUEST_REMINDER:
      return {
        role: NOTIFICATION_ROLES.SELLER,
        recipientIds: (payload) => normalizeIdList(payload.sellerId),
        title: () => "Return request waiting for you",
        body: (payload) =>
          `A customer asked to return order #${payload.orderId || ""}. Please approve or reject it. Until you do, the return cannot move and your payout stays on hold.`,
      };
    case NOTIFICATION_EVENTS.RETURN_REQUEST_ESCALATED:
      return {
        role: NOTIFICATION_ROLES.ADMIN,
        recipientIds: (payload) => normalizeIdList(payload.adminIds),
        title: () => "Seller has not answered a return request",
        body: (payload) =>
          `The seller has not answered the return request for order #${payload.orderId || ""} for ${payload.data?.hours ?? ""} hours. Please approve or reject it.`,
      };
    case NOTIFICATION_EVENTS.WALLET_WITHDRAWAL_REQUESTED:
      return {
        role: NOTIFICATION_ROLES.ADMIN,
        recipientIds: (payload) => normalizeIdList(payload.adminIds),
        title: () => "Customer refund payout requested",
        body: (payload) =>
          `A customer asked to withdraw ₹${payload.data?.amount ?? ""} of refund money to their ${payload.data?.method === "upi" ? "UPI" : "bank account"}.`,
      };
    case NOTIFICATION_EVENTS.WALLET_WITHDRAWAL_PAID:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
        title: () => "Money sent to you",
        body: (payload) =>
          `₹${payload.data?.amount ?? ""} has been sent to your ${payload.data?.method === "upi" ? "UPI ID" : "bank account"}. Reference: ${payload.data?.reference || "-"}`,
      };
    case NOTIFICATION_EVENTS.WALLET_WITHDRAWAL_REJECTED:
      return {
        role: NOTIFICATION_ROLES.CUSTOMER,
        recipientIds: (payload) => normalizeIdList(payload.userId || payload.customerId),
        title: () => "Withdrawal could not be paid",
        body: (payload) =>
          `₹${payload.data?.amount ?? ""} is back in your wallet. Reason: ${truncateText(payload.data?.reason, 100)}`,
      };
    case NOTIFICATION_EVENTS.RETURN_REFUND_FAILED:
      return {
        role: NOTIFICATION_ROLES.ADMIN,
        recipientIds: (payload) => normalizeIdList(payload.adminIds),
        title: () => "Return refund failing",
        body: (payload) =>
          `The refund for returned order #${payload.orderId || ""} keeps failing after repeated retries. Manual action needed.`,
      };
    case NOTIFICATION_EVENTS.SUPPORT_TICKET_MESSAGE:
      return {
        multi: true,
        definitions: [
          {
            role: NOTIFICATION_ROLES.ADMIN,
            recipientIds: (payload) => {
              const fromRole = String(payload.fromRole || "").toLowerCase();
              if (fromRole === "admin") return [];
              return normalizeIdList(payload.adminIds);
            },
            title: (payload) => {
              const name = String(payload.userName || "Customer").trim() || "Customer";
              return `Support message from ${name}`;
            },
            body: (payload) => truncateText(payload.messageText || "New message"),
          },
          {
            role: NOTIFICATION_ROLES.CUSTOMER,
            recipientIds: (payload) => {
              const fromRole = String(payload.fromRole || "").toLowerCase();
              if (fromRole !== "admin") return [];
              return normalizeIdList(payload.userId || payload.customerId);
            },
            title: () => "Support reply",
            body: (payload) => truncateText(payload.messageText || "New message"),
          },
        ],
      };
    case NOTIFICATION_EVENTS.LOW_STOCK_ALERT:
      return {
        role: NOTIFICATION_ROLES.SELLER,
        recipientIds: (payload) => normalizeIdList(payload.sellerId),
        title: (payload) => {
          const productName = String(payload.productName || "Product").trim() || "Product";
          return `${productName} is running low`;
        },
        body: (payload) => {
          const variantName = String(payload.variantName || "").trim();
          const currentStock = Number(payload.currentStock || 0);
          const itemLabel = variantName ? `${variantName}` : "this item";
          return `Only ${currentStock} left for ${itemLabel}. Restock soon.`;
        },
      };
    default:
      return null;
  }
}

function eventData(eventType, payload = {}, role) {
  if (eventType === NOTIFICATION_EVENTS.LOW_STOCK_ALERT) {
    const productId = String(payload.productId || "").trim() || undefined;
    return {
      eventType,
      productId,
      currentStock: Number(payload.currentStock || 0),
      threshold: Number(payload.threshold || 0),
      variantSku: String(payload.variantSku || "").trim() || undefined,
      variantName: String(payload.variantName || "").trim() || undefined,
      imageUrl: String(payload.imageUrl || "").trim() || undefined,
      link: buildSellerInventoryLink(productId),
      ...(payload.data || {}),
    };
  }

  if (eventType === NOTIFICATION_EVENTS.SUPPORT_TICKET_MESSAGE) {
    const ticketId = String(payload.ticketId || "").trim() || undefined;
    const link =
      role === NOTIFICATION_ROLES.ADMIN
        ? buildAdminSupportLink(ticketId)
        : buildCustomerSupportLink(ticketId);

    return {
      eventType,
      ticketId,
      link,
      ...(payload.data || {}),
    };
  }

  const orderId = String(payload.orderId || "").trim() || undefined;
  const checkoutGroupId = String(payload.checkoutGroupId || "").trim() || undefined;
  return {
    eventType,
    orderId,
    checkoutGroupId,
    link: buildOrderLink(orderId),
    ...(payload.data || {}),
  };
}

export function buildNotification(eventType, payload = {}) {
  const result = eventDefinition(eventType, payload);
  if (!result) return [];

  const definitions = result.multi ? result.definitions : [result];
  const notifications = [];

  for (const def of definitions) {
    const recipientIds = def.recipientIds(payload);
    if (!recipientIds.length) continue;

    const role = def.role;
    const title = def.title(payload);
    const body = def.body(payload);
    const data = eventData(eventType, payload, role);

    recipientIds.forEach((recipientId) => {
      notifications.push({
        userId: recipientId,
        role,
        recipient: recipientId,
        recipientModel: ROLE_TO_RECIPIENT_MODEL[role],
        type: def.type || eventType,
        title,
        body,
        message: body,
        data,
        channel: "push",
        provider: "fcm",
      });
    });
  }

  return notifications;
}

export default {
  buildNotification,
};
