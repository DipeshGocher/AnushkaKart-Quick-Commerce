import mongoose from "mongoose";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Wallet from "../app/models/wallet.js";
import Order from "../app/models/order.js";
import Transaction from "../app/models/transaction.js";
import User from "../app/models/customer.js";
import Seller from "../app/models/seller.js";
import Delivery from "../app/models/delivery.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";

const { getDeliveryEarnings } = await import("../app/services/delivery/deliveryEarningsService.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/**
 * Customer's question: "the rider earned 30 on the cash order too, so why is only 30 withdrawable?".
 * Online order: his 30 is paid into his wallet (withdrawable). Cash (COD) order: his 30 is kept out of the cash he
 * collected, so it is part of "Total Earnings" but is not added to the wallet. The Earnings screen must say so.
 */
(RUN ? describe : describe.skip)("rider earnings: what was kept from COD cash - real DB", () => {
  let customer, seller, rider;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `rider_earn_cod_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    customer = await User.create({ name: "Dipesh", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    seller = await Seller.create({ name: "S", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Anushka Store", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.71] } });
    rider = await Delivery.create({ name: "Ravi", phone: `92000${s.slice(-5)}`, password: "Password@123", isVerified: true, isActive: true });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const deliveredOrder = async (id, paymentMode) => {
    const order = await Order.create({
      orderId: id, customer: customer._id, seller: seller._id, deliveryBoy: rider._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "I phone", quantity: 1, price: 1000 }],
      address: { name: "Dipesh", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode, paymentStatus: paymentMode === "COD" ? "CASH_COLLECTED" : "PAID", status: "delivered", orderStatus: "delivered", workflowVersion: 2,
      workflowStatus: "DELIVERED", fulfillmentType: "LOCAL",
      paymentBreakdown: { productSubtotal: 1000, deliveryFeeCharged: 30, grossTotal: 1030, grandTotal: 1030, riderPayoutTotal: 30 },
    });
    await Transaction.create({ user: rider._id, userModel: "Delivery", order: order._id, type: "Delivery Earning", amount: 30, status: "Settled", reference: `DEL-ERN-${id}` });
    return order;
  };

  test("one online order and one COD order: total 60, of which 30 was kept from the cash", async () => {
    await deliveredOrder("ORD-RE1", "ONLINE");
    await deliveredOrder("ORD-RE2", "COD");
    // only the online order's pay reached the wallet; the COD order's cash (1030 - 30) is what he holds for the admin
    await Wallet.create({ ownerType: "DELIVERY_PARTNER", ownerId: rider._id, availableBalance: 30, pendingBalance: 0, cashInHand: 1000, totalCredited: 30, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });

    const r = await getDeliveryEarnings(String(rider._id), "daily");
    expect(r.totalEarnings).toBe(60);
    expect(r.keptFromCodCash).toBe(30);
    expect(r.breakdown.keptFromCodCash).toBe(30);
    expect(r.cashCollected).toBe(1000);
  });

  test("only online orders: nothing was kept from cash", async () => {
    await deliveredOrder("ORD-RE3", "ONLINE");
    const r = await getDeliveryEarnings(String(rider._id), "daily");
    expect(r.totalEarnings).toBe(30);
    expect(r.keptFromCodCash).toBe(0);
  });

  test("two COD orders: all of the pay was kept from cash", async () => {
    await deliveredOrder("ORD-RE4", "COD");
    await deliveredOrder("ORD-RE5", "COD");
    const r = await getDeliveryEarnings(String(rider._id), "daily");
    expect(r.totalEarnings).toBe(60);
    expect(r.keptFromCodCash).toBe(60);
  });
});
