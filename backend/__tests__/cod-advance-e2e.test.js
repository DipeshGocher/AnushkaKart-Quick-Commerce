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
import Category from "../app/models/category.js";
import Product from "../app/models/product.js";
import Setting from "../app/models/setting.js";
import Order from "../app/models/order.js";
import Wallet from "../app/models/wallet.js";
import Payout from "../app/models/payout.js";
import LocalPincode from "../app/models/localPincode.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";
// never the real gateway: fake keys, and the provider is replaced below
process.env.PAYMENT_PROVIDER = "razorpay";
process.env.RAZORPAY_KEY_ID = "rzp_test_fake";
process.env.RAZORPAY_KEY_SECRET = "fake";
process.env.JWT_SECRET = process.env.JWT_SECRET || "cod-advance-secret";
delete process.env.SHIPROCKET_EMAIL;
delete process.env.SHIPROCKET_PASSWORD;

jest.unstable_mockModule("../app/services/translationService.js", () => ({
  translateText: jest.fn(), translateBatch: jest.fn(), translateObject: jest.fn(),
}));

const { default: setupRoutes } = await import("../app/routes/index.js");
const { applyDeliveredSettlement } = await import("../app/services/orderSettlement.js");
const { invalidatePlatformRulesCache } = await import("../app/services/platformRulesService.js");
const { createPaymentOrderForOrderRef, verifyPaymentGatewayStatus } = await import("../app/services/paymentService.js");
const { __setActivePaymentProviderForTests } = await import("../app/services/payment/providerRegistry.js");
const { sellerRejectAtomic } = await import("../app/services/orderWorkflowService.js");
const { getOrderAutoCancelJobHandler } = await import("../app/jobs/orderAutoCancelJob.js");
const { getAdminFinanceSummary } = await import("../app/services/finance/walletService.js");

jest.setTimeout(180000);
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);
const HOUR = 3600 * 1000;

(RUN ? describe : describe.skip)("COD advance: part paid online first, the rest in cash - real DB", () => {
  let app, customer, seller, seller2, phone, cover, shirt, cheapPhone, ids;
  const tok = (id, role) => `Bearer ${jwt.sign({ id: String(id), role }, process.env.JWT_SECRET, { expiresIn: "2h" })}`;
  const adminTok = () => tok(new mongoose.Types.ObjectId(), "admin");
  const wal = async (type, id = null) =>
    (await Wallet.findOne({ ownerType: type, ownerId: id }).lean()) || { availableBalance: 0, cashInHand: 0 };
  const localAddress = { type: "Home", name: "C", address: "Vijay Nagar, Indore", city: "Indore", pincode: "452001", phone: "9999999999", location: { lat: 22.72, lng: 75.87 } };
  const courierAddress = { type: "Home", name: "C", address: "MG Road, Pune", city: "Pune", pincode: "411001", phone: "9999999999", location: { lat: 18.52, lng: 73.85 } };

  const line = (p, quantity = 1) => ({ product: String(p._id), quantity, price: p.price });
  const preview = (items, address = localAddress) =>
    request(app).post("/api/orders/checkout/preview").set("Authorization", tok(customer._id, "user"))
      .send({ items, address, paymentMode: "COD" });
  const place = (items, extra = {}, address = localAddress) =>
    request(app).post("/api/orders").set("Authorization", tok(customer._id, "user"))
      .send({ items, address, paymentMode: "COD", timeSlot: "now", codAdvanceAccepted: true, ...extra });
  async function placeOk(items, address) {
    const res = await place(items, {}, address);
    if (res.status !== 201) throw new Error(`place failed ${res.status} ${JSON.stringify(res.body)}`);
    return Promise.all(res.body.result.orders.map((o) => Order.findOne({ orderId: o.orderId }).lean()));
  }
  const fresh = (o) => Order.findById(o._id).lean();
  const stockOf = async (p) => (await Product.findById(p._id).lean()).stock;

  async function pay(order) {
    const ref = order.checkoutGroupSize > 1 ? order.checkoutGroupId : order.orderId;
    const { payment } = await createPaymentOrderForOrderRef({ orderRef: ref, userId: String(customer._id) });
    const result = await verifyPaymentGatewayStatus({ merchantOrderId: payment.gatewayOrderId, userId: String(customer._id) });
    return { payment, result };
  }
  async function deliver(o, rider) {
    delete process.env.RETURN_WINDOW_MINUTES;
    delete process.env.LOCAL_RETURN_WINDOW_MINUTES;
    await Order.updateOne(
      { _id: o._id },
      { $set: { status: "out_for_delivery", orderStatus: "out_for_delivery", workflowStatus: "OUT_FOR_DELIVERY", deliveredAt: new Date(Date.now() - HOUR), ...(rider ? { deliveryBoy: rider } : {}) } },
    );
    await applyDeliveredSettlement(await Order.findById(o._id), o.orderId);
    return fresh(o);
  }
  const sellerList = async (s) => {
    const res = await request(app).get("/api/orders/seller-orders?limit=100").set("Authorization", tok(s._id, "seller"));
    const rows = res.body.result?.items || res.body.results || [];
    return rows.map((r) => r.orderId);
  };

  beforeAll(async () => {
    app = express();
    app.use(express.json({ limit: "5mb" }));
    setupRoutes(app);
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `cod_advance_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));

    let n = 0;
    __setActivePaymentProviderForTests({
      providerName: "RAZORPAY",
      initiatePayment: async ({ merchantOrderId }) => ({ redirectUrl: null, gatewayResponse: { razorpayOrderId: `order_${merchantOrderId}`, keyId: "rzp_test_x" } }),
      getPaymentStatus: async () => ({ state: "PAID", transactionId: `pay_${(n += 1)}`, gatewayResponse: {} }),
      mapStatusToInternal: () => "CAPTURED",
    }, "razorpay");

    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    customer = await User.create({ name: "Rahul", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    const makeSeller = (k) => Seller.create({
      name: `Seller ${k}`, email: `seller${k}_${s}@example.com`, phone: `9${k}000${s.slice(-5)}`, password: "Password@123", shopName: `Mart ${k}`,
      pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.717] },
    });
    seller = await makeSeller(1);
    seller2 = await makeSeller(2);
    const tree = async (key) => {
      const header = await Category.create({ name: `H${key} ${s}`, slug: `h-${key}-${s}`, type: "header", adminCommissionType: "percentage", adminCommissionValue: 10, handlingFeeType: "fixed", handlingFeeValue: 20, status: "active" });
      const category = await Category.create({ name: `C${key} ${s}`, slug: `c-${key}-${s}`, type: "category", parentId: header._id, status: "active" });
      const sub = await Category.create({ name: `S${key} ${s}`, slug: `s-${key}-${s}`, type: "subcategory", parentId: category._id, status: "active" });
      return { headerId: header._id, categoryId: category._id, subcategoryId: sub._id };
    };
    ids = { mobile: await tree("m"), accessory: await tree("a"), fashion: await tree("f") };
    const makeProduct = (name, price, where, owner = seller) => Product.create({
      name, slug: `${name}-${s}`, sku: `${name}-${s}`, description: "x", price, salePrice: price, stock: 1000,
      ...where, sellerId: owner._id, status: "active",
    });
    phone = await makeProduct("phone", 10000, ids.mobile);
    cheapPhone = await makeProduct("cheapphone", 300, ids.mobile);
    cover = await makeProduct("cover", 1000, ids.accessory);
    shirt = await makeProduct("shirt", 400, ids.fashion, seller2);
    await LocalPincode.create({ pincode: "452001", isActive: true, city: "Indore" });
    await Setting.create({
      deliveryPricingMode: "distance_based", pricingMode: "distance_based", customerBaseDeliveryFee: 30,
      riderBasePayout: 30, baseDeliveryCharge: 30, baseDistanceCapacityKm: 0.5, incrementalKmSurcharge: 10,
      deliveryPartnerRatePerKm: 5, fleetCommissionRatePerKm: 5, fixedDeliveryFee: 30,
      customerPricingType: "fixed", customerFixedCharge: 50, riderEarningType: "fixed", riderFixedEarning: 40,
      handlingFeeStrategy: "highest_category_fee", codEnabled: true, onlineEnabled: true,
    });
    invalidatePlatformRulesCache();
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it("only the admin can set the rules, and bad input is refused", async () => {
    const send = (rules, token = adminTok()) => request(app).put("/api/settings/cod-advance").set("Authorization", token).send({ rules });
    expect((await send([], tok(seller._id, "seller"))).status).toBe(403);
    expect((await send([{ category: String(ids.mobile.categoryId), type: "percent", value: 150 }])).status).toBe(400);
    expect((await send([{ category: String(ids.mobile.categoryId), type: "fixed", value: 0 }])).status).toBe(400);
    const res = await send([
      { category: String(ids.mobile.categoryId), type: "fixed", value: 500, enabled: true },
      { category: String(ids.accessory.headerId), type: "percent", value: 20, enabled: true },
    ]);
    expect(res.status).toBe(200);
    expect(res.body.result.codAdvanceRules).toHaveLength(2); // the Save answer keeps it a list, so the screen stays ticked
    const read = await request(app).get("/api/settings");
    expect(read.body.result.codAdvanceRules).toHaveLength(2);
  });

  it("preview: one advance per checkout, the biggest rule wins, nothing for other categories", async () => {
    const amount = async (items) => (await preview(items)).body.result.codAdvance.amount;
    expect(await amount([line(phone)])).toBe(500);
    expect(await amount([line(phone, 2)])).toBe(500); // two phones still pay 500
    expect(await amount([line(phone), line(cover)])).toBe(500); // 500 beats 20% of 1000
    expect(await amount([line(cover)])).toBe(200);
    expect(await amount([line(cover, 3)])).toBe(600);
    expect(await amount([line(shirt)])).toBe(0);
  });

  it("an app that did not show the advance cannot place the order, and nothing changes", async () => {
    const before = await stockOf(phone);
    const count = await Order.countDocuments();
    const res = await place([line(phone)], { codAdvanceAccepted: false });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/advance of Rs 500/);
    expect(await Order.countDocuments()).toBe(count);
    expect(await stockOf(phone)).toBe(before);
  });

  it("a category without a rule stays plain COD", async () => {
    const [o] = await placeOk([line(shirt)]);
    expect(o.codAdvance?.status).toBeUndefined();
    expect(o.workflowStatus).toBe("SELLER_PENDING");
    expect(await sellerList(seller2)).toContain(o.orderId);
  });

  it("unpaid: hidden from the seller; paid: a real COD order, money with the platform once", async () => {
    const [o] = await placeOk([line(phone)]);
    expect(o).toMatchObject({ paymentMode: "COD", workflowStatus: "CREATED", paymentStatus: "PENDING_CASH_COLLECTION" });
    expect(o.codAdvance).toMatchObject({ amount: 500, status: "PENDING" });
    expect(o.stockReservation.status).toBe("RESERVED");
    expect(await sellerList(seller)).not.toContain(o.orderId);

    const admin = (await wal("ADMIN")).availableBalance;
    const { payment, result } = await pay(o);
    expect(payment.amount).toBe(50000); // only the advance is charged
    expect(result.status).toBe("CAPTURED");
    const paid = await fresh(o);
    expect(paid).toMatchObject({ paymentMode: "COD", workflowStatus: "SELLER_PENDING", paymentStatus: "PENDING_CASH_COLLECTION" });
    expect(paid.codAdvance.status).toBe("PAID");
    expect(paid.stockReservation.status).toBe("COMMITTED");
    expect((await wal("ADMIN")).availableBalance).toBe(admin + 500);
    expect(await sellerList(seller)).toContain(o.orderId);

    await verifyPaymentGatewayStatus({ merchantOrderId: payment.gatewayOrderId, userId: String(customer._id) });
    expect((await wal("ADMIN")).availableBalance).toBe(admin + 500); // not booked twice
    await expect(createPaymentOrderForOrderRef({ orderRef: o.orderId, userId: String(customer._id) })).rejects.toThrow();
  });

  it("delivery: the rider takes only the rest in cash", async () => {
    const [o] = await placeOk([line(phone)]);
    await pay(o);
    const rider = new mongoose.Types.ObjectId();
    const done = await deliver(o, rider);
    const total = done.paymentBreakdown.grandTotal;
    const commission = done.paymentBreakdown.riderPayoutTotal;
    expect(done.paymentBreakdown.codCollectedAmount).toBe(total - 500 - commission);
    expect((await wal("DELIVERY_PARTNER", rider)).cashInHand).toBe(total - 500 - commission);
    expect(await Payout.countDocuments({ payoutType: "DELIVERY_PARTNER", relatedOrderIds: done._id })).toBe(0);
    const cash = await request(app).get("/api/delivery/cod-cash-summary").set("Authorization", tok(rider, "delivery"));
    if (cash.status === 200) expect(JSON.stringify(cash.body)).not.toContain(`"amountGross":${total},`);
  });

  it("advance covering the whole order: nothing to collect, the rider still gets the commission", async () => {
    const [o] = await placeOk([line(cheapPhone)]);
    const total = o.paymentBreakdown.grandTotal;
    expect(total).toBeLessThan(500);
    expect(o.codAdvance.amount).toBe(total); // never more than the order
    await pay(o);
    const rider = new mongoose.Types.ObjectId();
    const done = await deliver(o, rider);
    expect(done.financeFlags.codMarkedCollected).toBe(true);
    expect(done.paymentBreakdown.codPendingAmount).toBe(0);
    expect((await wal("DELIVERY_PARTNER", rider)).cashInHand || 0).toBe(0);
    const payouts = await Payout.find({ payoutType: "DELIVERY_PARTNER", relatedOrderIds: done._id }).lean();
    expect(payouts).toHaveLength(1);
    expect(payouts[0].amount).toBe(done.paymentBreakdown.riderPayoutTotal);
  });

  it("customer cancels: the advance is kept and counts as the platform's earning", async () => {
    const [o] = await placeOk([line(phone)]);
    await pay(o);
    const wallet = (await wal("CUSTOMER", customer._id)).availableBalance;
    const earning = (await getAdminFinanceSummary()).totalAdminEarning;
    const res = await request(app).put(`/api/orders/cancel/${o.orderId}`).set("Authorization", tok(customer._id, "user")).send({ reason: "changed mind" });
    expect(res.status).toBe(200);
    expect((await fresh(o)).codAdvance.status).toBe("FORFEITED");
    expect((await wal("CUSTOMER", customer._id)).availableBalance).toBe(wallet);
    expect((await getAdminFinanceSummary()).totalAdminEarning).toBe(earning + 500);
  });

  it("seller rejects: the advance goes back to the customer's wallet, once", async () => {
    const [o] = await placeOk([line(phone)]);
    await pay(o);
    const wallet = (await wal("CUSTOMER", customer._id)).availableBalance;
    await sellerRejectAtomic(String(seller._id), o.orderId, "out of stock");
    expect((await fresh(o)).codAdvance.status).toBe("REFUNDED");
    expect((await wal("CUSTOMER", customer._id)).availableBalance).toBe(wallet + 500);
  });

  it("admin cancels: keeps it only when the admin says the customer refused", async () => {
    const cancel = (o, extra) => request(app).put(`/api/orders/status/${o.orderId}`).set("Authorization", adminTok()).send({ status: "cancelled", ...extra });
    const [a] = await placeOk([line(phone)]);
    await pay(a);
    const [b] = await placeOk([line(phone)]);
    await pay(b);
    const wallet = (await wal("CUSTOMER", customer._id)).availableBalance;
    expect((await cancel(a, { keepCodAdvance: true })).status).toBe(200);
    expect((await fresh(a)).codAdvance.status).toBe("FORFEITED");
    expect((await wal("CUSTOMER", customer._id)).availableBalance).toBe(wallet);
    expect((await cancel(b, {})).status).toBe(200);
    expect((await fresh(b)).codAdvance.status).toBe("REFUNDED");
    expect((await wal("CUSTOMER", customer._id)).availableBalance).toBe(wallet + 500);
  });

  it("never paid: cancelled by the timeout, stock comes back; money arriving later goes to the wallet", async () => {
    const before = await stockOf(phone);
    const [o] = await placeOk([line(phone)]);
    const ref = await createPaymentOrderForOrderRef({ orderRef: o.orderId, userId: String(customer._id) });
    expect(await stockOf(phone)).toBe(before - 1);
    await Order.collection.updateOne({ _id: o._id }, { $set: { expiresAt: new Date(Date.now() - 1000), "stockReservation.expiresAt": new Date(Date.now() - 1000) } });
    await getOrderAutoCancelJobHandler()();
    const expired = await fresh(o);
    expect(expired.status).toBe("cancelled");
    expect(expired.codAdvance.status).toBe("PENDING");
    expect(await stockOf(phone)).toBe(before);
    expect(await sellerList(seller)).not.toContain(o.orderId);

    const wallet = (await wal("CUSTOMER", customer._id)).availableBalance;
    await verifyPaymentGatewayStatus({ merchantOrderId: ref.payment.gatewayOrderId, userId: String(customer._id) });
    const late = await fresh(o);
    expect(late.codAdvance.status).toBe("REFUNDED");
    expect(late.status).toBe("cancelled");
    expect((await wal("CUSTOMER", customer._id)).availableBalance).toBe(wallet + 500);
  });

  it("two sellers: still one advance, charged on the phone's order, both orders wait for it", async () => {
    const orders = await placeOk([line(phone), line(shirt)]);
    expect(orders).toHaveLength(2);
    const byPhone = orders.find((o) => String(o.seller) === String(seller._id));
    const byShirt = orders.find((o) => String(o.seller) === String(seller2._id));
    expect(byPhone.codAdvance).toMatchObject({ amount: 500, status: "PENDING" });
    expect(byShirt.codAdvance).toMatchObject({ amount: 0, status: "PENDING" });
    expect(await sellerList(seller2)).not.toContain(byShirt.orderId);
    const admin = (await wal("ADMIN")).availableBalance;
    const { payment } = await pay(orders[0]);
    expect(payment.amount).toBe(50000);
    expect((await wal("ADMIN")).availableBalance).toBe(admin + 500);
    for (const o of orders) {
      expect((await fresh(o)).workflowStatus).toBe("SELLER_PENDING");
      expect((await fresh(o)).codAdvance.status).toBe("PAID");
    }
    // the shirt order (share 0) delivered: its whole total is collected in cash
    const done = await deliver(byShirt, new mongoose.Types.ObjectId());
    expect(done.paymentBreakdown.codCollectedAmount).toBe(done.paymentBreakdown.grandTotal - done.paymentBreakdown.riderPayoutTotal);
  });

  it("courier (Shiprocket): the courier holds only the rest, and only that is received from them", async () => {
    const [o] = await placeOk([line(phone)], courierAddress);
    expect(o.fulfillmentType).toBe("SHIPROCKET");
    await pay(o);
    const done = await deliver(o);
    const due = done.paymentBreakdown.grandTotal - 500;
    expect(done.paymentBreakdown.codCollectedAmount).toBe(due);
    expect(done.paymentBreakdown.codPendingAmount).toBe(due);
    const admin = (await wal("ADMIN")).availableBalance;
    const res = await request(app).post(`/api/shipping/shiprocket/cod-received/${o.orderId}`).set("Authorization", adminTok()).send({});
    expect(res.status).toBe(200);
    expect((await wal("ADMIN")).availableBalance).toBe(admin + due);
  });
});
