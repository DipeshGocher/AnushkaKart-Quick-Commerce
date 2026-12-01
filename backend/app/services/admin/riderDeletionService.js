import mongoose from "mongoose";
import Order from "../../models/order.js";
import Wallet from "../../models/wallet.js";
import Payout from "../../models/payout.js";
import Transaction from "../../models/transaction.js";

/**
 * May this delivery partner be deleted for good?
 *
 * Deleting a rider removes his record from the database. Nothing that points to him can be repaired
 * afterwards: the delivered orders lose the rider's name, his unpaid payout and the cash he still holds
 * have no owner any more. So a rider can only be deleted while NOTHING depends on him:
 *   - he never took an order (or a return pickup),
 *   - his wallet is empty and he holds no cash,
 *   - no payout and no withdrawal is waiting for him.
 * Otherwise the admin should Deactivate him (he cannot log in, and all the history stays).
 *
 * Returns { canDelete, reasons: [plain sentences], details }.
 */
const money = (n) => `₹${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString("en-IN")}`;

export async function getRiderDeletionBlockers(riderId) {
  const oid = mongoose.Types.ObjectId.isValid(riderId) ? new mongoose.Types.ObjectId(riderId) : null;
  if (!oid) return { canDelete: true, reasons: [], details: {} };
  const asId = { $in: [oid, String(riderId)] };

  const [orderCount, wallet, pendingPayouts, pendingWithdrawals, cashRows] = await Promise.all([
    Order.countDocuments({ $or: [{ deliveryBoy: oid }, { returnDeliveryBoy: oid }] }),
    Wallet.findOne({ ownerType: "DELIVERY_PARTNER", ownerId: oid }).lean(),
    Payout.aggregate([
      { $match: { payoutType: "DELIVERY_PARTNER", beneficiaryId: oid, status: { $in: ["PENDING", "PROCESSING"] } } },
      { $group: { _id: null, amount: { $sum: "$amount" } } },
    ]),
    Transaction.aggregate([
      { $match: { user: asId, userModel: "Delivery", type: "Withdrawal", status: { $in: ["Pending", "Processing"] } } },
      { $group: { _id: null, amount: { $sum: { $abs: "$amount" } } } },
    ]),
    Transaction.aggregate([
      { $match: { user: asId, userModel: "Delivery", type: { $in: ["Cash Collection", "Cash Settlement"] }, status: { $ne: "Failed" } } },
      { $group: { _id: "$type", amount: { $sum: { $abs: "$amount" } } } },
    ]),
  ]);

  const walletMoney = Number(wallet?.availableBalance || 0) + Number(wallet?.pendingBalance || 0);
  const cashInWallet = Number(wallet?.cashInHand || 0);
  const owedByRider = Number(wallet?.recoverableDue || 0);
  const payoutWaiting = Number(pendingPayouts[0]?.amount || 0);
  const withdrawalWaiting = Number(pendingWithdrawals[0]?.amount || 0);
  const collected = Number(cashRows.find((r) => r._id === "Cash Collection")?.amount || 0);
  const handedOver = Number(cashRows.find((r) => r._id === "Cash Settlement")?.amount || 0);
  const cashWithRider = Math.max(cashInWallet, collected - handedOver, 0);

  const reasons = [];
  if (orderCount > 0) {
    reasons.push(
      `He has ${orderCount} order${orderCount === 1 ? "" : "s"} in his history. Deleting him would remove his name from them.`,
    );
  }
  if (walletMoney > 0.009) reasons.push(`He still has ${money(walletMoney)} in his wallet.`);
  if (payoutWaiting > 0.009) reasons.push(`A payout of ${money(payoutWaiting)} is waiting for him.`);
  if (withdrawalWaiting > 0.009) reasons.push(`A withdrawal of ${money(withdrawalWaiting)} is waiting for him.`);
  if (cashWithRider > 0.009) reasons.push(`He holds ${money(cashWithRider)} of customer cash that is not handed over yet.`);
  if (owedByRider > 0.009) reasons.push(`He owes the company ${money(owedByRider)}.`);

  return {
    canDelete: reasons.length === 0,
    reasons,
    details: { orderCount, walletMoney, payoutWaiting, withdrawalWaiting, cashWithRider, owedByRider },
  };
}

export function deletionRefusal(blockers) {
  return `This rider cannot be deleted. ${blockers.reasons.join(" ")} Use "Deactivate" instead: he can no longer log in and all his records stay.`;
}
