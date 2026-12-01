import Wallet from "../../models/wallet.js";
import Transaction from "../../models/transaction.js";
import { roundCurrency } from "../../utils/money.js";

const RIDER_OWNER_TYPES = ["DELIVERY_PARTNER", "DELIVERY"];

/**
 * The money of each rider, for the admin's All Drivers page. One lookup for all riders on the page.
 *   cashInHand     customer cash the rider still holds and must hand over to the admin
 *   withdrawable   his own balance he can withdraw now
 *   totalEarned    everything he has earned (delivery pay, incentives, bonus), whether paid into the wallet or
 *                  kept from COD cash
 *   withdrawalPending  withdrawals he asked for that wait for the admin
 *
 * @param {Array} riderIds
 * @returns {Promise<Map<string, {cashInHand:number, withdrawable:number, totalEarned:number, withdrawalPending:number}>>}
 */
export async function getRiderMoneyMap(riderIds) {
  const ids = (riderIds || []).filter(Boolean);
  const map = new Map(ids.map((id) => [String(id), { cashInHand: 0, withdrawable: 0, totalEarned: 0, withdrawalPending: 0 }]));
  if (!ids.length) return map;

  const [wallets, earned, requested] = await Promise.all([
    Wallet.find({ ownerType: { $in: RIDER_OWNER_TYPES }, ownerId: { $in: ids } }).select("ownerId cashInHand availableBalance").lean(),
    Transaction.aggregate([
      {
        $match: {
          user: { $in: ids },
          userModel: "Delivery",
          status: "Settled",
          type: { $in: ["Delivery Earning", "Incentive", "Bonus"] },
        },
      },
      { $group: { _id: "$user", total: { $sum: "$amount" } } },
    ]),
    Transaction.aggregate([
      {
        $match: { user: { $in: ids }, userModel: "Delivery", type: "Withdrawal", status: { $in: ["Pending", "Processing"] } },
      },
      { $group: { _id: "$user", total: { $sum: { $abs: "$amount" } } } },
    ]),
  ]);

  for (const w of wallets) {
    const row = map.get(String(w.ownerId));
    if (!row) continue;
    row.cashInHand = roundCurrency(w.cashInHand || 0);
    row.withdrawable = roundCurrency(w.availableBalance || 0);
  }
  for (const e of earned) {
    const row = map.get(String(e._id));
    if (row) row.totalEarned = roundCurrency(e.total || 0);
  }
  for (const r of requested) {
    const row = map.get(String(r._id));
    if (row) row.withdrawalPending = roundCurrency(r.total || 0);
  }
  return map;
}

/** Ids of the riders who hold customer cash right now (to filter "has cash to hand over"). */
export async function getRiderIdsHoldingCash() {
  const wallets = await Wallet.find({ ownerType: { $in: RIDER_OWNER_TYPES }, cashInHand: { $gt: 0 } }).select("ownerId").lean();
  return wallets.map((w) => w.ownerId);
}
