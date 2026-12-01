import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import User from "../app/models/customer.js";
import Seller from "../app/models/seller.js";
import Delivery from "../app/models/delivery.js";
import Order from "../app/models/order.js";
import Wallet from "../app/models/wallet.js";
import Transaction from "../app/models/transaction.js";
import Notification from "../app/models/notification.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "cash-approval-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");
const { settleRiderCashEntry, getRiderCashDetailsData } = await import("../app/services/admin/cashService.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/**
 * Customer's report: the rider pressed Submit in his app and the admin's Collect Cash page showed it as already
 * settled (cash in hand 0, "NO CASH TO SETTLE"), so the admin had no button to approve. A submitted handover must
 * WAIT for the admin; and the admin must not be able to clear a rider's cash that he never submitted.
 */
(RUN ? describe : describe.skip)("admin approves the cash a rider submitted - real DB", () => {
  let customer, seller, rider;
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  const tok = (id, role) => `Bearer ${jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: "2h" })}`;
  const adminTok = tok(new mongoose.Types.ObjectId(), "admin");

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `cash_approval_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    customer = await User.create({ name: "Dipesh", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    seller = await Seller.create({ name: "S", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Anushka Store", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.71] } });
    rider = await Delivery.create({ name: "Ravi", phone: `92000${s.slice(-5)}`, password: "Password@123", isVerified: true, isActive: true });
    await Wallet.create({ ownerType: "ADMIN", ownerId: null, availableBalance: 0, pendingBalance: 0, cashInHand: 0, totalCredited: 0, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    await Wallet.create({ ownerType: "DELIVERY_PARTNER", ownerId: rider._id, availableBalance: 0, pendingBalance: 0, cashInHand: 1000, totalCredited: 0, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    // one delivered COD order: the customer paid 1030 cash, the rider keeps his 30 and holds 1000 for the platform
    const order = await Order.create({
      orderId: "ORD-CASH1", customer: customer._id, seller: seller._id, deliveryBoy: rider._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "I phone", quantity: 1, price: 1000 }],
      address: { name: "Dipesh", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "COD", paymentStatus: "CASH_COLLECTED", status: "delivered", orderStatus: "delivered", workflowVersion: 2,
      workflowStatus: "DELIVERED", fulfillmentType: "LOCAL",
      paymentBreakdown: { productSubtotal: 1000, deliveryFeeCharged: 30, grossTotal: 1030, grandTotal: 1030, riderPayoutTotal: 30, codCollectedAmount: 1000, codRemittedAmount: 0, codPendingAmount: 1000 },
    });
    await Transaction.create({ user: rider._id, userModel: "Delivery", order: order._id, type: "Cash Collection", amount: 1000, status: "Settled", reference: "CASH-COL-ORD-CASH1" });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const riderSubmits = (amount) => request(app).post("/api/delivery/cod/pay").set("Authorization", tok(rider._id, "delivery")).send(amount ? { amount } : {});
  const admin = (method, url, body) => request(app)[method](`/api/admin${url}`).set("Authorization", adminTok).send(body || undefined);
  const cashRow = async () => {
    const res = await admin("get", "/delivery-cash");
    return (res.body.result.items || []).find((r) => String(r.id) === String(rider._id));
  };

  test("BEFORE the rider submits: the admin sees his cash, with nothing to approve, and cannot clear it", async () => {
    const row = await cashRow();
    expect(row.currentCash).toBe(1000);
    expect(row.pendingHandover).toBeNull();
    const res = await admin("post", "/settle-cash", { riderId: String(rider._id), amount: 1000, method: "Cash" });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/not submitted any cash/);
    expect((await Wallet.findOne({ ownerType: "ADMIN" }).lean()).availableBalance).toBe(0);
    expect((await cashRow()).currentCash).toBe(1000); // nothing happened
  });

  test("the rider submits: it WAITS for the admin (cash still in hand, nothing settled), with the amount and slip shown", async () => {
    expect((await riderSubmits()).status).toBeLessThan(300);
    const row = await cashRow();
    expect(row.currentCash).toBe(1000); // was 0 before the fix: the pending slip was counted as received
    expect(row.totalSettled).toBe(0);
    expect(row.lastSettlement).toBe("Never");
    expect(row.pendingHandover).toMatchObject({ amount: 1000 });
    expect(row.pendingHandover.reference).toMatch(/^DEP-\d{4}$/);
    // the admin's wallet has not moved
    expect((await Wallet.findOne({ ownerType: "ADMIN" }).lean()).availableBalance).toBe(0);

    const details = await getRiderCashDetailsData(String(rider._id));
    expect(details.summary.currentCash).toBe(1000);
    expect(details.summary.pendingHandover).toMatchObject({ amount: 1000 });
    const history = await admin("get", "/cash-history");
    expect(history.body.result.items[0].status).toBe("pending");
  });

  test("the admin approves: now it is settled, the wallet is credited once, the slip is closed", async () => {
    await riderSubmits();
    const res = await admin("post", "/settle-cash", { riderId: String(rider._id), amount: 1000, method: "Cash" });
    expect(res.status).toBe(201);
    const row = await cashRow();
    expect(row.currentCash).toBe(0);
    expect(row.totalSettled).toBe(1000);
    expect(row.pendingHandover).toBeNull();
    expect((await Wallet.findOne({ ownerType: "ADMIN" }).lean()).availableBalance).toBe(1000);
    expect((await Wallet.findOne({ ownerType: "DELIVERY_PARTNER", ownerId: rider._id }).lean()).cashInHand).toBe(0);
    const slips = await Transaction.find({ user: rider._id, type: "Cash Settlement" }).lean();
    expect(slips).toHaveLength(1);
    expect(slips[0].status).toBe("Settled");
    // a second press does nothing (no slip any more)
    const again = await admin("post", "/settle-cash", { riderId: String(rider._id), amount: 1000, method: "Cash" });
    expect(again.status).toBe(409);
    expect((await Wallet.findOne({ ownerType: "ADMIN" }).lean()).availableBalance).toBe(1000);
  });

  test("the admin cannot approve more than the rider submitted", async () => {
    await riderSubmits(400);
    const res = await admin("post", "/settle-cash", { riderId: String(rider._id), amount: 1000, method: "Cash" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/submitted ₹400/);
    expect((await Wallet.findOne({ ownerType: "ADMIN" }).lean()).availableBalance).toBe(0);
  });

  test("the admin approves less than submitted (the cash counted was short): only that is settled", async () => {
    await riderSubmits(1000);
    expect((await admin("post", "/settle-cash", { riderId: String(rider._id), amount: 700, method: "Cash" })).status).toBe(201);
    const row = await cashRow();
    expect(row.currentCash).toBe(300);
    expect(row.totalSettled).toBe(700);
  });

  test("the admin rejects the slip: nothing is credited, the cash stays with the rider, he is told and can submit again", async () => {
    await riderSubmits();
    const rej = await admin("post", "/reject-cash-handover", { riderId: String(rider._id), reason: "Cash did not arrive" });
    expect(rej.status).toBe(200);
    const row = await cashRow();
    expect(row.currentCash).toBe(1000);
    expect(row.totalSettled).toBe(0);
    expect(row.pendingHandover).toBeNull();
    expect((await Wallet.findOne({ ownerType: "ADMIN" }).lean()).availableBalance).toBe(0);
    const note = await Notification.findOne({ recipient: rider._id }).lean();
    expect(note.message).toMatch(/Cash did not arrive/);
    // the history shows it as rejected, never as settled
    const history = await admin("get", "/cash-history");
    expect(history.body.result.items[0].status).toBe("rejected");
    // he can submit again, and it is approved normally
    expect((await riderSubmits()).status).toBeLessThan(300);
    expect((await admin("post", "/settle-cash", { riderId: String(rider._id), amount: 1000, method: "Cash" })).status).toBe(201);
  });

  test("rejecting when nothing is waiting is a clear 409", async () => {
    const res = await admin("post", "/reject-cash-handover", { riderId: String(rider._id) });
    expect(res.status).toBe(409);
  });

  test("the service itself refuses to settle without a submission (not only the route)", async () => {
    await expect(settleRiderCashEntry({ riderId: String(rider._id), amount: 1000, method: "Cash" })).rejects.toMatchObject({ statusCode: 409 });
  });
});
