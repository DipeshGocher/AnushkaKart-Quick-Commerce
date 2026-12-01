import mongoose from "mongoose";
import { jest } from "@jest/globals";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

import Order from "../app/models/order.js";
import User from "../app/models/customer.js";
import Seller from "../app/models/seller.js";
import Product from "../app/models/product.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.REDIS_DISABLED = "true";

const { getAdminDashboardStats } = await import("../app/services/admin/dashboardService.js");
const { getActiveSellersData } = await import("../app/services/admin/sellerDirectoryService.js");
const { fetchSellerOrdersPage } = await import("../app/services/orderQueryService.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/**
 * The admin screens for one order: product 1000 + delivery 30 = customer pays 1030, the admin keeps a 10%
 * commission (100), the seller earns 900.
 */
(RUN ? describe : describe.skip)("admin dashboard + sellers: 1000 + 30 -> seller 900, commission 100 - real DB", () => {
  let customer, seller, productId;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `admin_money_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
    await Promise.all(Object.values(mongoose.models).map(async (m) => { await m.createCollection().catch(() => {}); await m.init(); }));
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
    const s = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    customer = await User.create({ name: "Dipesh", phone: `90000${s.slice(-5)}`, role: "user", isVerified: true });
    seller = await Seller.create({
      name: "Seller", email: `s_${s}@example.com`, phone: `91000${s.slice(-5)}`, password: "Password@123", shopName: "Anushka Store",
      address: "12 MG Road, Indore", pincode: "452001", isVerified: true, isActive: true, applicationStatus: "approved",
      location: { type: "Point", coordinates: [75.87, 22.71] },
    });
    productId = new mongoose.Types.ObjectId();
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const makeOrder = ({ id, status = "delivered" } = {}) =>
    Order.create({
      orderId: id, customer: customer._id, seller: seller._id,
      items: [{ product: productId, name: "I phone 18 pro max", quantity: 1, price: 1000 }],
      address: { name: "Dipesh", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "ONLINE", paymentStatus: "PAID", status, orderStatus: status, workflowVersion: 2,
      workflowStatus: status === "delivered" ? "DELIVERED" : "CANCELLED", fulfillmentType: "LOCAL",
      pricing: { subtotal: 1000, deliveryFee: 30, total: 1030 },
      paymentBreakdown: {
        productSubtotal: 1000, deliveryFeeCharged: 30, grossTotal: 1030, grandTotal: 1030,
        adminProductCommissionTotal: 100, sellerPayoutTotal: 900, riderPayoutTotal: 20,
      },
    });

  const sellersPage = () => getActiveSellersData({ q: "", category: "all", sort: "recent", page: 1, limit: 10, skip: 0 });

  test("Active Sellers: customers paid 1030, seller earns 900, commission 100, average over DELIVERED orders", async () => {
    await makeOrder({ id: "ORD-A1" });
    const { items, stats } = await sellersPage();
    expect(items).toHaveLength(1);
    const row = items[0];
    expect(row.totalRevenue).toBe(1030); // gross: what customers paid
    expect(row.sellerEarning).toBe(900);
    expect(row.adminCommission).toBe(100);
    expect(row.avgOrderValue).toBe(1030);
    expect(row.avgSellerEarning).toBe(900);
    expect(row.locationPinned).toBe(true);
    expect(stats.totalRevenue).toBe(1030);
    expect(stats.totalSellerEarning).toBe(900);
    expect(stats.totalAdminCommission).toBe(100);
  });

  test("a pending order is not counted into the average (it used to divide by ALL orders)", async () => {
    await makeOrder({ id: "ORD-A2" });
    await Order.create({
      orderId: "ORD-A3", customer: customer._id, seller: seller._id, items: [{ product: productId, name: "x", quantity: 1, price: 500 }],
      address: { name: "D", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "COD", status: "pending", orderStatus: "pending", workflowVersion: 2, workflowStatus: "SELLER_PENDING", fulfillmentType: "LOCAL",
      pricing: { subtotal: 500, deliveryFee: 30, total: 530 },
      paymentBreakdown: { productSubtotal: 500, deliveryFeeCharged: 30, grandTotal: 530, adminProductCommissionTotal: 50, sellerPayoutTotal: 450 },
    });
    const { items } = await sellersPage();
    expect(items[0].totalOrders).toBe(2);
    expect(items[0].deliveredOrders).toBe(1);
    expect(items[0].sellerEarning).toBe(900); // the pending order earns nothing yet
    expect(items[0].avgOrderValue).toBe(1030);
  });

  test("a seller whose map pin was never set is flagged (riders cannot navigate to [0, 0])", async () => {
    await Seller.updateOne({ _id: seller._id }, { $set: { "location.coordinates": [0, 0] } });
    await makeOrder({ id: "ORD-A4" });
    const { items } = await sellersPage();
    expect(items[0].locationPinned).toBe(false);
  });

  test("Dashboard: no made-up trend figures, real totals, cancelled orders are not best sellers", async () => {
    await makeOrder({ id: "ORD-D1" });
    await makeOrder({ id: "ORD-D2", status: "cancelled" });
    await Product.collection.insertOne({ _id: productId, name: "I phone 18 pro max", mainImage: "x.png" });
    const stats = await getAdminDashboardStats();

    expect(stats.overview.totalRevenue).toBe(1030); // the cancelled order is left out
    expect(stats.overview.totalOrders).toBe(2);
    expect(stats.recentOrders[0]).toHaveProperty("createdAt");

    const top = stats.topProducts;
    expect(top).toHaveLength(1);
    expect(top[0].sales).toBe(1); // 2 orders, 1 cancelled
    expect(top[0].rev).toBe("₹1000.00");
    expect(top[0]).not.toHaveProperty("trend"); // used to be a fixed "+5%"
  });

  test("the order keeps how its delivery distance was worked out (a real road distance or an estimate)", async () => {
    await makeOrder({ id: "ORD-DS1" });
    await Order.updateOne({ orderId: "ORD-DS1" }, { $set: { "paymentBreakdown.distanceKmActual": 5, "paymentBreakdown.distanceSource": "no_store_location" } });
    const saved = await Order.findOne({ orderId: "ORD-DS1" }).lean();
    expect(saved.paymentBreakdown.distanceSource).toBe("no_store_location");
    expect(saved.paymentBreakdown.distanceKmActual).toBe(5);
  });

  test("Orders page numbers are counted from real orders (no fixed '18m' / '98.2%')", async () => {
    await makeOrder({ id: "ORD-O1" });
    await makeOrder({ id: "ORD-O2", status: "cancelled" });
    const { summary } = await fetchSellerOrdersPage({ role: "admin", userId: new mongoose.Types.ObjectId(), statusParam: "all", sort: "newest", skip: 0, limit: 20 });
    expect(summary.delivered).toBe(1);
    expect(summary.cancelled).toBe(1);
    expect(summary.totalAmount).toBe(1030); // delivered order value (what customers paid)
    expect(summary.sellerEarning).toBe(900);
    expect(summary.activeOrders).toBe(0);
  });
});
