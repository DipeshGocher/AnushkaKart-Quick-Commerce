import mongoose from "mongoose";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Wallet from "../app/models/wallet.js";
import Order from "../app/models/order.js";
import Payout from "../app/models/payout.js";
import Transaction from "../app/models/transaction.js";
import User from "../app/models/customer.js";
import Seller from "../app/models/seller.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";

const { processPayout } = await import("../app/services/finance/payoutService.js");
const { getSellerEarnings } = await import("../app/controller/sellerStatsController.js");
const { isSellerPayoutHeld } = await import("../app/services/finance/payoutHold.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

describe("isSellerPayoutHeld: the payout state is the truth, the 'held' mirror only counts while unfinished", () => {
  it.each([
    [{ settlementStatus: { sellerPayout: "HOLD" } }, true],
    [{ settlementStatus: { sellerPayout: "HOLD" }, financeFlags: { sellerPayoutHeld: false } }, true],
    [{ settlementStatus: { sellerPayout: "COMPLETED" }, financeFlags: { sellerPayoutHeld: true } }, false], // the old leftover
    [{ settlementStatus: { sellerPayout: "CANCELLED" }, financeFlags: { sellerPayoutHeld: true } }, false],
    [{ settlementStatus: { sellerPayout: "NOT_APPLICABLE" }, financeFlags: { sellerPayoutHeld: true } }, false],
    [{ settlementStatus: { sellerPayout: "PENDING" }, financeFlags: { sellerPayoutHeld: true } }, true],
    [{ settlementStatus: { sellerPayout: "PENDING" }, financeFlags: { sellerPayoutHeld: false } }, false],
    [{ financeFlags: { sellerPayoutHeld: true } }, true],
    [{}, false],
    [undefined, false],
  ])("%j -> %s", (order, expected) => {
    expect(isSellerPayoutHeld(order)).toBe(expected);
  });
});

/**
 * When the return window closes, the payout is released: the seller's money moves from "on hold" to "available".
 * Everything that tells the seller about it must agree (Earnings rows, Money Request balances, the order itself).
 */
(RUN ? describe : describe.skip)("releasing a held seller payout updates every screen's source - real DB", () => {
  let seller, customer;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `payout_release_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    customer = await User.create({ name: "Dipesh", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    seller = await Seller.create({ name: "S", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Anushka Store", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.71] } });
    // the platform holds the money the payout is paid from
    await Wallet.create({ ownerType: "ADMIN", ownerId: null, availableBalance: 5000, pendingBalance: 0, cashInHand: 0, totalCredited: 5000, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    await Wallet.create({ ownerType: "SELLER", ownerId: seller._id, availableBalance: 0, pendingBalance: 1800, cashInHand: 0, totalCredited: 1800, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const heldCodOrder = async (id) => {
    const order = await Order.create({
      orderId: id, customer: customer._id, seller: seller._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "I phone", quantity: 1, price: 1000 }],
      address: { name: "Dipesh", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "COD", paymentStatus: "COD_RECONCILED", status: "delivered", orderStatus: "delivered", workflowVersion: 2,
      workflowStatus: "DELIVERED", fulfillmentType: "LOCAL",
      paymentBreakdown: { productSubtotal: 1000, deliveryFeeCharged: 30, grossTotal: 1030, grandTotal: 1030, adminProductCommissionTotal: 100, sellerPayoutTotal: 900 },
      financeFlags: { sellerPayoutHeld: true, sellerPayoutQueued: true, deliveredSettlementApplied: true },
      settlementStatus: { sellerPayout: "HOLD" },
    });
    const payout = await Payout.create({ payoutType: "SELLER", beneficiaryId: seller._id, amount: 900, status: "PENDING", relatedOrderIds: [order._id], metadata: { orderId: id } });
    await Transaction.create({ user: seller._id, userModel: "Seller", type: "Order Payment", amount: 900, status: "Settled", reference: `TX-${id}`, order: order._id });
    return { order, payout };
  };
  const callEarnings = async () => {
    let out;
    await getSellerEarnings({ user: { id: String(seller._id) } }, { status() { return this; }, json(b) { out = b; return this; } });
    return out.result;
  };

  test("releasing one of two held COD orders: the released one is Moved to Balance, the other stays On Hold", async () => {
    const one = await heldCodOrder("ORD-REL1");
    await heldCodOrder("ORD-REL2");

    await processPayout(one.payout._id);

    const o = await Order.findById(one.order._id).lean();
    expect(o.settlementStatus.sellerPayout).toBe("COMPLETED");
    expect(o.financeFlags.sellerPayoutHeld).toBe(false); // the mirror is cleared together with the state

    const r = await callEarnings();
    // Money Request page: 900 can be withdrawn, 900 is still held
    expect(r.balances.availableBalance).toBe(900);
    expect(r.balances.onHoldBalance).toBe(900);
    // Earnings rows say the same thing (this was the mismatch: both rows said On Hold)
    const byId = Object.fromEntries(r.ledger.filter((t) => t.type === "Order Payment").map((t) => [t.id, t.status]));
    expect(byId["TX-ORD-REL1"]).toBe("Settled");
    expect(byId["TX-ORD-REL2"]).toBe("On Hold");
  });

  test("after the seller withdraws and the admin settles it, the older order's row says Sent to Bank (not 'not sent yet')", async () => {
    const one = await heldCodOrder("ORD-REL4");
    const two = await heldCodOrder("ORD-REL5");
    await processPayout(one.payout._id);
    await processPayout(two.payout._id);
    // both orders are in the balance (1800); the seller withdraws 900 and the admin settles it
    await Transaction.create({ user: seller._id, userModel: "Seller", type: "Withdrawal", amount: -900, status: "Settled", reference: "WDR-1" });
    await Wallet.updateOne({ ownerType: "SELLER", ownerId: seller._id }, { $set: { availableBalance: 900 } });

    const r = await callEarnings();
    const rows = Object.fromEntries(r.ledger.filter((t) => t.type === "Order Payment").map((t) => [t.id, t]));
    expect(rows["TX-ORD-REL4"]).toMatchObject({ status: "Settled", bankState: "sent", paidToBank: 900 });
    expect(rows["TX-ORD-REL5"]).toMatchObject({ status: "Settled", bankState: "balance", paidToBank: 0 });
    expect(r.balances.availableBalance).toBe(900); // the second order's 900 is still withdrawable
  });

  test("a held order is never paid by the batch while it is still on hold (unchanged)", async () => {
    const one = await heldCodOrder("ORD-REL3");
    const o = await Order.findById(one.order._id).lean();
    expect(isSellerPayoutHeld(o)).toBe(true);
    const wallet = await Wallet.findOne({ ownerType: "SELLER", ownerId: seller._id }).lean();
    expect(wallet.availableBalance).toBe(0);
  });
});
