import Product from "../../models/product.js";
import Setting from "../../models/setting.js";
import PushToken from "../../modules/notifications/token.model.js";
import { emitNotificationEvent } from "../../modules/notifications/notification.emitter.js";
import { NOTIFICATION_EVENTS } from "../../modules/notifications/notification.constants.js";
import logger from "../logger.js";

/**
 * "<product> is added in <app>" to every customer whose phone is registered, once per product:
 * when it first goes on sale. A product saved as a draft is announced when it is made active.
 */
export const isOnSale = (product) =>
  product?.status === "active" &&
  (product.approvalStatus || "approved") === "approved" &&
  !product.hiddenByAdmin &&
  !product.isDeleted;

async function send(product) {
  const customerIds = await PushToken.distinct("userId", { role: "customer", isActive: true });
  if (!customerIds.length) return;
  const settings = await Setting.findOne().select("appName").lean();
  const productId = String(product._id);
  emitNotificationEvent(NOTIFICATION_EVENTS.NEW_PRODUCT, {
    customerIds: customerIds.map(String),
    productId,
    productName: product.name,
    appName: settings?.appName,
    data: { productId, link: `/product/${productId}` },
  });
}

/** For a product that was just created. Never fails the save. */
export async function announceCreatedProduct(product) {
  try {
    if (isOnSale(product)) await send(product);
  } catch (error) {
    logger.error("New product notification failed", { productId: String(product?._id), message: error.message });
  }
}

/** For a product that was just changed: speaks only if it was waiting to be announced and is now on sale. */
export async function announceIfNowOnSale(product) {
  try {
    if (!product?.announcePending || !isOnSale(product)) return;
    // the one save that clears the mark sends the message
    const claimed = await Product.updateOne({ _id: product._id, announcePending: true }, { $set: { announcePending: false } });
    if (claimed.modifiedCount === 1) await send(product);
  } catch (error) {
    logger.error("New product notification failed", { productId: String(product?._id), message: error.message });
  }
}
