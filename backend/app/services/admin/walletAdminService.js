import { updatePartnerWithdrawalStatus } from "../finance/partnerWithdrawalService.js";
import Transaction from "../../models/transaction.js";
import Notification from "../../models/notification.js";
import Wallet from "../../models/wallet.js";
import { getAdminFinanceSummary } from "../finance/walletService.js";
import { getLedgerEntries } from "../finance/ledgerService.js";
import { getSellerMoneyMap } from "./sellerMoneyService.js";

export async function getAdminWalletOverview({ page, limit }) {
  const stats = await getAdminFinanceSummary();
  const ledger = await getLedgerEntries({ page, limit });
  const transactionItems = ledger.items.map((entry) => ({
    id: entry.transactionId || entry.reference || String(entry._id),
    type: entry.type,
    amount:
      entry.direction === "DEBIT"
        ? -Math.abs(entry.amount || 0)
        : Math.abs(entry.amount || 0),
    status: entry.status,
    sender: entry.direction === "DEBIT" ? entry.actorType : "System/Order",
    recipient: entry.direction === "CREDIT" ? entry.actorType : "Platform Wallet",
    date: new Date(entry.createdAt).toLocaleDateString(),
    time: new Date(entry.createdAt).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    notes: entry.description || entry.type,
    method: entry.paymentMode || "N/A",
  }));

  return {
    stats: {
      totalPlatformEarning: stats.totalPlatformEarning,
      totalAdminEarning: stats.totalAdminEarning,
      availableBalance: stats.availableBalance,
      sellerPendingPayouts: stats.sellerPendingPayouts,
      deliveryPendingPayouts: stats.deliveryPendingPayouts,
      systemFloat: stats.systemFloatCOD,
    },
    transactions: {
      items: transactionItems,
      page: ledger.page,
      limit: ledger.limit,
      total: ledger.total,
      totalPages: ledger.totalPages,
    },
  };
}



/** Status filter of the withdrawal lists. "pending" means waiting for the admin: Pending AND Processing. */
function withdrawalStatusFilter(status) {
  const wanted = String(status || "").trim().toLowerCase();
  if (!wanted || wanted === "all") return null;
  if (wanted === "pending") return { $in: [/^pending$/i, /^processing$/i] };
  const escaped = wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); // the filter comes from the URL: never use it as a pattern
  return new RegExp(`^${escaped}$`, "i");
}

/**
 * Numbers for the top of the Money Requests page and the tab badges. They count ALL requests of this kind,
 * not just the page or the status filter on screen (so pressing "Settled" does not make "Pending" read 0).
 */
async function withdrawalSummary(userModel) {
  const rows = await Transaction.aggregate([
    { $match: { userModel, type: "Withdrawal" } },
    { $group: { _id: { $toLower: "$status" }, count: { $sum: 1 }, amount: { $sum: { $abs: "$amount" } } } },
  ]);
  const pick = (...names) =>
    rows.filter((r) => names.includes(r._id)).reduce((a, r) => ({ count: a.count + r.count, amount: a.amount + r.amount }), { count: 0, amount: 0 });
  const waiting = pick("pending", "processing");
  const paid = pick("settled", "completed", "processed");
  return {
    pendingCount: waiting.count,
    pendingAmount: Math.round(waiting.amount * 100) / 100,
    settledCount: paid.count,
  };
}

export async function getSellerWithdrawalsData({ page, limit, skip, status }) {
  const query = { userModel: "Seller", type: "Withdrawal" };
  const statusFilter = withdrawalStatusFilter(status);
  if (statusFilter) query.status = statusFilter;

  const [transactions, total, summary] = await Promise.all([
    Transaction.find(query)
      .populate("user", "name shopName phone bankDetails accountHolder accountNumber ifsc bankName")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Transaction.countDocuments(query),
    withdrawalSummary("Seller"),
  ]);

  // So the admin can check a request against what the seller really has: his balance, what is on hold, what was
  // already paid, and whether he asks for more than was ever released to him.
  const moneyMap = await getSellerMoneyMap(transactions.map((t) => t.user?._id || t.user));
  const items = transactions.map((t) => ({ ...t, sellerMoney: moneyMap.get(String(t.user?._id || t.user)) || null }));

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
    summary,
  };
}

export async function getSellerTransactionsData({ page, limit, skip, status, type, search }) {
  const query = { userModel: "Seller" };

  if (status && status !== "all") {
    if (status === "paid" || status === "settled") {
      query.status = { $in: ["Settled", "settled", "completed", "processed"] };
    } else if (status === "pending") {
      query.status = { $in: ["Pending", "pending", "Processing", "processing"] };
    } else if (status === "failed") {
      query.status = { $in: ["Failed", "failed", "Cancelled", "cancelled"] };
    }
  }

  if (type && type !== "all") {
    if (type === "sale") {
      query.type = { $in: ["Order Payment", "Seller Earning", "sale"] };
    } else if (type === "payout") {
      query.type = { $in: ["Withdrawal", "Payout", "payout"] };
    } else if (type === "refund") {
      query.type = { $in: ["Refund", "refund"] };
    }
  }

  const globalStatsAggPromise = Transaction.aggregate([
    { $match: { userModel: "Seller" } },
    {
      $lookup: {
        from: "orders",
        localField: "order",
        foreignField: "_id",
        as: "orderDoc",
      },
    },
    {
      $unwind: {
        path: "$orderDoc",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $group: {
        _id: null,
        totalSales: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ["$type", ["Order Payment", "Seller Earning", "sale"]] },
                  { $ne: ["$status", "Failed"] },
                ],
              },
              { $abs: "$amount" },
              0,
            ],
          },
        },
        totalCommission: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ["$type", ["Order Payment", "Seller Earning", "sale"]] },
                  { $ne: ["$status", "Failed"] },
                ],
              },
              {
                $ifNull: [
                  "$orderDoc.paymentBreakdown.platformFee",
                  { $ifNull: ["$orderDoc.pricing.platformFee", 0] },
                ],
              },
              0,
            ],
          },
        },
        totalPaidOut: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ["$type", ["Withdrawal", "Payout", "payout"]] },
                  { $in: ["$status", ["Settled", "settled", "completed", "processed"]] },
                ],
              },
              { $abs: "$amount" },
              0,
            ],
          },
        },
        pendingTotal: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ["$status", ["Pending", "pending", "Processing", "processing"]] },
                  { $ne: ["$status", "Failed"] },
                ],
              },
              { $abs: "$amount" },
              0,
            ],
          },
        },
      },
    },
  ]);

  const [transactions, total, statsAgg] = await Promise.all([
    Transaction.find(query)
      .populate("user", "name shopName phone bankDetails accountHolder accountNumber ifsc bankName")
      .populate({
        path: "order",
        select: "orderId pricing paymentBreakdown paymentMode paymentStatus items status",
        populate: {
          path: "items.product",
          select: "name",
        },
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Transaction.countDocuments(query),
    globalStatsAggPromise,
  ]);

  const globalStats = statsAgg?.[0] || {};

  return {
    items: transactions,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
    stats: {
      totalSales: globalStats.totalSales || 0,
      totalCommission: globalStats.totalCommission || 0,
      totalPaidOut: globalStats.totalPaidOut || 0,
      pendingTotal: globalStats.pendingTotal || 0,
    },
  };
}

export async function getDeliveryWithdrawalsData({ page, limit, skip, status }) {
  const query = { userModel: "Delivery", type: "Withdrawal" };
  const statusFilter = withdrawalStatusFilter(status);
  if (statusFilter) query.status = statusFilter;

  const [transactions, total, summary] = await Promise.all([
    Transaction.find(query)
      .populate("user", "name phone bankDetails accountHolder accountNumber ifsc bankName upiId")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Transaction.countDocuments(query),
    withdrawalSummary("Delivery"),
  ]);

  return {
    items: transactions,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
    summary,
  };
}

export async function updateWithdrawalStatusById({ id, status, reason }) {
  if (!["Settled", "Failed", "Processing"].includes(status)) {
    throw new Error("Invalid status");
  }

  // Withdrawals that were taken from the wallet when requested are settled / refused exactly once, with
  // their ledger entries (see partnerWithdrawalService). Older requests fall through to the code below.
  const handled = await updatePartnerWithdrawalStatus({ id, status, reason });
  if (handled === null) return null;
  if (!handled.legacy) return handled;

  const transaction = await Transaction.findById(id).populate("user", "name");
  if (!transaction) {
    return null;
  }

  const prevStatus = transaction.status;
  transaction.status = status;
  if (reason) {
    transaction.notes = reason;
    if (!transaction.meta) transaction.meta = {};
    transaction.meta.reason = reason;
  }

  await transaction.save();

  // Sync Wallet for Seller or Delivery User
  const userId = transaction.user?._id || transaction.user;
  const userModel = transaction.userModel || "Seller";
  const ownerType = userModel === "Seller" ? "SELLER" : userModel === "Delivery" ? "DELIVERY_PARTNER" : null;

  if (userId && ownerType) {
    const amountAbs = Math.abs(transaction.amount || 0);
    const wallet = await Wallet.findOne({
      ownerType: { $in: [ownerType, "DELIVERY", "DELIVERY_PARTNER"] },
      ownerId: userId,
    });

    if (wallet) {
      if (status === "Settled" && prevStatus !== "Settled") {
        wallet.pendingBalance = Math.max(0, (wallet.pendingBalance || 0) - amountAbs);
        wallet.totalDebited = (wallet.totalDebited || 0) + amountAbs;
        await wallet.save();
      } else if (status === "Failed" && prevStatus !== "Failed") {
        wallet.pendingBalance = Math.max(0, (wallet.pendingBalance || 0) - amountAbs);
        wallet.availableBalance = (wallet.availableBalance || 0) + amountAbs;
        await wallet.save();
      }
    }
  }

  return transaction;
}


