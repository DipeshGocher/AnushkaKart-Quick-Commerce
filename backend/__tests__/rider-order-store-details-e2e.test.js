import mongoose from "mongoose";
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

const { getOrderWithAccess } = await import("../app/services/orderQueryService.js");

jest.setTimeout(120000);
// Real-DB test: needs RUN_E2E_TESTS=true and MONGO_URI_E2E (a local replica set). It never uses MONGO_URI.
const RUN = process.env.RUN_E2E_TESTS === "true" && Boolean(process.env.MONGO_URI_E2E);

/** The delivery partner must get everything he needs to find the store: name, phone, the whole address, the pin. */
(RUN ? describe : describe.skip)("rider order details: the store's location reaches the rider - real DB", () => {
  let customer, seller, rider, otherRider;

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGO_URI_E2E, { dbName: `rider_store_e2e_${Date.now()}`, serverSelectionTimeoutMS: 15000 });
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
    otherRider = await Delivery.create({ name: "Other", phone: `93000${s.slice(-5)}`, password: "Password@123", isVerified: true, isActive: true });
  });
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  const makeOrder = (over = {}) =>
    Order.create({
      orderId: "ORD-STORE1", customer: customer._id, seller: seller._id, deliveryBoy: rider._id,
      items: [{ product: new mongoose.Types.ObjectId(), name: "x", quantity: 1, price: 10 }],
      address: { name: "Dipesh", address: "x", city: "Indore", state: "MP", pincode: "452001", phone: "9876543210" },
      paymentMode: "ONLINE", paymentStatus: "PAID", status: "confirmed", orderStatus: "confirmed", workflowVersion: 2,
      workflowStatus: "DELIVERY_ASSIGNED", fulfillmentType: "LOCAL", ...over,
    });

  test("the assigned rider gets the store name, phone, every address part and the map pin", async () => {
    await makeOrder();
    const { payload } = await getOrderWithAccess("ORD-STORE1", String(rider._id), "delivery");
    expect(payload.seller).toMatchObject({
      shopName: "Anushka Store",
      address: "12 MG Road",
      locality: "Palasia",
      city: "Indore",
      state: "Madhya Pradesh",
      pincode: "452001",
    });
    expect(payload.seller.phone).toBeTruthy();
    expect(payload.seller.location.coordinates).toEqual([75.87, 22.71]);
  });

  test("an order that is still being offered to riders also shows the store (to a rider who has not accepted it)", async () => {
    await makeOrder({ deliveryBoy: null, workflowStatus: "DELIVERY_SEARCH" });
    const { payload } = await getOrderWithAccess("ORD-STORE1", String(otherRider._id), "delivery");
    expect(payload.seller.shopName).toBe("Anushka Store");
    expect(payload.seller.city).toBe("Indore");
  });

  test("a rider who is not assigned cannot open the order once another rider has it", async () => {
    await makeOrder();
    await expect(getOrderWithAccess("ORD-STORE1", String(otherRider._id), "delivery")).rejects.toMatchObject({ statusCode: 403 });
  });

  test("a store with no pin saved comes back with the [0, 0] default, so the app must not navigate to it", async () => {
    await Seller.updateOne({ _id: seller._id }, { $set: { "location.coordinates": [0, 0] } });
    await makeOrder();
    const { payload } = await getOrderWithAccess("ORD-STORE1", String(rider._id), "delivery");
    expect(payload.seller.location.coordinates).toEqual([0, 0]);
    expect(payload.seller.address).toBe("12 MG Road"); // the written address is still there for a search
  });
});
