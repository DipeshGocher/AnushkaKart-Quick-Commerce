import crypto from "node:crypto";
import Order from "../../models/order.js";
import UtrClaim from "../../models/utrClaim.js";

export const UTR_USED_MESSAGE =
  "This UTR is already used. Each payment reference (UTR) can be used only once. Please check the number you entered. If you have really paid, please contact support.";
export const UTR_SAME_ORDER_MESSAGE =
  "You have already submitted this UTR for this order and it was not accepted. Please enter the correct UTR number.";

/** Who owns a UTR: the whole checkout (several seller orders pay together) or the single order. */
export function claimKeyForOrder(order) {
  return order?.checkoutGroupId ? `G:${order.checkoutGroupId}` : `O:${order?._id}`;
}

/** Another order (outside this checkout) already carries this UTR, in ANY status (covers orders from before claims). */
async function usedByAnotherOrder(utr, order) {
  const query = { utrNumber: utr };
  if (order?._id) query._id = { $ne: order._id };
  if (order?.checkoutGroupId) query.checkoutGroupId = { $ne: order.checkoutGroupId };
  return Boolean(await Order.exists(query));
}

/** The same order sends the same UTR again: fine only while that very UTR is still waiting (a double tap). */
function sameOrderMayRepeat(order, utr) {
  return order?.utrNumber === utr && order?.paymentStatus === "AWAITING_VERIFICATION";
}

/**
 * Claim a UTR for an existing order (the customer submits it, or the admin types it when approving).
 * @returns {Promise<{ok: true, created: boolean} | {ok: false, reason: "other"|"same", message: string}>}
 */
export async function claimUtrForOrder({ utr, order, customerId = null, source = "customer" }) {
  const key = claimKeyForOrder(order);
  const refuse = (reason) => ({ ok: false, reason, message: reason === "same" ? UTR_SAME_ORDER_MESSAGE : UTR_USED_MESSAGE });

  const decideForExisting = (claim) => {
    if (claim.claimKey !== key) return refuse("other");
    return sameOrderMayRepeat(order, utr) ? { ok: true, created: false } : refuse("same");
  };

  const existing = await UtrClaim.findOne({ utr }).lean();
  if (existing) return decideForExisting(existing);

  if (await usedByAnotherOrder(utr, order)) return refuse("other");
  // an older order of the same customer that carries this UTR but never got a claim
  if (order?.utrNumber === utr && !sameOrderMayRepeat(order, utr)) return refuse("same");

  try {
    await UtrClaim.create({ utr, claimKey: key, orderId: order?.orderId || null, customer: customerId, source });
    return { ok: true, created: true };
  } catch (error) {
    if (error?.code !== 11000) throw error;
    // someone claimed it in the same instant
    const winner = await UtrClaim.findOne({ utr }).lean();
    return winner ? decideForExisting(winner) : refuse("other");
  }
}

/** Give a claim back (only used when the order write that follows it failed, so no payment was recorded). */
export async function releaseUtrClaim(utr, key) {
  if (!utr || !key) return;
  await UtrClaim.deleteOne({ utr, claimKey: key }).catch(() => {});
}

/** Quick read-only check, used before an order is even placed. */
export async function isUtrUsed(utr) {
  if (await UtrClaim.exists({ utr })) return true;
  return Boolean(await Order.exists({ utrNumber: utr }));
}

/**
 * Hold a UTR while an order is being placed together with it. The returned token is bound to the real order
 * (bindPlacementClaim) inside the placement transaction, or given back (releaseUtrClaim) when placement fails.
 * @returns {Promise<{ok: true, key: string} | {ok: false, message: string}>}
 */
export async function reserveUtrForPlacement({ utr, customerId }) {
  if (await isUtrUsed(utr)) return { ok: false, message: UTR_USED_MESSAGE };
  const key = `P:${crypto.randomUUID()}`;
  try {
    await UtrClaim.create({ utr, claimKey: key, customer: customerId, source: "placement" });
    return { ok: true, key };
  } catch (error) {
    if (error?.code === 11000) return { ok: false, message: UTR_USED_MESSAGE };
    throw error;
  }
}

/** Attach the held UTR to the order that was just created (call inside the placement transaction). */
export async function bindPlacementClaim({ utr, placeholderKey, checkoutGroupId, orderId, session }) {
  await UtrClaim.updateOne(
    { utr, claimKey: placeholderKey },
    { $set: { claimKey: `G:${checkoutGroupId}`, orderId: orderId || null } },
    session ? { session } : undefined,
  );
}
