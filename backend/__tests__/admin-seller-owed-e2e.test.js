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

const { getSellerMoneyMap } = await import("../app/services/admin/sellerMoneyService.js");
const { getSellerWithdrawalsData } = await import("../app/services/admin/walletAdminService.js");
const { getActiveSellersData } = await import("../app/services/admin/sellerDirectoryService.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/**
 * Admin: how much do we still owe each seller, and is a money request fair?
 * The seller of the customer's test: two delivered orders of 900 each. One is released (return window closed) and
 * was withdrawn and settled (900); the other is still on hold (900).
 */
(RUN ? describe : describe.skip)("admin sees what each seller is owed - real DB", () => {
  let seller, other, customer;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `admin_seller_owed_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    customer = await User.create({ name: "Dipesh", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    const mk = (n, name) => Seller.create({ name, email: `s${n}_${s}@example.com`, phone: `9${n}000${s.slice(-5)}`, password: "Password@123", shopName: `${name} Store`, pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.71] } });
    seller = await mk(1, "Anushka");
    other = await mk(2, "Other");
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const deliveredOrder = (id, forSeller, payoutState) =>
    Order.create({
      orderId: id, customer: customer._id, seller: forSeller._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "I phone", quantity: 1, price: 1000 }],
      address: { name: "Dipesh", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "COD", paymentStatus: "COD_RECONCILED", status: "delivered", orderStatus: "delivered", workflowVersion: 2, workflowStatus: "DELIVERED", fulfillmentType: "LOCAL",
      paymentBreakdown: { productSubtotal: 1000, grossTotal: 1030, grandTotal: 1030, adminProductCommissionTotal: 100, sellerPayoutTotal: 900 },
      settlementStatus: { sellerPayout: payoutState },
    });
  const wallet = (forSeller, available, pending) =>
    Wallet.create({ ownerType: "SELLER", ownerId: forSeller._id, availableBalance: available, pendingBalance: pending, cashInHand: 0, totalCredited: available + pending, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
  const withdrawal = (forSeller, amount, status, ref) => Transaction.create({ user: forSeller._id, userModel: "Seller", type: "Withdrawal", amount: -amount, status, reference: ref });

  test("the customer's seller: 900 released and already paid, 900 still on hold -> owed now 900 (all on hold)", async () => {
    await deliveredOrder("ORD-O1", seller, "COMPLETED");
    await deliveredOrder("ORD-O2", seller, "HOLD");
    await wallet(seller, 0, 900);
    await withdrawal(seller, 900, "Settled", "WDR-1");
    const m = (await getSellerMoneyMap([seller._id])).get(String(seller._id));
    expect(m).toEqual({ withdrawable: 0, onHold: 900, owedNow: 900, withdrawn: 900, requested: 0, releasedTotal: 900, earnedTotal: 1800, exceedsReleased: false });
  });

  test("released money not yet withdrawn shows as withdrawable, and a waiting request is counted separately", async () => {
    await deliveredOrder("ORD-O3", seller, "COMPLETED");
    await deliveredOrder("ORD-O4", seller, "COMPLETED");
    await wallet(seller, 1300, 0); // 1800 released, 500 already asked for (taken out of the balance)
    await withdrawal(seller, 500, "Pending", "WDR-2");
    const m = (await getSellerMoneyMap([seller._id])).get(String(seller._id));
    expect(m).toMatchObject({ withdrawable: 1300, onHold: 0, owedNow: 1300, requested: 500, withdrawn: 0, releasedTotal: 1800, exceedsReleased: false });
  });

  test("a request for more than was ever released is flagged", async () => {
    await deliveredOrder("ORD-O5", seller, "COMPLETED"); // 900 released
    await deliveredOrder("ORD-O6", seller, "HOLD"); // 900 held: cannot be withdrawn yet
    await wallet(seller, 0, 900);
    await withdrawal(seller, 900, "Settled", "WDR-3");
    await withdrawal(seller, 400, "Pending", "WDR-4"); // 1300 > 900 released
    const m = (await getSellerMoneyMap([seller._id])).get(String(seller._id));
    expect(m.releasedTotal).toBe(900);
    expect(m.exceedsReleased).toBe(true);
  });

  test("cancelled orders and other sellers' money do not count", async () => {
    await deliveredOrder("ORD-O7", seller, "COMPLETED");
    await deliveredOrder("ORD-O8", other, "COMPLETED");
    await Order.create({
      orderId: "ORD-O9", customer: customer._id, seller: seller._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "x", quantity: 1, price: 1000 }],
      address: { name: "Dipesh", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "COD", status: "cancelled", orderStatus: "cancelled", workflowVersion: 2, workflowStatus: "CANCELLED",
      paymentBreakdown: { sellerPayoutTotal: 900 }, settlementStatus: { sellerPayout: "CANCELLED" },
    });
    const maps = await getSellerMoneyMap([seller._id, other._id]);
    expect(maps.get(String(seller._id)).earnedTotal).toBe(900);
    expect(maps.get(String(other._id)).earnedTotal).toBe(900);
  });

  test("a seller with nothing shows zeros", async () => {
    const m = (await getSellerMoneyMap([other._id])).get(String(other._id));
    expect(m).toEqual({ withdrawable: 0, onHold: 0, owedNow: 0, withdrawn: 0, requested: 0, releasedTotal: 0, earnedTotal: 0, exceedsReleased: false });
  });

  test("Money Requests: each seller request carries the seller's balance for the admin to check", async () => {
    await deliveredOrder("ORD-O10", seller, "COMPLETED");
    await wallet(seller, 400, 0);
    await withdrawal(seller, 500, "Pending", "WDR-5");
    const r = await getSellerWithdrawalsData({ page: 1, limit: 25, skip: 0, status: "Pending" });
    expect(r.items).toHaveLength(1);
    expect(r.items[0].sellerMoney).toMatchObject({ withdrawable: 400, requested: 500, releasedTotal: 900, exceedsReleased: false });
  });

  test("Active Sellers: every seller has what is owed to him", async () => {
    await deliveredOrder("ORD-O11", seller, "COMPLETED");
    await deliveredOrder("ORD-O12", seller, "HOLD");
    await wallet(seller, 900, 900);
    const r = await getActiveSellersData({ page: 1, limit: 25, skip: 0, sort: "orders_desc" });
    const row = r.items.find((i) => String(i.id) === String(seller._id));
    expect(row.money).toMatchObject({ withdrawable: 900, onHold: 900, owedNow: 1800 });
    const none = r.items.find((i) => String(i.id) === String(other._id));
    expect(none.money.owedNow).toBe(0);
  });
});
