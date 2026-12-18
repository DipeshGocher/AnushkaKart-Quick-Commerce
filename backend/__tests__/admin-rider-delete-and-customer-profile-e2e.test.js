import mongoose from "mongoose";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Wallet from "../app/models/wallet.js";
import Payout from "../app/models/payout.js";
import Transaction from "../app/models/transaction.js";
import Order from "../app/models/order.js";
import User from "../app/models/customer.js";
import Seller from "../app/models/seller.js";
import Delivery from "../app/models/delivery.js";
import "../app/models/product.js"; // populate("items.product") needs the model registered

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";

const { deleteDeliveryPartner, rejectDeliveryPartner } = await import("../app/controller/admin/deliveryController.js");
const { getUsersData, getUserByIdData } = await import("../app/services/admin/userAdminService.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

(RUN ? describe : describe.skip)("admin: deleting a rider, and the customer profile numbers - real DB", () => {
  let seller, rider, customer;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `riderdel_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    customer = await User.create({ name: "Dipesh", phone: `90000${s.slice(-5)}`, email: "dipesh@example.com", role: "user", isVerified: true });
    seller = await Seller.create({ name: "S", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Shop", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved", location: { type: "Point", coordinates: [75.87, 22.71] } });
    rider = await Delivery.create({ name: "Rider", phone: `92000${s.slice(-5)}`, password: "Password@123", isVerified: true, isActive: true });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const call = async (fn, id) => {
    let out = {};
    await fn({ params: { id: String(id) } }, { status(c) { out.code = c; return this; }, json(b) { out.body = b; return this; } });
    return out;
  };
  const makeOrder = (id, over = {}) =>
    Order.create({
      orderId: id, customer: customer._id, seller: seller._id, deliveryBoy: rider._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "x", quantity: 1, price: 1000 }],
      address: { name: "D", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "ONLINE", paymentStatus: "PAID", status: "delivered", orderStatus: "delivered", workflowVersion: 2, workflowStatus: "DELIVERED", fulfillmentType: "LOCAL",
      pricing: { subtotal: 1000, deliveryFee: 30, total: 1030 },
      paymentBreakdown: { productSubtotal: 1000, deliveryFeeCharged: 30, grandTotal: 1030 },
      ...over,
    });
  const riderExists = () => Delivery.exists({ _id: rider._id });

  /* ---------- deleting a rider ---------- */
  test("a rider added by mistake (nothing depends on him) can be deleted", async () => {
    const r = await call(deleteDeliveryPartner, rider._id);
    expect(r.code).toBe(200);
    expect(await riderExists()).toBeNull();
  });

  test("a rider who has delivered an order is NOT deleted, and the message says why and what to do", async () => {
    await makeOrder("ORD-R1");
    const r = await call(deleteDeliveryPartner, rider._id);
    expect(r.code).toBe(409);
    expect(r.body.message).toMatch(/1 order/);
    expect(r.body.message).toMatch(/Deactivate/);
    expect(await riderExists()).not.toBeNull();
  });

  test("a rider with money in his wallet is not deleted", async () => {
    await Wallet.create({ ownerType: "DELIVERY_PARTNER", ownerId: rider._id, availableBalance: 30, pendingBalance: 0, cashInHand: 0, totalCredited: 30, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });
    const r = await call(deleteDeliveryPartner, rider._id);
    expect(r.code).toBe(409);
    expect(r.body.message).toMatch(/₹30 in his wallet/);
    expect(await riderExists()).not.toBeNull();
  });

  test("a rider with a payout waiting is not deleted", async () => {
    await Payout.create({ payoutType: "DELIVERY_PARTNER", beneficiaryModel: "Delivery", beneficiaryId: rider._id, amount: 30, status: "PENDING" });
    const r = await call(deleteDeliveryPartner, rider._id);
    expect(r.code).toBe(409);
    expect(r.body.message).toMatch(/payout of ₹30/);
  });

  test("a rider holding customer cash is not deleted", async () => {
    await Transaction.create({ user: rider._id, userModel: "Delivery", type: "Cash Collection", amount: 500, status: "Settled", reference: "CC-1" });
    const r = await call(deleteDeliveryPartner, rider._id);
    expect(r.code).toBe(409);
    expect(r.body.message).toMatch(/₹500 of customer cash/);
  });

  test("once the cash is handed over and the wallet is empty, only the order history keeps him", async () => {
    await Transaction.create({ user: rider._id, userModel: "Delivery", type: "Cash Collection", amount: 500, status: "Settled", reference: "CC-2" });
    await Transaction.create({ user: rider._id, userModel: "Delivery", type: "Cash Settlement", amount: -500, status: "Settled", reference: "CS-2" });
    const clean = await call(deleteDeliveryPartner, rider._id);
    expect(clean.code).toBe(200); // no orders, no money, no cash: allowed
  });

  test("a rejected NEW application is kept and marked rejected (so he sees the message at login), but an approved rider cannot be 'rejected' away", async () => {
    const applicant = await Delivery.create({ name: "New", phone: "9333300001", password: "Password@123", isVerified: false, isActive: false });
    const ok = await call(rejectDeliveryPartner, applicant._id);
    expect(ok.code).toBe(200);
    const kept = await Delivery.findById(applicant._id);
    expect(kept.applicationStatus).toBe("rejected");
    expect(kept.isVerified).toBe(false);

    await Delivery.updateOne({ _id: rider._id }, { isVerified: true });
    await makeOrder("ORD-R2");
    const blocked = await call(rejectDeliveryPartner, rider._id);
    expect(blocked.code).toBe(409);
    expect(await riderExists()).not.toBeNull();
  });

  test("an unknown rider is a 404", async () => {
    const r = await call(deleteDeliveryPartner, new mongoose.Types.ObjectId());
    expect(r.code).toBe(404);
  });

  /* ---------- customer profile ---------- */
  test("Customer profile: a cancelled order is not counted as spend; phone, email and wallet are returned", async () => {
    await makeOrder("ORD-C1");
    await makeOrder("ORD-C2", { status: "cancelled", orderStatus: "cancelled", workflowStatus: "CANCELLED" });
    await Wallet.create({ ownerType: "CUSTOMER", ownerId: customer._id, availableBalance: 250, pendingBalance: 0, cashInHand: 0, totalCredited: 250, totalDebited: 0, recoverableDue: 0, status: "ACTIVE", currency: "INR" });

    const p = await getUserByIdData(String(customer._id));
    expect(p.totalOrders).toBe(2); // placed
    expect(p.spentOrders).toBe(1); // not cancelled
    expect(p.cancelledOrders).toBe(1);
    expect(p.totalSpent).toBe(1030); // the cancelled 1030 is not added
    expect(p.phone).toBeTruthy();
    expect(p.email).toBe("dipesh@example.com");
    expect(p.walletBalance).toBe(250);
  });

  test("Customer profile: the part paid from the refund wallet still counts as spend", async () => {
    await makeOrder("ORD-C3", { paymentBreakdown: { productSubtotal: 1000, deliveryFeeCharged: 30, grandTotal: 830, walletAmount: 200 } });
    const p = await getUserByIdData(String(customer._id));
    expect(p.totalSpent).toBe(1030); // 830 paid + 200 from the wallet
  });

  test("Customer profile: an order refunded in full is not spend", async () => {
    await makeOrder("ORD-C4", { returnStatus: "refund_completed" });
    const p = await getUserByIdData(String(customer._id));
    expect(p.totalSpent).toBe(0);
    expect(p.totalOrders).toBe(1);
  });

  test("Customers list uses the same spend rule", async () => {
    await makeOrder("ORD-L1");
    await makeOrder("ORD-L2", { status: "cancelled", orderStatus: "cancelled", workflowStatus: "CANCELLED" });
    const list = await getUsersData({ page: 1, limit: 10, skip: 0 });
    expect(list.items[0].totalSpent).toBe(1030);
    expect(list.items[0].totalOrders).toBe(2);
  });
});
