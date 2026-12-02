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
import Order from "../app/models/order.js";
import UtrClaim from "../app/models/utrClaim.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "utr-once-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");
const { UTR_USED_MESSAGE, UTR_SAME_ORDER_MESSAGE } = await import("../app/services/order/utrClaimService.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

const UTR = "402938491029";
const UTR2 = "512345678901";

/**
 * A payment reference number (UTR) can be used ONCE. The customer who types the same UTR again, on another order,
 * is told it is already used. This must hold whatever became of the first order, and when two requests race.
 */
(RUN ? describe : describe.skip)("a UTR can be used only once - real DB", () => {
  let alice, bob, seller, n = 0;
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  const tok = (id, role) => `Bearer ${jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: "2h" })}`;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `utr_once_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    alice = await User.create({ name: "Alice", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    bob = await User.create({ name: "Bob", phone: `90001${s.slice(-5)}`, role: "user", isVerified: true });
    seller = await Seller.create({ name: "S", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Store", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.71] } });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const makeOrder = (customer, over = {}) => {
    n += 1;
    return Order.create({
      orderId: `ORD-UTR${n}`, customer: customer._id, seller: seller._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "I phone", quantity: 1, price: 1000 }],
      address: { name: "X", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "UPI_QR", paymentStatus: "CREATED", status: "pending", orderStatus: "pending", workflowVersion: 2, workflowStatus: "CREATED",
      paymentBreakdown: { grandTotal: 1030, grossTotal: 1030 }, ...over,
    });
  };
  const submit = (order, utr, customer = alice) =>
    request(app).post(`/api/orders/${order.orderId}/payment/submit-utr`).set("Authorization", tok(customer._id, "user")).send({ utrNumber: utr });
  const reload = (order) => Order.findById(order._id).lean();

  test("the first order takes the UTR; a second order with the same UTR is told it is already used", async () => {
    const a = await makeOrder(alice);
    const b = await makeOrder(alice);
    expect((await submit(a, UTR)).status).toBe(200);
    const dup = await submit(b, UTR);
    expect(dup.status).toBe(400);
    expect(dup.body.message).toBe(UTR_USED_MESSAGE);
    expect(dup.body.message).toMatch(/already used/);
    expect((await reload(b)).utrNumber ?? null).toBeNull(); // nothing was saved on the second order
  });

  test("another customer cannot reuse it either", async () => {
    const a = await makeOrder(alice);
    const b = await makeOrder(bob);
    expect((await submit(a, UTR)).status).toBe(200);
    const dup = await submit(b, UTR, bob);
    expect(dup.status).toBe(400);
    expect(dup.body.message).toBe(UTR_USED_MESSAGE);
  });

  test("still used after the admin REJECTED the first order's payment", async () => {
    const a = await makeOrder(alice);
    const b = await makeOrder(bob);
    await submit(a, UTR);
    await Order.updateOne({ _id: a._id }, { $set: { paymentStatus: "REJECTED" } });
    expect((await submit(b, UTR, bob)).body.message).toBe(UTR_USED_MESSAGE);
  });

  test("still used after the first order was CANCELLED (and any money returned)", async () => {
    const a = await makeOrder(alice);
    const b = await makeOrder(bob);
    await submit(a, UTR);
    await Order.updateOne({ _id: a._id }, { $set: { status: "cancelled", orderStatus: "cancelled", workflowStatus: "CANCELLED", paymentStatus: "REFUNDED" } });
    expect((await submit(b, UTR, bob)).status).toBe(400);
  });

  test("still used after the first order was PAID and confirmed", async () => {
    const a = await makeOrder(alice);
    const b = await makeOrder(bob);
    await submit(a, UTR);
    await Order.updateOne({ _id: a._id }, { $set: { paymentStatus: "PAID" } });
    expect((await submit(b, UTR, bob)).status).toBe(400);
  });

  test("an order from before this rule (UTR on the order, no claim record) also blocks it", async () => {
    await makeOrder(bob, { utrNumber: UTR, paymentStatus: "REJECTED" });
    const b = await makeOrder(alice);
    const dup = await submit(b, UTR);
    expect(dup.status).toBe(400);
    expect(dup.body.message).toBe(UTR_USED_MESSAGE);
  });

  test("two requests at the same moment: exactly one gets the UTR", async () => {
    const a = await makeOrder(alice);
    const b = await makeOrder(bob);
    const [r1, r2] = await Promise.all([submit(a, UTR), submit(b, UTR, bob)]);
    const codes = [r1.status, r2.status].sort();
    expect(codes).toEqual([200, 400]);
    expect(await UtrClaim.countDocuments({ utr: UTR })).toBe(1);
    const owners = await Order.countDocuments({ utrNumber: UTR });
    expect(owners).toBe(1);
  });

  test("a double tap on the same order with the same UTR is fine (nothing changes)", async () => {
    const a = await makeOrder(alice);
    expect((await submit(a, UTR)).status).toBe(200);
    expect((await submit(a, UTR)).status).toBe(200);
    expect(await UtrClaim.countDocuments({ utr: UTR })).toBe(1);
  });

  test("after a rejection the customer must enter a DIFFERENT UTR: the same one again is refused with its own message", async () => {
    const a = await makeOrder(alice);
    await submit(a, UTR);
    await Order.updateOne({ _id: a._id }, { $set: { paymentStatus: "REJECTED" } });
    const again = await submit(a, UTR);
    expect(again.status).toBe(400);
    expect(again.body.message).toBe(UTR_SAME_ORDER_MESSAGE);
    // a new, correct UTR works
    expect((await submit(a, UTR2)).status).toBe(200);
    expect((await reload(a)).utrNumber).toBe(UTR2);
    // and the first, rejected UTR stays spent
    const c = await makeOrder(bob);
    expect((await submit(c, UTR, bob)).status).toBe(400);
  });

  test("orders of one checkout (several sellers, one payment) share the UTR, they are not 'another order'", async () => {
    const group = "CG-UTR-1";
    const a = await makeOrder(alice, { checkoutGroupId: group });
    const b = await makeOrder(alice, { checkoutGroupId: group });
    expect((await submit(a, UTR)).status).toBe(200);
    // the sibling got the UTR from the first call (the controller syncs the checkout); sending it again is a repeat, not a reuse
    expect((await submit(b, UTR)).status).toBe(200);
    expect(await UtrClaim.countDocuments({ utr: UTR })).toBe(1);
    // but an order of ANOTHER checkout cannot use it
    const other = await makeOrder(alice, { checkoutGroupId: "CG-UTR-2" });
    expect((await submit(other, UTR)).status).toBe(400);
  });

  test("a bad UTR format is still refused first and takes no claim", async () => {
    const a = await makeOrder(alice);
    expect((await submit(a, "123")).status).toBe(400);
    expect(await UtrClaim.countDocuments({})).toBe(0);
  });

  test("an order that cannot take a UTR any more does not burn the number", async () => {
    const a = await makeOrder(alice, { status: "cancelled", orderStatus: "cancelled", workflowStatus: "CANCELLED" });
    expect((await submit(a, UTR)).status).toBe(400);
    expect(await UtrClaim.countDocuments({ utr: UTR })).toBe(0);
    const b = await makeOrder(alice);
    expect((await submit(b, UTR)).status).toBe(200);
  });

  test("admin typing a UTR while approving cannot use one that belongs to another order", async () => {
    const a = await makeOrder(alice);
    await submit(a, UTR);
    const b = await makeOrder(bob, { paymentStatus: "AWAITING_VERIFICATION", utrNumber: UTR2 });
    const res = await request(app)
      .post(`/api/orders/${b.orderId}/payment/approve-upi`)
      .set("Authorization", tok(new mongoose.Types.ObjectId(), "admin"))
      .send({ utrNumber: UTR });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe(UTR_USED_MESSAGE);
    expect((await reload(b)).paymentStatus).not.toBe("PAID");
  });
});
