import mongoose from "mongoose";
import Order from "../../models/order.js";
import Wallet from "../../models/wallet.js";
import Payout from "../../models/payout.js";
import Transaction from "../../models/transaction.js";
import FinanceAuditLog from "../../models/financeAuditLog.js";
import {
  PAYOUT_STATUS,
  PAYOUT_TYPE,
  OWNER_TYPE,
  LEDGER_TRANSACTION_TYPE,
  LEDGER_DIRECTION,
} from "../../constants/finance.js";
import { getOrCreateWallet, debitWallet } from "./walletService.js";
import { computeOverallSettlement } from "./settlementStatus.js";
import { createLedgerEntry } from "./ledgerService.js";

const roundCurrency = (num) => Math.round((num + Number.EPSILON) * 100) / 100;

function payoutTypeToOwnerType(payoutType) {
  if (payoutType === PAYOUT_TYPE.SELLER) return OWNER_TYPE.SELLER;
  if (payoutType === PAYOUT_TYPE.DELIVERY_PARTNER) return OWNER_TYPE.DELIVERY_PARTNER;
  throw new Error(`Unsupported payout type: ${payoutType}`);
}

async function createFinanceAuditLog(data, { session } = {}) {
  return await FinanceAuditLog.create([data], { session });
}

export async function createPendingPayoutForOrder({
  order,
  payoutType,
  beneficiaryId,
  amount,
  remarks = "Automatic payout creation on delivery.",
  metadata = {},
  // "return_pickup" = the rider's commission for a return pickup (one per order, separate from the delivery one)
  flow = null,
}, { session: externalSession } = {}) {
  if (!order || !beneficiaryId || amount <= 0) return null;

  // Join the caller's transaction when given one, so the payout rolls back
  // with the settlement that created it.
  const ownsSession = !externalSession;
  const session = externalSession || (await mongoose.startSession());
  if (ownsSession) session.startTransaction();

  try {
    const existingQuery = {
      relatedOrderIds: order._id,
      payoutType,
      status: { $ne: PAYOUT_STATUS.CANCELLED },
    };
    if (flow) existingQuery["metadata.flow"] = flow;
    else existingQuery["metadata.flow"] = { $ne: "return_pickup" };
    const existing = await Payout.findOne(existingQuery).session(session);

    if (existing) {
      if (ownsSession) await session.abortTransaction();
      return existing;
    }

    const ownerType = payoutTypeToOwnerType(payoutType);
    const wallet = await getOrCreateWallet(ownerType, beneficiaryId, { session });

    const payout = await Payout.create(
      [
        {
          payoutType,
          beneficiaryId,
          amount: roundCurrency(amount),
          status: PAYOUT_STATUS.PENDING,
          relatedOrderIds: [order._id],
          remarks,
          metadata: {
            ...metadata,
            ...(flow ? { flow } : {}),
            orderId: order.orderId,
          },
        },
      ],
      { session },
    );

    wallet.pendingBalance = roundCurrency((wallet.pendingBalance || 0) + amount);
    wallet.totalCredited = roundCurrency((wallet.totalCredited || 0) + amount);
    await wallet.save({ session });

    await createLedgerEntry(
      {
        orderId: order._id,
        payoutId: payout[0]._id,
        walletId: wallet._id,
        actorType: ownerType,
        actorId: beneficiaryId,
        type: payoutType === PAYOUT_TYPE.SELLER ? LEDGER_TRANSACTION_TYPE.SELLER_PAYOUT_PENDING : LEDGER_TRANSACTION_TYPE.RIDER_PAYOUT_PENDING,
        direction: LEDGER_DIRECTION.CREDIT,
        amount: roundCurrency(amount),
        description: `${payoutType} payout queued for order ${order.orderId}`,
      },
      { session },
    );

    if (ownsSession) await session.commitTransaction();
    return payout[0];
  } catch (error) {
    if (ownsSession) await session.abortTransaction();
    throw error;
  } finally {
    if (ownsSession) session.endSession();
  }
}

export async function processPayout(payoutId, { remarks = "", adminId = null } = {}) {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const payout = await Payout.findById(payoutId).session(session);
    if (!payout) throw new Error("Payout not found.");
    if (payout.status !== PAYOUT_STATUS.PENDING && payout.status !== PAYOUT_STATUS.PROCESSING) {
      throw new Error(`Invalid payout status for processing: ${payout.status}`);
    }

    const ownerType = payoutTypeToOwnerType(payout.payoutType);
    const wallet = await getOrCreateWallet(ownerType, payout.beneficiaryId, { session });

    const amount = roundCurrency(payout.amount);

    // Payouts are paid from funds the platform holds, so they leave the admin
    // wallet. debitWallet enforces the balance and writes the
    // *_PAYOUT_PROCESSED ledger row in the same transaction.
    if (amount > 0) {
      try {
        await debitWallet({
          ownerType: OWNER_TYPE.ADMIN,
          ownerId: null,
          amount,
          session,
          ledgerType:
            payout.payoutType === PAYOUT_TYPE.SELLER
              ? LEDGER_TRANSACTION_TYPE.SELLER_PAYOUT_PROCESSED
              : LEDGER_TRANSACTION_TYPE.RIDER_PAYOUT_PROCESSED,
          ledgerReference: String(payout._id),
          ledgerDescription: `${payout.payoutType} payout processed`,
          orderId: payout.relatedOrderIds?.length === 1 ? payout.relatedOrderIds[0] : null,
          payoutId: payout._id,
          syncUserWalletBalance: false,
        });
      } catch (error) {
        if (/Insufficient/i.test(error.message)) {
          const err = new Error(
            "Insufficient platform balance to process this payout. Reconcile pending COD cash first.",
          );
          err.statusCode = 409;
          throw err;
        }
        throw error;
      }
    }

    if (wallet.pendingBalance < amount) {
      console.warn(`[Payout] Warning: Pending balance (${wallet.pendingBalance}) less than payout (${amount}) for ${ownerType} ${payout.beneficiaryId}`);
    }

    wallet.pendingBalance = roundCurrency(Math.max(0, (wallet.pendingBalance || 0) - amount));
    wallet.availableBalance = roundCurrency((wallet.availableBalance || 0) + amount);
    await wallet.save({ session });

    payout.status = PAYOUT_STATUS.COMPLETED;
    payout.processedAt = new Date();
    payout.remarks = remarks || payout.remarks;
    if (adminId) payout.createdBy = adminId;
    await payout.save({ session });

    for (const orderId of payout.relatedOrderIds) {
      const order = await Order.findById(orderId).session(session);
      if (!order) continue;

      if (payout.payoutType === PAYOUT_TYPE.SELLER) {
        order.settlementStatus = { ...(order.settlementStatus || {}), sellerPayout: "COMPLETED" };
        // the money has left the hold: clear the mirror too, or screens and the return flow still think it is held
        order.financeFlags = { ...(order.financeFlags || {}), sellerPayoutQueued: true, sellerPayoutHeld: false };
      } else if (payout.payoutType === PAYOUT_TYPE.DELIVERY_PARTNER) {
        order.settlementStatus = { ...(order.settlementStatus || {}), riderPayout: "COMPLETED" };
        order.financeFlags = { ...(order.financeFlags || {}), riderPayoutQueued: true };
      }
      order.settlementStatus = computeOverallSettlement(order);
      await order.save({ session });
    }

    await createFinanceAuditLog(
      {
        action: "PAYOUT_PROCESSED",
        actorType: OWNER_TYPE.ADMIN,
        actorId: adminId || null,
        payoutId: payout._id,
        metadata: {
          payoutType: payout.payoutType,
          beneficiaryId: String(payout.beneficiaryId),
          amount: payout.amount,
        },
      },
      { session },
    );

    await session.commitTransaction();
    return payout;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
}

export async function queueSellerPayouts({ orderIds = [] } = {}) {
  const query = {
    status: "delivered",
    "settlementStatus.sellerPayout": { $ne: "COMPLETED" },
  };
  if (Array.isArray(orderIds) && orderIds.length > 0) {
    query._id = { $in: orderIds };
  }

  const orders = await Order.find(query).lean();
  const created = [];
  for (const order of orders) {
    const payout = await createPendingPayoutForOrder({
      order,
      payoutType: PAYOUT_TYPE.SELLER,
      beneficiaryId: order.seller,
      amount: order.paymentBreakdown?.sellerPayoutTotal || 0,
      metadata: { trigger: "queueSellerPayouts" },
    });
    if (payout) created.push(payout);
  }
  return created;
}

export async function queueRiderPayouts({ orderIds = [] } = {}) {
  const query = {
    status: "delivered",
    "settlementStatus.riderPayout": { $ne: "COMPLETED" },
    deliveryBoy: { $ne: null },
  };
  if (Array.isArray(orderIds) && orderIds.length > 0) {
    query._id = { $in: orderIds };
  }

  const orders = await Order.find(query).lean();
  const created = [];
  for (const order of orders) {
    const payout = await createPendingPayoutForOrder({
      order,
      payoutType: PAYOUT_TYPE.DELIVERY_PARTNER,
      beneficiaryId: order.deliveryBoy,
      amount: order.paymentBreakdown?.riderPayoutTotal || 0,
      metadata: { trigger: "queueRiderPayouts" },
    });
    if (payout) created.push(payout);
  }
  return created;
}

export async function cancelPendingPayoutForOrder(orderId, payoutType, { remarks, adminId, session: externalSession } = {}) {
  const session = externalSession || (await mongoose.startSession());
  const managedSession = !externalSession;
  if (managedSession) session.startTransaction();

  try {
    const payout = await Payout.findOne({
      relatedOrderIds: orderId,
      payoutType,
      status: { $in: [PAYOUT_STATUS.PENDING, PAYOUT_STATUS.PROCESSING] },
    }, null, { session });

    if (!payout) return null;

    const ownerType = payoutTypeToOwnerType(payout.payoutType);
    const beneficiaryWallet = await getOrCreateWallet(ownerType, payout.beneficiaryId, { session });

    const amount = roundCurrency(payout.amount);
    beneficiaryWallet.pendingBalance = roundCurrency(Math.max((beneficiaryWallet.pendingBalance || 0) - amount, 0));
    beneficiaryWallet.totalCredited = roundCurrency(Math.max((beneficiaryWallet.totalCredited || 0) - amount, 0));
    await beneficiaryWallet.save({ session });

    payout.status = PAYOUT_STATUS.CANCELLED;
    payout.remarks = remarks || `Payout cancelled due to return/reversal.`;
    payout.cancelledAt = new Date();
    if (adminId) payout.createdBy = adminId;
    await payout.save({ session });

    await createLedgerEntry(
      {
        orderId,
        payoutId: payout._id,
        walletId: beneficiaryWallet._id,
        actorType: ownerType,
        actorId: payout.beneficiaryId,
        type: LEDGER_TRANSACTION_TYPE.PAYOUT_CANCELLED || "PAYOUT_CANCELLED",
        direction: LEDGER_DIRECTION.DEBIT,
        amount,
        description: `Pending ${payout.payoutType} payout reversed due to return.`,
      },
      { session },
    );

    if (managedSession) await session.commitTransaction();
    return payout;
  } catch (error) {
    if (managedSession) await session.abortTransaction();
    throw error;
  } finally {
    if (managedSession) session.endSession();
  }
}

/**
 * Makes a PENDING payout smaller (a partial return, or the pickup fee the seller has to pay).
 * Reducing by the whole amount (or more) cancels the payout. Returns how much was taken off.
 * @returns {{ mode: "cancelled"|"reduced"|null, reducedBy: number, payout: object|null }}
 */
export async function reducePendingPayoutForOrder(orderId, payoutType, reduceBy, { remarks, session } = {}) {
  const wanted = roundCurrency(reduceBy);
  if (!(wanted > 0)) return { mode: null, reducedBy: 0, payout: null };

  const payout = await Payout.findOne(
    {
      relatedOrderIds: orderId,
      payoutType,
      status: { $in: [PAYOUT_STATUS.PENDING, PAYOUT_STATUS.PROCESSING] },
    },
    null,
    { session },
  );
  if (!payout) return { mode: null, reducedBy: 0, payout: null };

  const current = roundCurrency(payout.amount);
  if (wanted >= current - 0.005) {
    const cancelled = await cancelPendingPayoutForOrder(orderId, payoutType, {
      remarks: remarks || "Payout cancelled due to return.",
      session,
    });
    return { mode: cancelled ? "cancelled" : null, reducedBy: cancelled ? current : 0, payout: cancelled };
  }

  const ownerType = payoutTypeToOwnerType(payout.payoutType);
  const wallet = await getOrCreateWallet(ownerType, payout.beneficiaryId, { session });
  wallet.pendingBalance = roundCurrency(Math.max((wallet.pendingBalance || 0) - wanted, 0));
  wallet.totalCredited = roundCurrency(Math.max((wallet.totalCredited || 0) - wanted, 0));
  await wallet.save({ session });

  payout.amount = roundCurrency(current - wanted);
  payout.metadata = {
    ...(payout.metadata || {}),
    returnReducedBy: roundCurrency((payout.metadata?.returnReducedBy || 0) + wanted),
  };
  payout.remarks = remarks || "Payout reduced due to a return.";
  if (typeof payout.markModified === "function") payout.markModified("metadata");
  await payout.save({ session });

  await createLedgerEntry(
    {
      orderId,
      payoutId: payout._id,
      walletId: wallet._id,
      actorType: ownerType,
      actorId: payout.beneficiaryId,
      type: LEDGER_TRANSACTION_TYPE.PAYOUT_REDUCED,
      direction: LEDGER_DIRECTION.DEBIT,
      amount: wanted,
      description: `Pending ${payout.payoutType} payout reduced due to a return.`,
    },
    { session },
  );
  return { mode: "reduced", reducedBy: wanted, payout };
}

export const bulkProcessPayouts = async ({
  payoutIds = [],
  payoutType,
  limit = 50,
  adminId = null,
  remarks = "",
} = {}) => {
  let targets = payoutIds;
  if (!Array.isArray(targets) || targets.length === 0) {
    const query = {
      status: { $in: [PAYOUT_STATUS.PENDING, PAYOUT_STATUS.PROCESSING] },
    };
    if (payoutType) query.payoutType = payoutType;
    // Payouts still inside the return window are released by the return-window job, not here. Leaving them
    // out keeps them from filling the whole batch and starving everyone else's payouts.
    const held = await Order.find({ "settlementStatus.sellerPayout": "HOLD" }).select("_id").lean();
    // (Only the SELLER payout of such an order is held; the rider's payout for the same order is not.)
    if (held.length) {
      query.$or = [{ payoutType: { $ne: PAYOUT_TYPE.SELLER } }, { relatedOrderIds: { $nin: held.map((o) => o._id) } }];
    }
    // Payouts that failed last time (for example the platform balance was too low) go to the back of the line.
    const list = await Payout.find(query)
      .sort({ "metadata.lastFailedAt": 1, createdAt: 1 })
      .limit(Math.max(Math.min(Number(limit) || 50, 200), 1))
      .select("_id")
      .lean();
    targets = list.map((row) => String(row._id));
  }

  const results = [];
  for (const id of targets) {
    try {
      // Seller payouts on return-window HOLD are released only by
      // returnWindowReleaseJob or cancelled by the return flow; paying them here
      // would leave nothing to cancel if the customer later returns the order.
      const target = await Payout.findById(id).select("payoutType relatedOrderIds").lean();
      if (
        target?.payoutType === PAYOUT_TYPE.SELLER &&
        (await Order.exists({
          _id: { $in: target.relatedOrderIds || [] },
          "settlementStatus.sellerPayout": "HOLD",
        }))
      ) {
        results.push({
          payoutId: String(id),
          status: "SKIPPED",
          reason: "Seller payout is on hold until the return window closes",
        });
        continue;
      }

      const payout = await processPayout(id, { remarks, adminId });
      results.push({
        payoutId: String(payout._id),
        status: "COMPLETED",
      });
    } catch (error) {
      await Payout.updateOne({ _id: id }, { $set: { "metadata.lastFailedAt": new Date() } }).catch(() => {});
      results.push({
        payoutId: String(id),
        status: "FAILED",
        reason: error.message,
      });
    }
  }

  return {
    total: results.length,
    completed: results.filter((row) => row.status === "COMPLETED").length,
    failed: results.filter((row) => row.status === "FAILED").length,
    skipped: results.filter((row) => row.status === "SKIPPED").length,
    results,
  };
}
