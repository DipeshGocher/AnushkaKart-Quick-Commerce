import mongoose from "mongoose";
import Delivery from "../../models/delivery.js";
import Transaction from "../../models/transaction.js";
import { notify } from "../../modules/notifications/notification.service.js";
import { NOTIFICATION_EVENTS } from "../../modules/notifications/notification.constants.js";
import Order from "../../models/order.js";
import { reconcileCodCash } from "../finance/orderFinanceService.js";
import { codCashDue, codCashDueExpression } from "../../utils/codAdvance.js";
import { buildKey, del } from "../cacheService.js";

// saved in the rider's list and sent to the rider's phone; a failure never undoes the money step
async function tellRider(eventType, riderId, transaction, data) {
  try {
    await notify(eventType, {
      deliveryId: riderId,
      messageId: String(transaction._id),
      data: { ...data, transactionId: String(transaction._id), link: "/delivery/cod-cash" },
    });
  } catch {
    // the settlement itself is already saved
  }
}

export async function getDeliveryCashBalancesData({ page, limit, skip }) {
  const ridersPipeline = [
    {
      $lookup: {
        from: "transactions",
        let: { riderId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $or: [
                      { $eq: ["$user", "$$riderId"] },
                      { $eq: ["$user", { $toString: "$$riderId" }] },
                    ],
                  },
                  { $eq: ["$userModel", "Delivery"] },
                ],
              },
            },
          },
        ],
        as: "allTransactions",
      },
    },
    {
      $lookup: {
        from: "orders",
        let: { riderId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $or: [
                  { $eq: ["$deliveryBoy", "$$riderId"] },
                  { $eq: ["$deliveryBoy", { $toString: "$$riderId" }] },
                ],
              },
            },
          },
        ],
        as: "allOrders",
      },
    },
    {
      $project: {
        name: 1,
        phone: 1,
        avatar: 1,
        limit: { $ifNull: ["$limit", 5000] },
        documents: 1,
        currentCash: {
          $max: [
            0,
            {
              $reduce: {
                input: {
                  $filter: {
                    input: "$allTransactions",
                    as: "transaction",
                    cond: {
                      $and: [
                        {
                          $in: [
                            "$$transaction.type",
                            ["Cash Collection", "Cash Settlement"],
                          ],
                        },
                        { $not: [{ $or: [{ $in: ["$$transaction.status", ["Failed", "Cancelled"]] }, { $and: [{ $eq: ["$$transaction.type", "Cash Settlement"] }, { $in: ["$$transaction.status", ["Pending", "Processing"]] }] }] }] },
                      ],
                    },
                  },
                },
                initialValue: 0,
                in: {
                  $cond: [
                    { $eq: ["$$this.type", "Cash Collection"] },
                    { $add: ["$$value", { $abs: "$$this.amount" }] },
                    {
                      $subtract: ["$$value", { $abs: "$$this.amount" }],
                    },
                  ],
                },
              },
            },
          ],
        },
        pendingOrders: {
          $size: {
            $filter: {
              input: "$allOrders",
              as: "order",
              cond: {
                $and: [
                  {
                    $in: [
                      "$$order.status",
                      ["placed", "confirmed", "processing", "packed", "shipped", "picked_up", "out_for_delivery"],
                    ],
                  },
                  {
                    $or: [
                      { $in: ["$$order.paymentMode", ["COD", "cod"]] },
                      { $in: ["$$order.payment.method", ["cash", "cod"]] },
                    ],
                  },
                ],
              },
            },
          },
        },
        totalOrders: {
          $size: {
            $filter: {
              input: "$allOrders",
              as: "order",
              cond: { $eq: ["$$order.status", "delivered"] },
            },
          },
        },
        totalSettled: {
          $reduce: {
            input: {
              $filter: {
                input: "$allTransactions",
                as: "transaction",
                cond: {
                  $and: [
                    { $eq: ["$$transaction.type", "Cash Settlement"] },
                    { $not: [{ $in: ["$$transaction.status", ["Failed", "Cancelled", "Pending", "Processing"]] }] },
                  ],
                },
              },
            },
            initialValue: 0,
            in: { $add: ["$$value", { $abs: "$$this.amount" }] },
          },
        },
        pendingHandoverTxn: {
          $arrayElemAt: [
            {
              $sortArray: {
                input: {
                  $filter: {
                    input: "$allTransactions",
                    as: "transaction",
                    cond: {
                      $and: [
                        { $eq: ["$$transaction.type", "Cash Settlement"] },
                        { $in: ["$$transaction.status", ["Pending", "Processing"]] },
                      ],
                    },
                  },
                },
                sortBy: { createdAt: -1 },
              },
            },
            0,
          ],
        },
        lastSettlementTxn: {
          $arrayElemAt: [
            {
              $sortArray: {
                input: {
                  $filter: {
                    input: "$allTransactions",
                    as: "transaction",
                    cond: {
                      $and: [
                        { $eq: ["$$transaction.type", "Cash Settlement"] },
                        { $not: [{ $in: ["$$transaction.status", ["Failed", "Cancelled", "Pending", "Processing"]] }] },
                      ],
                    },
                  },
                },
                sortBy: { createdAt: -1 },
              },
            },
            0,
          ],
        },
      },
    },
    {
      $project: {
        id: "$_id",
        name: 1,
        phone: 1,
        avatar: {
          $cond: [
            { $ifNull: ["$documents.profileImage", false] },
            "$documents.profileImage",
            {
              $concat: [
                "https://api.dicebear.com/7.x/avataaars/svg?seed=",
                "$name",
              ],
            },
          ],
        },
        currentCash: 1,
        totalSettled: 1,
        limit: 1,
        status: {
          $cond: [
            { $gt: ["$currentCash", 4500] },
            "critical",
            {
              $cond: [
                { $gt: ["$currentCash", 3000] },
                "warning",
                "safe",
              ],
            },
          ],
        },
        pendingOrders: 1,
        totalOrders: 1,
        lastSettlement: {
          $ifNull: ["$lastSettlementTxn.createdAt", "Never"],
        },
        // cash the rider has handed in (from his app) that the admin has not approved yet
        pendingHandover: {
          $cond: [
            { $ifNull: ["$pendingHandoverTxn", false] },
            {
              amount: { $abs: "$pendingHandoverTxn.amount" },
              reference: "$pendingHandoverTxn.reference",
              submittedAt: "$pendingHandoverTxn.createdAt",
            },
            null,
          ],
        },
      },
    },
    {
      $facet: {
        meta: [{ $count: "total" }],
        items: [{ $skip: skip }, { $limit: limit }],
        globalStats: [
          {
            $group: {
              _id: null,
              totalInHand: { $sum: "$currentCash" },
              totalSettled: { $sum: "$totalSettled" },
              overLimitCount: {
                $sum: {
                  $cond: [{ $gte: ["$currentCash", "$limit"] }, 1, 0],
                },
              },
              totalRiders: { $sum: 1 },
            },
          },
        ],
      },
    },
  ];

  const [aggregateResult, inTransitResult] = await Promise.all([
    Delivery.aggregate(ridersPipeline),
    Order.aggregate([
      {
        $match: {
          paymentMode: { $in: ["COD", "cod"] },
          status: {
            $in: [
              "placed",
              "confirmed",
              "processing",
              "packed",
              "shipped",
              "picked_up",
              "out_for_delivery",
            ],
          },
          orderStatus: { $ne: "cancelled" },
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          // what the riders still have to collect (a COD advance is already paid)
          amount: { $sum: codCashDueExpression() },
        },
      },
    ]),
  ]);

  const facetDoc = aggregateResult?.[0] || {};
  const meta = facetDoc.meta?.[0];
  const riders = facetDoc.items ?? [];
  const total = meta?.total ?? riders.length;

  const inTransitCodCount = inTransitResult[0]?.count || 0;
  const inTransitCodAmount = inTransitResult[0]?.amount || 0;

  const globalStat = facetDoc.globalStats?.[0];
  const totalInHand = globalStat?.totalInHand ?? 0;
  const totalSettled = globalStat?.totalSettled ?? 0;
  const totalRidersCount = globalStat?.totalRiders ?? total;
  const overLimitCount = globalStat?.overLimitCount ?? 0;
  const avgBalance = totalRidersCount ? Math.round(totalInHand / totalRidersCount) : 0;

  return {
    items: riders,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
    stats: {
      totalInHand,
      totalSettled,
      inTransitCodCount,
      inTransitCodAmount,
      totalRiders: totalRidersCount,
      overLimitCount,
      avgBalance,
    },
  };
}

/** The cash handover the rider submitted from his app and the admin has not approved yet (newest). */
async function findPendingHandover(riderId) {
  return Transaction.findOne({
    user: riderId,
    userModel: "Delivery",
    type: "Cash Settlement",
    status: { $in: ["Pending", "Processing"] },
  }).sort({ createdAt: -1 });
}

/**
 * Admin turns the rider's submitted cash down (the cash did not arrive, or the amount is wrong). The slip is closed
 * as Failed, the rider is told, and he can submit again. Nothing is credited.
 */
export async function rejectRiderCashHandover({ riderId, reason, actorId }) {
  if (!riderId || !mongoose.Types.ObjectId.isValid(riderId)) {
    const e = new Error("Missing riderId");
    e.statusCode = 400;
    throw e;
  }
  const slip = await findPendingHandover(riderId);
  if (!slip) {
    const e = new Error("This rider has no submitted cash waiting for approval.");
    e.statusCode = 409;
    throw e;
  }
  const why = String(reason || "").trim() || "Cash was not received at the hub";
  slip.status = "Failed";
  slip.notes = `Rejected by admin: ${why}`;
  slip.meta = { ...(slip.meta || {}), rejectedBy: actorId || null, rejectedAt: new Date(), rejectReason: why };
  await slip.save();

  try {
    await del(buildKey("delivery", "codSummary", String(riderId)));
  } catch (cErr) {
    // Non-blocking
  }
  await tellRider(NOTIFICATION_EVENTS.CASH_HANDOVER_REJECTED, riderId, slip, { reason: why, reference: slip.reference || "" });
  return slip;
}

export async function settleRiderCashEntry({ riderId, amount, method, notes, actorId }) {
  const amountAbs = Math.round(Math.abs(Number(amount)) * 100) / 100;
  if (!riderId || !Number.isFinite(amountAbs) || amountAbs <= 0) {
    const e = new Error("Missing riderId or invalid amount");
    e.statusCode = 400;
    throw e;
  }
  if (!mongoose.Types.ObjectId.isValid(riderId)) {
    const e = new Error("Missing riderId or invalid amount");
    e.statusCode = 400;
    throw e;
  }

  const rider = await Delivery.findById(riderId);
  if (!rider) {
    return null;
  }

  // The admin approves cash the rider has SUBMITTED from his app. Without a submitted handover there is nothing to
  // approve (a button press alone must not clear a rider's cash), and the approved amount cannot be more than he
  // submitted.
  const submitted = await findPendingHandover(riderId);
  if (!submitted) {
    const e = new Error("This rider has not submitted any cash yet. Ask the rider to submit the cash from the app first.");
    e.statusCode = 409;
    throw e;
  }
  const submittedAmount = Math.round(Math.abs(Number(submitted.amount || 0)) * 100) / 100;
  if (amountAbs > submittedAmount + 0.005) {
    const e = new Error(`The rider submitted ₹${submittedAmount.toLocaleString("en-IN")}; you cannot approve ₹${amountAbs.toLocaleString("en-IN")}.`);
    e.statusCode = 400;
    throw e;
  }

  // The cash the rider still holds for orders, oldest first.
  const pendingOrders = await Order.find({
    deliveryBoy: riderId,
    paymentMode: { $in: ["COD", "cod"] },
    status: { $ne: "cancelled" },
    orderStatus: { $ne: "cancelled" },
    "paymentBreakdown.codPendingAmount": { $gt: 0 },
  })
    .select("_id orderId paymentBreakdown.codPendingAmount")
    .sort({ createdAt: 1 })
    .lean();
  const totalPending = Math.round(pendingOrders.reduce((a, o) => a + Number(o.paymentBreakdown?.codPendingAmount || 0), 0) * 100) / 100;

  // Never collect more than the rider holds (this also stops a double click from collecting twice).
  if (amountAbs > totalPending + 0.005) {
    const e = new Error(`This rider only holds ₹${totalPending.toLocaleString("en-IN")} of cash; you cannot collect ₹${amountAbs.toLocaleString("en-IN")}.`);
    e.statusCode = 400;
    throw e;
  }

  // 1. The money itself: for each order the cash is booked as REMITTED through the finance service, which
  //    credits the admin wallet (so seller / rider payouts for cash orders can be paid), writes the ledger rows,
  //    reduces the rider's cash in hand and moves the order's cash-pending amount. One order at a time, each
  //    one atomic. If two collections run at the same moment, the second one fails here (the order has no cash
  //    left) and leaves nothing behind.
  let remaining = amountAbs;
  let collected = 0;
  let failure = null;
  const settlementRef = `CSH-SET-${Date.now()}`;
  for (const order of pendingOrders) {
    if (remaining <= 0.004) break;
    const pending = Number(order.paymentBreakdown?.codPendingAmount || 0);
    const settleAmt = Math.round(Math.min(pending, remaining) * 100) / 100;
    if (settleAmt <= 0) continue;
    try {
      await reconcileCodCash(order._id, settleAmt, riderId, {
        actorId,
        metadata: { via: "collect_cash", settlementRef, method: method || "Cash" },
      });
    } catch (error) {
      failure = error;
      break;
    }
    collected = Math.round((collected + settleAmt) * 100) / 100;
    remaining = Math.round((remaining - settleAmt) * 100) / 100;
  }

  // 2. The settlement record shown in the cash history: exactly what was really collected (nothing, when
  //    nothing was). It reuses a pending handover request if the rider made one.
  let settlement = null;
  if (collected > 0) {
    settlement = await Transaction.findOne({
      user: riderId,
      userModel: "Delivery",
      type: "Cash Settlement",
      status: { $in: ["Pending", "Processing"] },
    }).sort({ createdAt: -1 });
    if (settlement) {
      settlement.status = "Settled";
      settlement.amount = -collected;
      settlement.notes = notes || `Settled by Admin at Hub. Method: ${method || "Cash"}`;
      if (!settlement.reference) settlement.reference = settlementRef;
      await settlement.save();
    } else {
      settlement = await Transaction.create({
        user: riderId,
        userModel: "Delivery",
        type: "Cash Settlement",
        amount: -collected,
        status: "Settled",
        reference: settlementRef,
        notes: notes || `Settled by Admin at Hub. Method: ${method || "Cash"}`,
      });
    }
  }
  if (failure) {
    const e = new Error(
      collected > 0
        ? `Only ₹${collected.toLocaleString("en-IN")} could be collected (another collection was happening at the same time).`
        : "This rider's cash was just collected by another request. Refresh and check the balance.",
    );
    e.statusCode = 409;
    throw e;
  }

  // 3. Invalidate rider COD cache
  try {
    const cacheKey = buildKey("delivery", "codSummary", String(riderId));
    await del(cacheKey);
  } catch (cErr) {
    // Non-blocking
  }

  // 4. Notify rider
  await tellRider(NOTIFICATION_EVENTS.CASH_HANDOVER_APPROVED, riderId, settlement, { amount: collected });

  return settlement;
}

export async function getRiderCashDetailsData(riderId) {
  const riderOid = mongoose.Types.ObjectId.isValid(riderId)
    ? new mongoose.Types.ObjectId(riderId)
    : null;

  const userQuery = riderOid
    ? { $in: [riderOid, String(riderId)] }
    : riderId;

  const [transactions, pendingOrders, riderDoc] = await Promise.all([
    Transaction.find({
      user: userQuery,
      userModel: "Delivery",
      // The cash history shows only cash handed over: a rider's delivery earning or withdrawal is not cash
      // collected from a customer, and used to be listed here as "Cash Collected".
      type: { $in: ["Cash Collection", "Cash Settlement"] },
    })
      .populate("order", "orderId pricing paymentBreakdown status createdAt")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),

    Order.find({
      deliveryBoy: userQuery,
      paymentMode: { $in: ["COD", "cod"] },
      status: { $in: ["placed", "confirmed", "processing", "packed", "shipped", "picked_up", "out_for_delivery"] },
    })
      .select("orderId paymentBreakdown pricing codAdvance status createdAt")
      .sort({ createdAt: -1 })
      .lean(),

    Delivery.findById(riderId).select("name phone limit documents").lean(),
  ]);

  const items = transactions.map((transaction) => ({
    id: transaction.order?.orderId || transaction.reference || String(transaction._id),
    reference: transaction.reference || "",
    type: transaction.type,
    amount: transaction.amount,
    status: transaction.status,
    time: new Date(transaction.createdAt).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    createdAt: transaction.createdAt,
    date: transaction.createdAt,
  }));

  const pendingFormatted = pendingOrders.map((o) => ({
    orderId: o.orderId,
    amount: codCashDue(o),
    status: o.status,
    createdAt: o.createdAt,
  }));

  const pendingTotal = pendingFormatted.reduce((acc, o) => acc + (o.amount || 0), 0);

  const cashCollected = transactions
    .filter((t) => t.type === "Cash Collection" && t.status !== "Failed")
    .reduce((sum, t) => sum + Math.abs(t.amount || 0), 0);

  // Only cash the admin has APPROVED counts as settled. A handover the rider just submitted is still waiting.
  const isWaiting = (t) => t.type === "Cash Settlement" && ["Pending", "Processing"].includes(t.status);
  const cashSettled = transactions
    .filter((t) => t.type === "Cash Settlement" && !["Failed", "Cancelled", "Pending", "Processing"].includes(t.status))
    .reduce((sum, t) => sum + Math.abs(t.amount || 0), 0);
  const waiting = transactions.find(isWaiting);

  const currentCash = Math.max(cashCollected - cashSettled, 0);
  const limit = riderDoc?.limit || 5000;

  return {
    summary: {
      riderId: String(riderId),
      name: riderDoc?.name || "Rider",
      currentCash,
      limit,
      safeLimitRemaining: Math.max(limit - currentCash, 0),
      status: currentCash >= limit ? "critical" : currentCash > 3000 ? "warning" : "safe",
      pendingCodOrdersCount: pendingOrders.length,
      pendingCodOrdersTotal: pendingTotal,
      pendingHandover: waiting
        ? { amount: Math.abs(waiting.amount || 0), reference: waiting.reference || "", submittedAt: waiting.createdAt }
        : null,
    },
    pendingOrders: pendingFormatted,
    items,
  };
}

export async function getCashSettlementHistoryData({ page, limit, skip }) {
  const query = { userModel: "Delivery", type: "Cash Settlement" };

  const [history, total] = await Promise.all([
    Transaction.find(query)
      .populate("user", "name")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Transaction.countDocuments(query),
  ]);

  const items = history.map((entry) => ({
    id: (entry.reference || entry._id).toString(),
    rider: entry.user?.name || "Unknown Rider",
    amount: Math.abs(entry.amount),
    date: entry.createdAt,
    method: entry.notes?.replace("Method: ", "") || "Cash Submission",
    status: ["Pending", "Processing"].includes(entry.status) ? "pending" : ["Failed", "Cancelled"].includes(entry.status) ? "rejected" : "completed",
  }));

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
  };
}
