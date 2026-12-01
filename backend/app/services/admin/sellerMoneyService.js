import mongoose from "mongoose";
import Wallet from "../../models/wallet.js";
import Transaction from "../../models/transaction.js";
import Order from "../../models/order.js";
import { roundCurrency } from "../../utils/money.js";

const toId = (id) => (mongoose.Types.ObjectId.isValid(String(id)) ? new mongoose.Types.ObjectId(String(id)) : null);

/**
 * What the platform owes each seller, for the admin (Active Sellers page and the Money Requests check).
 *
 *   withdrawable   in the seller's balance, he can ask for it now
 *   onHold         delivered, still inside the return window (he cannot withdraw it yet)
 *   owedNow        withdrawable + onHold: everything the platform still has to pay him
 *   withdrawn      requests already paid to his bank / UPI
 *   requested      requests waiting for the admin (already taken out of his balance)
 *   releasedTotal  all the money of delivered orders whose return window has closed: the most he could ever
 *                  have withdrawn so far
 *   earnedTotal    his share of all delivered orders (released + still on hold)
 *   exceedsReleased  true when withdrawn + requested is more than was ever released to him: a request to look at
 *
 * @param {Array} sellerIds
 */
export async function getSellerMoneyMap(sellerIds) {
  const oids = (sellerIds || []).map(toId).filter(Boolean);
  const map = new Map(
    oids.map((id) => [String(id), {
      withdrawable: 0, onHold: 0, owedNow: 0, withdrawn: 0, requested: 0, releasedTotal: 0, earnedTotal: 0, exceedsReleased: false,
    }]),
  );
  if (!oids.length) return map;

  const [wallets, withdrawals, orderRows] = await Promise.all([
    Wallet.find({ ownerType: "SELLER", ownerId: { $in: oids } }).select("ownerId availableBalance pendingBalance").lean(),
    Transaction.aggregate([
      { $match: { user: { $in: oids }, userModel: "Seller", type: "Withdrawal" } },
      { $group: { _id: { user: "$user", status: { $toLower: "$status" } }, total: { $sum: { $abs: "$amount" } } } },
    ]),
    Order.aggregate([
      { $match: { seller: { $in: oids }, status: "delivered" } },
      {
        $group: {
          _id: { seller: "$seller", state: "$settlementStatus.sellerPayout" },
          total: { $sum: { $ifNull: ["$paymentBreakdown.sellerPayoutTotal", 0] } },
        },
      },
    ]),
  ]);

  for (const w of wallets) {
    const row = map.get(String(w.ownerId));
    if (!row) continue;
    row.withdrawable = roundCurrency(w.availableBalance || 0);
    row.onHold = roundCurrency(w.pendingBalance || 0);
  }
  for (const g of withdrawals) {
    const row = map.get(String(g._id.user));
    if (!row) continue;
    if (["settled", "completed", "processed"].includes(g._id.status)) row.withdrawn = roundCurrency(row.withdrawn + g.total);
    else if (["pending", "processing"].includes(g._id.status)) row.requested = roundCurrency(row.requested + g.total);
  }
  for (const o of orderRows) {
    const row = map.get(String(o._id.seller));
    if (!row) continue;
    row.earnedTotal = roundCurrency(row.earnedTotal + o.total);
    // money whose return window has closed (payout released); an order that was cancelled or taken back is not here
    if (o._id.state === "COMPLETED") row.releasedTotal = roundCurrency(row.releasedTotal + o.total);
  }
  for (const row of map.values()) {
    row.owedNow = roundCurrency(row.withdrawable + row.onHold);
    row.exceedsReleased = roundCurrency(row.withdrawn + row.requested) > roundCurrency(row.releasedTotal) + 0.5;
  }
  return map;
}
