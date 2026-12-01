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
import Delivery from "../app/models/delivery.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "arrive-after-packed-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: orderRoutes } = await import("../app/routes/orderRoutes.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/**
 * The seller presses Packed while the rider is still on the way. The rider must still be able to press
 * "Arrived at store" and then "Picked up". (Customer's report: the rider's button did nothing after the seller packed.)
 */
(RUN ? describe : describe.skip)("rider arrives at the store after the seller has already packed - real DB", () => {
  let customer, seller, rider;
  const app = express();
  app.use(express.json());
  app.use("/api/orders", orderRoutes);
  const tok = (id, role) => `Bearer ${jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: "1h" })}`;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `arrive_packed_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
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
    rider = await Delivery.create({ name: "Ravi", phone: `92000${s.slice(-5)}`, password: "Password@123", isVerified: true, isActive: true });
    await Order.create({
      orderId: "ORD-ARR1", customer: customer._id, seller: seller._id, deliveryBoy: rider._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "x", quantity: 1, price: 1000 }],
      address: { name: "Dipesh", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "COD", paymentStatus: "CREATED", status: "confirmed", orderStatus: "confirmed", workflowVersion: 2,
      workflowStatus: "DELIVERY_ASSIGNED", fulfillmentType: "LOCAL", deliveryRiderStep: 1,
    });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const sellerPacks = () => request(app).put("/api/orders/status/ORD-ARR1").set("Authorization", tok(seller._id, "seller")).send({ status: "packed" });
  const riderArrives = (body = { lat: 22.71, lng: 75.87 }) => request(app).post("/api/orders/workflow/ORD-ARR1/pickup/ready").set("Authorization", tok(rider._id, "delivery")).send(body);
  const reload = () => Order.findOne({ orderId: "ORD-ARR1" }).lean();

  test("the seller can mark it packed while the rider is still on the way (it stays a flag)", async () => {
    const res = await sellerPacks();
    expect(res.status).toBe(200);
    const o = await reload();
    expect(o.status).toBe("packed");
    expect(o.pickupReadyAt).toBeTruthy();
    expect(o.workflowStatus).toBe("DELIVERY_ASSIGNED");
  });

  test("then the rider presses Arrived at store: it works", async () => {
    await sellerPacks();
    const res = await riderArrives();
    expect(res.status).toBe(200);
    const o = await reload();
    expect(o.workflowStatus).toBe("PICKUP_READY");
    expect(o.deliveryRiderStep).toBe(2);
  });

  test("the rider presses Arrived at store first, then the seller packs: also fine", async () => {
    expect((await riderArrives()).status).toBe(200);
    expect((await sellerPacks()).status).toBe(200);
    const o = await reload();
    expect(o.workflowStatus).toBe("PICKUP_READY");
  });

  test("pressing Arrived twice is a clear 409, not a silent failure", async () => {
    await riderArrives();
    const res = await riderArrives();
    expect(res.status).toBe(409);
    expect(res.body.message).toBeTruthy();
  });
});
