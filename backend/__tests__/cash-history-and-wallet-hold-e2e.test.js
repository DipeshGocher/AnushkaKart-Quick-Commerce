import mongoose from "mongoose";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Wallet from "../app/models/wallet.js";
import Payout from "../app/models/payout.js";
import Transaction from "../app/models/transaction.js";
import Order from "../app/models/order.js";
import User from "../app/models/customer.js";
import Seller from "../app/models/seller.js";
import Delivery from "../app/models/delivery.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";

const { getAdminFinanceSummaryController } = await import("../app/controller/adminFinanceController.js");
const { getRiderCashDetailsData } = await import("../app/services/admin/cashService.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/**
 * The live test order was ONLINE: product 1000 + delivery 30. The rider earns the 30 (his delivery earning),
 * the seller's 900 is held for the return window, the admin keeps 100. Two admin screens showed it wrongly:
 *   - Collect Cash listed the rider's 30 delivery earning as "Cash Collected"
 *   - the Wallet said the seller "can claim" 900 while it was still on hold
 */
(RUN ? describe : describe.skip)("Collect Cash history + Wallet hold - real DB", () => {
  let seller, rider, customer;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `cashhold_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    customer = await User.create({ name: "Dipesh", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    seller = await Seller.create({ name: "S", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Shop", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.71] } });
    rider = await Delivery.create({ name: "Rider", phone: `92000${s.slice(-5)}`, password: "Password@123", isVerified: true, isActive: true });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const order = (id, over = {}) =>
    Order.create({
      orderId: id, customer: customer._id, seller: seller._id, deliveryBoy: rider._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "x", quantity: 1, price: 1000 }],
      address: { name: "D", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "ONLINE", paymentStatus: "PAID", status: "delivered", orderStatus: "delivered", workflowVersion: 2, workflowStatus: "DELIVERED", fulfillmentType: "LOCAL",
      pricing: { subtotal: 1000, deliveryFee: 30, total: 1030 },
      paymentBreakdown: { productSubtotal: 1000, deliveryFeeCharged: 30, grandTotal: 1030, adminProductCommissionTotal: 100, sellerPayoutTotal: 900, riderPayoutTotal: 30 },
      ...over,
    });
  const tx = (type, amount, orderDoc, extra = {}) =>
    Transaction.create({ user: rider._id, userModel: "Delivery", type, amount, status: "Settled", reference: `${type}-${Math.random()}`, ...(orderDoc ? { order: orderDoc._id } : {}), ...extra });
  const callSummary = async () => {
    let out;
    await getAdminFinanceSummaryController({}, { status() { return this; }, json(b) { out = b; return this; } });
    return out.result;
  };

  test("Collect Cash: the rider's delivery earning is NOT listed as cash collected", async () => {
    const o = await order("ORD-C1");
    await tx("Delivery Earning", 30, o); // what the live screen showed as "CASH COLLECTED +30"
    await tx("Withdrawal", -10, null);
    const r = await getRiderCashDetailsData(String(rider._id));
    expect(r.items).toHaveLength(0);
    expect(r.summary.currentCash).toBe(0);
  });

  test("Collect Cash: real cash collected and handed over are still listed, and the balance is right", async () => {
    const o = await order("ORD-C2", { paymentMode: "COD", paymentStatus: "CASH_COLLECTED" });
    await tx("Delivery Earning", 30, o);
    await tx("Cash Collection", 1030, o);
    await tx("Cash Settlement", -400, null);
    const r = await getRiderCashDetailsData(String(rider._id));
    expect(r.items.map((i) => i.type).sort()).toEqual(["Cash Collection", "Cash Settlement"]);
    expect(r.summary.currentCash).toBe(630); // 1030 collected - 400 handed over
  });

  test("Wallet: the seller's 900 is owed but shown as on hold; the rider's 30 and our 100 add up to 1030", async () => {
    const o = await order("ORD-W1", {
      settlementStatus: { sellerPayout: "HOLD" }, financeFlags: { sellerPayoutHeld: true, adminEarningCredited: true },
      platformEarning: { net: 100 },
    });
    await Wallet.create({ ownerType: "ADMIN", ownerId: null, availableBalance: 1030, pendingBalance: 0, cashInHand: 0, totalCredited: 1030, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    await Payout.create({ payoutType: "SELLER", beneficiaryModel: "Seller", beneficiaryId: seller._id, amount: 900, status: "PENDING", order: o._id });
    await Payout.create({ payoutType: "DELIVERY_PARTNER", beneficiaryModel: "Delivery", beneficiaryId: rider._id, amount: 30, status: "PENDING", order: o._id });

    const { overview } = await callSummary();
    expect(overview.platformHolds).toBe(1030);
    expect(overview.owedToSellers).toBe(900);
    expect(overview.sellerOnHold).toBe(900);
    expect(overview.owedToRiders).toBe(30);
    expect(overview.owedToPartners).toBe(930);
    expect(overview.ourEarning).toBe(100);
    expect(overview.owedToPartners + overview.ourEarning).toBe(overview.platformHolds); // 930 + 100 = 1030
  });

  test("Wallet: once the return window is over the seller's money is no longer 'on hold'", async () => {
    const o = await order("ORD-W2", { settlementStatus: { sellerPayout: "PENDING" }, financeFlags: { sellerPayoutHeld: false } });
    await Wallet.create({ ownerType: "ADMIN", ownerId: null, availableBalance: 1030, pendingBalance: 0, cashInHand: 0, totalCredited: 1030, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    await Payout.create({ payoutType: "SELLER", beneficiaryModel: "Seller", beneficiaryId: seller._id, amount: 900, status: "PENDING", order: o._id });
    const { overview } = await callSummary();
    expect(overview.owedToSellers).toBe(900);
    expect(overview.sellerOnHold).toBe(0);
  });

  test("Wallet: on-hold money of a cancelled or returned order is not counted", async () => {
    await order("ORD-W3", { status: "cancelled", orderStatus: "cancelled", workflowStatus: "CANCELLED", settlementStatus: { sellerPayout: "HOLD" } });
    const { overview } = await callSummary();
    expect(overview.sellerOnHold).toBe(0);
  });
});
