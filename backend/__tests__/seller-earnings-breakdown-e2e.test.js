import mongoose from "mongoose";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Wallet from "../app/models/wallet.js";
import Transaction from "../app/models/transaction.js";
import Order from "../app/models/order.js";
import User from "../app/models/customer.js";
import Seller from "../app/models/seller.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";

const { fetchSellerOrdersPage } = await import("../app/services/orderQueryService.js");
const { getSellerEarnings } = await import("../app/controller/sellerStatsController.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/**
 * The seller's numbers for one real-looking order:
 *   product 1000 + delivery 30 = the customer pays 1030
 *   the admin keeps 10% commission (100), the seller gets 900, the 30 delivery fee is the platform's.
 * The seller Orders page, Earnings page and Dashboard must all say 900 (never 1030), and the
 * Earnings page must not call money "Settled" while it is still on hold.
 */
(RUN ? describe : describe.skip)("seller earnings: 1000 product + 30 delivery -> seller gets 900 - real DB", () => {
  let seller, customer;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `seller_earn_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    customer = await User.create({ name: "Dipesh", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    seller = await Seller.create({ name: "S", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Anushka Store", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.71] } });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const makeOrder = async ({ id, status = "delivered", held = true, product = 1000, delivery = 30, commission = 100 } = {}) => {
    const total = product + delivery;
    const order = await Order.create({
      orderId: id, customer: customer._id, seller: seller._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "I phone 18 pro max", quantity: 1, price: product }],
      address: { name: "Dipesh", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "ONLINE", paymentStatus: "PAID", status, orderStatus: status, workflowVersion: 2,
      workflowStatus: status === "delivered" ? "DELIVERED" : "CANCELLED", fulfillmentType: "LOCAL",
      pricing: { subtotal: product, deliveryFee: delivery, total },
      paymentBreakdown: {
        productSubtotal: product, deliveryFeeCharged: delivery, handlingFeeCharged: 0,
        grossTotal: total, grandTotal: total,
        adminProductCommissionTotal: commission, sellerPayoutTotal: product - commission,
      },
      financeFlags: { sellerPayoutHeld: held },
      settlementStatus: { sellerPayout: held ? "HOLD" : "PENDING" },
    });
    await Transaction.create({ user: seller._id, userModel: "Seller", type: "Order Payment", amount: product - commission, status: "Settled", reference: `TX-${id}`, order: order._id });
    return order;
  };

  const sellerPage = (role = "seller") =>
    fetchSellerOrdersPage({ role, userId: seller._id, statusParam: "all", sort: "newest", skip: 0, limit: 20 });
  const callEarnings = async () => {
    let out;
    await getSellerEarnings({ user: { id: String(seller._id) } }, { status() { return this; }, json(b) { out = b; return this; } });
    return out.result;
  };

  test("Orders page: seller earning is 900, the customer total (1030) stays the platform's number", async () => {
    await makeOrder({ id: "ORD-E1" });
    const { summary } = await sellerPage("seller");
    expect(summary.sellerEarning).toBe(900);
    expect(summary.totalAmount).toBe(1030); // what customers paid: admin's number, unchanged
    expect(summary.delivered).toBe(1);

    const adminView = await sellerPage("admin");
    expect(adminView.summary.totalAmount).toBe(1030);
    expect(adminView.summary.sellerEarning).toBe(900);
  });

  test("cancelled orders never count as earning", async () => {
    await makeOrder({ id: "ORD-E2" });
    await makeOrder({ id: "ORD-E3", status: "cancelled" });
    const { summary } = await sellerPage("seller");
    expect(summary.sellerEarning).toBe(900);
  });

  test("Earnings page: 900 total, on hold, row says On Hold (not Settled), nothing withdrawable yet", async () => {
    await makeOrder({ id: "ORD-E4", held: true });
    await Wallet.create({ ownerType: "SELLER", ownerId: seller._id, availableBalance: 0, pendingBalance: 900, cashInHand: 0, totalCredited: 900, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    const r = await callEarnings();
    expect(r.balances.totalRevenue).toBe(900);
    expect(r.balances.onHoldBalance).toBe(900);
    expect(r.balances.availableBalance).toBe(0);
    const row = r.ledger.find((t) => t.type === "Order Payment");
    expect(row.amount).toBe(900);
    expect(row.status).toBe("On Hold");
  });

  test("an order whose money already moved to the balance says Settled even if an old 'held' mirror was left on", async () => {
    // Real case (COD test): the payout was released (sellerPayout COMPLETED, money in the available balance) but the
    // older release code left financeFlags.sellerPayoutHeld = true, so the row kept saying "On Hold".
    const order = await makeOrder({ id: "ORD-E6", held: true });
    await Order.updateOne({ _id: order._id }, { $set: { "settlementStatus.sellerPayout": "COMPLETED" } });
    await Wallet.create({ ownerType: "SELLER", ownerId: seller._id, availableBalance: 900, pendingBalance: 0, cashInHand: 0, totalCredited: 900, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    const r = await callEarnings();
    expect(r.balances.availableBalance).toBe(900);
    expect(r.ledger.find((t) => t.type === "Order Payment").status).toBe("Settled");
  });

  test("the Earnings rows agree with the Money Request page: one order released, one still held", async () => {
    const released = await makeOrder({ id: "ORD-E7", held: true });
    await Order.updateOne({ _id: released._id }, { $set: { "settlementStatus.sellerPayout": "COMPLETED" } }); // stale mirror stays on
    await makeOrder({ id: "ORD-E8", held: true });
    await Wallet.create({ ownerType: "SELLER", ownerId: seller._id, availableBalance: 900, pendingBalance: 900, cashInHand: 0, totalCredited: 1800, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    const r = await callEarnings();
    expect(r.balances.availableBalance).toBe(900);
    expect(r.balances.onHoldBalance).toBe(900);
    const byId = Object.fromEntries(r.ledger.filter((t) => t.type === "Order Payment").map((t) => [t.id, t.status]));
    expect(byId["TX-ORD-E7"]).toBe("Settled");
    expect(byId["TX-ORD-E8"]).toBe("On Hold");
  });

  test("after the return window closes the row becomes Settled", async () => {
    await makeOrder({ id: "ORD-E5", held: false });
    await Wallet.create({ ownerType: "SELLER", ownerId: seller._id, availableBalance: 900, pendingBalance: 0, cashInHand: 0, totalCredited: 900, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    const r = await callEarnings();
    expect(r.balances.availableBalance).toBe(900);
    expect(r.balances.onHoldBalance).toBe(0);
    expect(r.ledger.find((t) => t.type === "Order Payment").status).toBe("Settled");
  });
});
