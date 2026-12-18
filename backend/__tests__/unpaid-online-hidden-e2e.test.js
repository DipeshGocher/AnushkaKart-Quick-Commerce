import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Order from "../app/models/order.js";
import Seller from "../app/models/seller.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "unpaid-online-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");

jest.setTimeout(120000);

/**
 * REAL MongoDB test: an ONLINE order whose payment was never made (customer left Razorpay) is not an order for the
 * admin or the seller. Runs only with RUN_E2E_TESTS=true and MONGO_URI_E2E (a throw-away local mongod; never MONGO_URI).
 */
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("Unpaid online orders are hidden from admin and seller - real DB", () => {
  let app;
  let seller;
  const ids = {};
  let seq = 0;

  const adminAuth = () => `Bearer ${jwt.sign({ id: String(new mongoose.Types.ObjectId()), role: "admin" }, process.env.JWT_SECRET, { expiresIn: "2h" })}`;
  const sellerAuth = () => `Bearer ${jwt.sign({ id: String(seller._id), role: "seller" }, process.env.JWT_SECRET, { expiresIn: "2h" })}`;

  async function mk(label, over = {}) {
    seq += 1;
    const o = await Order.create({
      orderId: `ORD-UO-${Date.now()}-${seq}`,
      customer: new mongoose.Types.ObjectId(),
      seller: seller._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: label, quantity: 1, price: 100 }],
      address: { name: "R", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "COD",
      status: "pending",
      orderStatus: "pending",
      workflowVersion: 2,
      workflowStatus: "SELLER_PENDING",
      ...over,
    });
    ids[label] = o.orderId;
    return o;
  }
  const labels = (orderIds) => Object.keys(ids).filter((k) => orderIds.includes(ids[k])).sort();
  const list = async (auth, status) => {
    const res = await request(app).get("/api/orders/seller-orders").query({ status, limit: 100 }).set("Authorization", auth);
    expect(res.status).toBe(200);
    return { labels: labels(res.body.result.items.map((o) => o.orderId)), summary: res.body.result.summary };
  };

  beforeAll(async () => {
    app = express();
    app.use(express.json({ limit: "2mb" }));
    setupRoutes(app);
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `unpaid_online_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    for (const k of Object.keys(ids)) delete ids[k];
    seller = await Seller.create({
      name: "S", email: `s_${Date.now()}@example.com`, phone: `91${String(Date.now()).slice(-8)}`, password: "Password@123",
      shopName: "Shop", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved",
      location: { type: "Point", coordinates: [75.87, 22.71] },
    });
    await mk("online-unpaid", { paymentMode: "ONLINE", paymentStatus: "CREATED" });
    await mk("online-failed", { paymentMode: "ONLINE", paymentStatus: "FAILED" });
    await mk("online-unpaid-expired", { paymentMode: "ONLINE", paymentStatus: "CREATED", status: "cancelled", orderStatus: "cancelled" });
    await mk("online-paid", { paymentMode: "ONLINE", paymentStatus: "PAID" });
    await mk("cod", { paymentMode: "COD", paymentStatus: "PENDING_CASH_COLLECTION" });
  });

  test("admin Active > New shows only the paid online order and COD", async () => {
    const r = await list(adminAuth(), "pending");
    expect(r.labels).toEqual(["cod", "online-paid"]);
  });

  test("admin Active and Completed lists never show the unpaid online orders", async () => {
    expect((await list(adminAuth(), "active")).labels).toEqual(["cod", "online-paid"]);
    expect((await list(adminAuth(), "completed")).labels).toEqual([]);
    expect((await list(adminAuth(), "all")).labels).toEqual(["cod", "online-paid"]);
  });

  test("the seller does not see them either", async () => {
    expect((await list(sellerAuth(), "pending")).labels).toEqual(["cod", "online-paid"]);
    expect((await list(sellerAuth(), "all")).labels).toEqual(["cod", "online-paid"]);
  });

  test("totals ignore unpaid online orders", async () => {
    const r = await list(adminAuth(), "all");
    expect(r.summary.totalOrders).toBe(2);
    expect(r.summary.pending).toBe(2);
  });

  test("once the payment is done the order appears", async () => {
    await Order.updateOne({ orderId: ids["online-unpaid"] }, { $set: { paymentStatus: "PAID" } });
    expect((await list(adminAuth(), "pending")).labels).toEqual(["cod", "online-paid", "online-unpaid"]);
    expect((await list(sellerAuth(), "pending")).labels).toEqual(["cod", "online-paid", "online-unpaid"]);
  });

  test("admin sidebar counters do not count unpaid online orders", async () => {
    const res = await request(app).get("/api/orders/admin-nav-counts").set("Authorization", adminAuth());
    expect(res.status).toBe(200);
    expect(res.body.result.newOrders).toBe(2);
    expect(res.body.result.activeOrders).toBe(2);
  });
});
