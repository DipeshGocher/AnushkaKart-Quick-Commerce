import mongoose from "mongoose";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Order from "../app/models/order.js";
import User from "../app/models/customer.js";
import Seller from "../app/models/seller.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "pending-48h-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { sellerAcceptAtomic, processSellerTimeoutJob } = await import("../app/services/orderWorkflowService.js");
const { default: orderRoutes } = await import("../app/routes/orderRoutes.js");
const { DEFAULT_SELLER_AUTO_CANCEL_MS } = await import("../app/constants/orderWorkflow.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/**
 * A new order must be answered in 5 minutes (popup + "late"), but it is NOT cancelled then: it stays Pending and the
 * seller or the admin can still confirm it. Only after 48 hours without an answer does the system cancel it.
 */
(RUN ? describe : describe.skip)("seller pending order: stays open for 48 hours - real DB", () => {
  let customer, seller;
  const app = express();
  app.use(express.json());
  app.use("/api/orders", orderRoutes);
  const adminToken = () => `Bearer ${jwt.sign({ id: "64b000000000000000000001", role: "admin" }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `pending48_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    customer = await User.create({ name: "Dipesh", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    seller = await Seller.create({
      name: "Seller", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Anushka Store",
      address: "12 MG Road", locality: "Palasia", city: "Indore", state: "Madhya Pradesh", pincode: "452001",
      isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.71] },
    });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  // `askedMinutesAgo`: how long ago the order reached the seller. New orders get the 48 h limit; `legacy` has none.
  const makePending = (orderId, askedMinutesAgo, { legacy = false } = {}) => {
    const askedAt = Date.now() - askedMinutesAgo * MIN;
    return Order.create({
      orderId, customer: customer._id, seller: seller._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "x", quantity: 1, price: 1000 }],
      address: { name: "Dipesh", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "COD", paymentStatus: "CREATED", status: "pending", orderStatus: "pending", workflowVersion: 2,
      workflowStatus: "SELLER_PENDING", fulfillmentType: "LOCAL",
      sellerPendingExpiresAt: new Date(askedAt + 5 * MIN),
      ...(legacy ? {} : { sellerAutoCancelAt: new Date(askedAt + DEFAULT_SELLER_AUTO_CANCEL_MS()) }),
    });
  };
  const reload = (orderId) => Order.findOne({ orderId }).lean();

  test("the limit is 48 hours by default", () => {
    expect(DEFAULT_SELLER_AUTO_CANCEL_MS()).toBe(48 * HOUR);
  });

  test("5 minutes pass: the order is NOT cancelled, it stays Pending", async () => {
    await makePending("ORD-LATE1", 10);
    await processSellerTimeoutJob({ orderId: "ORD-LATE1" });
    const o = await reload("ORD-LATE1");
    expect(o.workflowStatus).toBe("SELLER_PENDING");
    expect(o.status).toBe("pending");
  });

  test("the seller can still confirm it hours later (it moves on to rider search)", async () => {
    await makePending("ORD-LATE2", 6 * 60);
    const updated = await sellerAcceptAtomic(String(seller._id), "ORD-LATE2");
    expect(updated.workflowStatus).toBe("DELIVERY_SEARCH");
    const o = await reload("ORD-LATE2");
    expect(o.workflowStatus).toBe("DELIVERY_SEARCH");
    expect(o.sellerAcceptedAt).toBeTruthy();
  });

  test("another seller cannot confirm it", async () => {
    await makePending("ORD-LATE3", 30);
    await expect(sellerAcceptAtomic(String(new mongoose.Types.ObjectId()), "ORD-LATE3")).rejects.toMatchObject({ statusCode: 409 });
    expect((await reload("ORD-LATE3")).workflowStatus).toBe("SELLER_PENDING");
  });

  test("admin can confirm it for the seller from the status dropdown, and it really moves on", async () => {
    await makePending("ORD-LATE4", 3 * 60);
    const res = await request(app).put("/api/orders/status/ORD-LATE4").set("Authorization", adminToken()).send({ status: "confirmed" });
    expect(res.status).toBe(200);
    const o = await reload("ORD-LATE4");
    expect(o.workflowStatus).toBe("DELIVERY_SEARCH"); // not just a changed label
    expect(o.status).not.toBe("pending");
    expect(o.deliverySearchMeta?.attempt).toBe(1);
  });

  test("47 hours without an answer: still Pending, still confirmable", async () => {
    await makePending("ORD-LATE5", 47 * 60);
    await processSellerTimeoutJob({ orderId: "ORD-LATE5" });
    expect((await reload("ORD-LATE5")).workflowStatus).toBe("SELLER_PENDING");
    const updated = await sellerAcceptAtomic(String(seller._id), "ORD-LATE5");
    expect(updated.workflowStatus).toBe("DELIVERY_SEARCH");
  });

  test("48 hours without an answer: the system cancels it", async () => {
    await makePending("ORD-LATE6", 49 * 60);
    await processSellerTimeoutJob({ orderId: "ORD-LATE6" });
    const o = await reload("ORD-LATE6");
    expect(o.workflowStatus).toBe("CANCELLED");
    expect(o.status).toBe("cancelled");
    expect(o.cancelledBy).toBe("system");
  });

  test("after the 48 hours nobody can confirm it any more (seller or admin)", async () => {
    await makePending("ORD-LATE7", 49 * 60);
    await expect(sellerAcceptAtomic(String(seller._id), "ORD-LATE7")).rejects.toMatchObject({ statusCode: 409 });
    await expect(sellerAcceptAtomic(null, "ORD-LATE7", { byAdmin: true })).rejects.toMatchObject({ statusCode: 409 });
    expect((await reload("ORD-LATE7")).workflowStatus).toBe("SELLER_PENDING");
  });

  test("an order made before this change (no 48 h limit saved) keeps the old 5-minute rule", async () => {
    await makePending("ORD-OLD1", 10, { legacy: true });
    await expect(sellerAcceptAtomic(String(seller._id), "ORD-OLD1")).rejects.toMatchObject({ statusCode: 409 });
    await processSellerTimeoutJob({ orderId: "ORD-OLD1" });
    expect((await reload("ORD-OLD1")).workflowStatus).toBe("CANCELLED");
  });

  test("an old order still inside its 5 minutes can be confirmed as before", async () => {
    await makePending("ORD-OLD2", 2, { legacy: true });
    const updated = await sellerAcceptAtomic(String(seller._id), "ORD-OLD2");
    expect(updated.workflowStatus).toBe("DELIVERY_SEARCH");
  });
});
