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
import Category from "../app/models/category.js";
import Product from "../app/models/product.js";
import Setting from "../app/models/setting.js";
import Order from "../app/models/order.js";
import OrderOtp from "../app/models/orderOtp.js";
import Transaction from "../app/models/transaction.js";
import LocalPincode from "../app/models/localPincode.js";
import Notification from "../app/models/notification.js";
import PushToken from "../app/modules/notifications/token.model.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
process.env.JWT_SECRET = process.env.JWT_SECRET || "order-notifications-secret";

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(),
  translateBatch: jest.fn(),
  translateObject: jest.fn(),
}));
// what would have gone to the phones
const pushes = [];
jest.unstable_mockModule("../app/modules/notifications/firebase.service.js", () => {
  const sendFCM = async (tokens, message) => {
    pushes.push({ tokens, ...message });
    return { successCount: tokens.length, failureCount: 0, responses: tokens.map(() => ({ success: true })) };
  };
  return { sendFCM, default: { sendFCM } };
});

const { default: setupRoutes } = await import("../app/routes/index.js");
const { invalidatePlatformRulesCache } = await import("../app/services/platformRulesService.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/**
 * Who is told on their phone at each step of an order, and that the message carries the order number.
 * Real routes and a real database; only Firebase (the last hop to the phone) is replaced.
 */
(RUN ? describe : describe.skip)("order notifications - real DB", () => {
  let app, customer, seller, rider, product, previousEnv;

  const token = (id, role) => `Bearer ${jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: "2h" })}`;
  const adminToken = token(new mongoose.Types.ObjectId(), "admin");
  const address = { type: "Home", name: "C", address: "RNT Marg, Indore", city: "Indore", pincode: "452001", phone: "9999999999", location: { lat: 22.72, lng: 75.88 } };
  const door = { lat: 22.72, lng: 75.88 };

  beforeAll(async () => {
    // outside "test" the server really sends its notifications
    previousEnv = process.env.NODE_ENV;
    app = express();
    app.use(express.json({ limit: "5mb" }));
    setupRoutes(app);
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `order_notify_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
    process.env.NODE_ENV = "development";

    const s = `${Date.now()}`;
    customer = await User.create({ name: "Customer", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    seller = await Seller.create({
      name: "Seller", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Mart",
      pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.717] },
    });
    rider = await Delivery.create({ name: "Ravi", phone: `92000${s.slice(-5)}`, password: "Password@123", isVerified: true, isActive: true, isOnline: true, location: { type: "Point", coordinates: [75.87, 22.717] } });
    await LocalPincode.create({ pincode: "452001", city: "Indore", isActive: true });
    const header = await Category.create({ name: `H ${s}`, slug: `h-${s}`, type: "header", adminCommissionType: "percentage", adminCommissionValue: 10, handlingFeeType: "fixed", handlingFeeValue: 0, status: "active" });
    const category = await Category.create({ name: `C ${s}`, slug: `c-${s}`, type: "category", parentId: header._id, status: "active" });
    const sub = await Category.create({ name: `S ${s}`, slug: `s-${s}`, type: "subcategory", parentId: category._id, status: "active" });
    product = await Product.create({ name: "Speaker", slug: `speaker-${s}`, sku: `SKU-${s}`, description: "x", price: 100, salePrice: 100, stock: 500, headerId: header._id, categoryId: category._id, subcategoryId: sub._id, sellerId: seller._id, status: "active" });
    await Setting.create({
      deliveryPricingMode: "distance_based", pricingMode: "distance_based", customerBaseDeliveryFee: 30, riderBasePayout: 30, baseDeliveryCharge: 30,
      baseDistanceCapacityKm: 0.5, incrementalKmSurcharge: 10, deliveryPartnerRatePerKm: 5, fleetCommissionRatePerKm: 5, fixedDeliveryFee: 30,
      customerPricingType: "fixed", customerFixedCharge: 50, riderEarningType: "fixed", riderFixedEarning: 40,
      handlingFeeStrategy: "highest_category_fee", codEnabled: true, onlineEnabled: true,
    });
    invalidatePlatformRulesCache();
    for (const [userId, role, userModel] of [[customer._id, "customer", "User"], [seller._id, "seller", "Seller"], [rider._id, "delivery", "Delivery"]]) {
      await PushToken.create({ userId, role, userModel, token: `token-${role}`, platform: "app" });
    }
  });
  afterAll(async () => {
    process.env.NODE_ENV = previousEnv;
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });
  beforeEach(() => {
    pushes.length = 0;
  });

  // notifications are sent just after the request is answered
  const settle = async () => {
    let last = -1;
    for (let i = 0; i < 40; i += 1) {
      await new Promise((r) => setTimeout(r, 150));
      if (pushes.length === last && i > 4) return;
      last = pushes.length;
    }
  };
  const roleOf = (p) => p.tokens[0].replace("token-", "");
  const sentTo = (role, eventType) => pushes.filter((p) => roleOf(p) === role && p.data.eventType === eventType);
  const expectPush = (role, eventType, orderId, words) => {
    const got = sentTo(role, eventType);
    expect({ role, eventType, count: got.length }).toEqual({ role, eventType, count: 1 });
    expect(got[0].body).toContain(orderId);
    if (words) expect(`${got[0].title} ${got[0].body}`).toMatch(words);
  };

  const place = async () => {
    const res = await request(app).post("/api/orders").set("Authorization", token(customer._id, "user"))
      .send({ items: [{ product: String(product._id), quantity: 1, price: 100 }], address, paymentMode: "COD", timeSlot: "now" });
    expect(res.status).toBe(201);
    await settle();
    return res.body.result.order.orderId;
  };
  const sellerSets = async (orderId, status, who = token(seller._id, "seller")) => {
    const res = await request(app).put(`/api/orders/status/${orderId}`).set("Authorization", who).send({ status });
    expect({ status: res.status, message: res.body.message }).toMatchObject({ status: 200 });
    await settle();
  };
  const riderDoes = async (method, url, body) => {
    const res = await request(app)[method](`/api/orders${url}`).set("Authorization", token(rider._id, "delivery")).send(body);
    expect({ url, status: res.status, message: res.body.message }).toMatchObject({ status: 200 });
    await settle();
  };

  test("a new order: the customer hears it is placed, the seller that there is a new order", async () => {
    const id = await place();
    expectPush("customer", "ORDER_PLACED", id, /placed/i);
    expectPush("seller", "NEW_ORDER", id, /new order/i);
  });

  test("accept, rider at the shop, picked up, at the door, delivered: each one is sent once, to the right app", async () => {
    const id = await place();

    pushes.length = 0;
    await sellerSets(id, "confirmed");
    expectPush("customer", "ORDER_CONFIRMED", id, /accepted/i);
    // the nearby rider is offered the order: one push, and ONE row in their list (it used to be two)
    expectPush("delivery", "NEW_DELIVERY_BROADCAST", id, /new delivery request/i);
    const offers = await Notification.find({ recipient: rider._id, "data.orderId": id }).lean();
    expect(offers).toHaveLength(1);
    expect(offers[0].type).toBe("order"); // the rider app reads offers by this type
    expect(offers[0].data.preview).toBeTruthy();
    expect(offers[0].data.deliverySearchExpiresAt).toBeTruthy();
    expect(sentTo("delivery", "NEW_DELIVERY_BROADCAST")[0].data.preview).toBeUndefined(); // addresses stay out of the push

    pushes.length = 0;
    await riderDoes("put", `/accept/${id}`, {});
    expectPush("delivery", "DELIVERY_ASSIGNED", id);

    pushes.length = 0;
    await sellerSets(id, "packed");
    expectPush("customer", "ORDER_PACKED", id, /packed/i);
    expectPush("delivery", "ORDER_READY", id);

    pushes.length = 0;
    await riderDoes("post", `/workflow/${id}/pickup/ready`, { lat: 22.717, lng: 75.87 });
    expectPush("seller", "RIDER_AT_STORE", id, /at your shop/i);

    pushes.length = 0;
    await riderDoes("post", `/workflow/${id}/pickup/confirm`, { lat: 22.717, lng: 75.87 });
    expectPush("customer", "OUT_FOR_DELIVERY", id, /on the way/i);

    pushes.length = 0;
    await riderDoes("post", `/workflow/${id}/otp/request`, door);
    expectPush("customer", "RIDER_ARRIVED_DOORSTEP", id, /doorstep/i);
    const otp = await OrderOtp.findOne({ orderId: id, type: "delivery", consumedAt: null }).select("+code").lean();
    // the code itself is never written in the message on the phone's lock screen
    expect(sentTo("customer", "RIDER_ARRIVED_DOORSTEP")[0].body.replace(id, "")).not.toContain(otp.code);

    pushes.length = 0;
    await riderDoes("post", `/workflow/${id}/otp/request`, door); // "send again"
    expect(sentTo("customer", "RIDER_ARRIVED_DOORSTEP")).toHaveLength(0);

    pushes.length = 0;
    const fresh = await OrderOtp.findOne({ orderId: id, type: "delivery", consumedAt: null }).select("+code").lean();
    await riderDoes("post", `/workflow/${id}/otp/verify`, { code: fresh.code });
    expectPush("customer", "ORDER_DELIVERED", id, /delivered/i);
    expectPush("seller", "ORDER_DELIVERED", id, /delivered/i);
    expectPush("delivery", "ORDER_DELIVERED", id, /delivered/i);

    // the rider hands the cash to the admin
    pushes.length = 0;
    const submit = await request(app).post("/api/delivery/cod/pay").set("Authorization", token(rider._id, "delivery")).send({});
    expect({ status: submit.status, message: submit.body.message }).toMatchObject({ status: 200 });
    const cash = await request(app).get("/api/admin/delivery-cash").set("Authorization", adminToken);
    const row = cash.body.result.items.find((r) => String(r.id) === String(rider._id));
    const settle1 = await request(app).post("/api/admin/settle-cash").set("Authorization", adminToken).send({ riderId: String(rider._id), amount: row.pendingHandover.amount, method: "Cash" });
    expect({ status: settle1.status, message: settle1.body.message }).toMatchObject({ status: 201 });
    await settle();
    expect(sentTo("delivery", "CASH_HANDOVER_APPROVED")).toHaveLength(1);
    expect(sentTo("delivery", "CASH_HANDOVER_APPROVED")[0].data.link).toBe("/delivery/cod-cash");
  });

  test("the customer cancels before the seller answers: customer and seller are told", async () => {
    const id = await place();
    pushes.length = 0;
    const res = await request(app).put(`/api/orders/cancel/${id}`).set("Authorization", token(customer._id, "user")).send({ reason: "changed my mind" });
    expect({ status: res.status, message: res.body.message }).toMatchObject({ status: 200 });
    await settle();
    expectPush("customer", "ORDER_CANCELLED", id, /cancelled/i);
    expectPush("seller", "ORDER_CANCELLED", id, /cancelled/i);
  });

  test("an order cancelled after a rider took it: the rider is told too", async () => {
    const id = await place();
    await sellerSets(id, "confirmed");
    await riderDoes("put", `/accept/${id}`, {});
    pushes.length = 0;
    await sellerSets(id, "cancelled", adminToken);
    expectPush("customer", "ORDER_CANCELLED", id, /cancelled/i);
    expectPush("delivery", "ORDER_CANCELLED", id, /do not continue/i);
    expect((await Order.findOne({ orderId: id }).lean()).status).toBe("cancelled");
  });

  test("a money request: the seller and the rider are told when it is paid or refused", async () => {
    for (const [user, userModel, status, event, role] of [
      [seller, "Seller", "Settled", "PARTNER_WITHDRAWAL_PAID", "seller"],
      [rider, "Delivery", "Failed", "PARTNER_WITHDRAWAL_REJECTED", "delivery"],
    ]) {
      pushes.length = 0;
      const t = await Transaction.create({ user: user._id, userModel, type: "Withdrawal", amount: -500, status: "Pending", reference: `WD-${role}-${Date.now()}` });
      const res = await request(app).put(`/api/admin/withdrawals/${t._id}`).set("Authorization", adminToken).send({ status, reason: status === "Failed" ? "wrong account" : "" });
      expect({ status: res.status, message: res.body.message }).toMatchObject({ status: 200 });
      await settle();
      expect(sentTo(role, event)).toHaveLength(1);
      expect(sentTo(role, event)[0].body).toContain("500");
    }
  });

  describe("a new product", () => {
    const add = async (over = {}) => {
      const r = request(app).post("/api/products").set("Authorization", token(seller._id, "seller"));
      const fields = {
        name: "Blue Kettle", price: "300", salePrice: "250", stock: "5", headerId: String(product.headerId), categoryId: String(product.categoryId),
        subcategoryId: String(product.subcategoryId), mainImage: "https://example.com/a.jpg", weight: "500 g", length: "10", breadth: "10", height: "10", ...over,
      };
      for (const [k, v] of Object.entries(fields)) r.field(k, v);
      const res = await r;
      expect({ status: res.status, message: res.body.message }).toMatchObject({ status: 201 });
      await settle();
      return res.body.result._id;
    };
    const change = async (id, fields) => {
      const r = request(app).put(`/api/products/${id}`).set("Authorization", token(seller._id, "seller"));
      for (const [k, v] of Object.entries(fields)) r.field(k, v);
      const res = await r;
      expect({ status: res.status, message: res.body.message }).toMatchObject({ status: 200 });
      await settle();
    };
    const told = () => sentTo("customer", "NEW_PRODUCT");

    test("on sale at once: the customer is told its name, and a tap opens it", async () => {
      const id = await add();
      expect(told()).toHaveLength(1);
      expect(told()[0].body).toBe("Blue Kettle is added in Anushka Connect. Please visit.");
      expect(told()[0].data.link).toBe(`/product/${id}`);
      expect(told()[0].data.orderId).toBeUndefined();
      // nobody else hears about it
      expect(pushes.filter((p) => roleOf(p) !== "customer")).toHaveLength(0);
      const row = await Notification.findOne({ recipient: customer._id, type: "NEW_PRODUCT", "data.productId": String(id) }).lean();
      expect(row.message).toContain("Blue Kettle");

      pushes.length = 0;
      await change(id, { price: "320" });
      await change(id, { status: "inactive" });
      await change(id, { status: "active" });
      expect(told()).toHaveLength(0); // edits and putting it back on sale are not a new product
    });

    test("saved as a draft: told only when it first goes on sale, and only once", async () => {
      const id = await add({ name: "Red Kettle", status: "inactive" });
      expect(told()).toHaveLength(0);
      await change(id, { status: "active" });
      expect(told()).toHaveLength(1);
      expect(told()[0].body).toContain("Red Kettle is added in");
      pushes.length = 0;
      await change(id, { status: "inactive" });
      await change(id, { status: "active" });
      expect(told()).toHaveLength(0);
    });

    test("an old product is never announced, even if the request asks for it", async () => {
      // a product from before this feature (with the photo and parcel size needed to be on sale)
      await Product.updateOne({ _id: product._id }, { $set: { mainImage: "https://example.com/a.jpg", weight: "500 g", length: 10, breadth: 10, height: 10 } });
      await change(String(product._id), { status: "inactive", announcePending: "true" });
      await change(String(product._id), { status: "active", announcePending: "true" });
      expect(told()).toHaveLength(0);
    });
  });

  test("every message sent is also in that person's notification list, with the order to open", async () => {
    const rows = await Notification.find({ type: { $in: ["ORDER_PLACED", "RIDER_AT_STORE", "RIDER_ARRIVED_DOORSTEP", "ORDER_DELIVERED"] } }).lean();
    expect(rows.length).toBeGreaterThan(3);
    for (const row of rows) {
      expect(row.data.orderId).toBeTruthy();
      expect(row.message).toContain(row.data.orderId);
    }
  });
});
